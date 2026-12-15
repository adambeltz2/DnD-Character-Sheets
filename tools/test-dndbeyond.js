#!/usr/bin/env node
/**
 * Checks for the D&D Beyond v5 character importer.
 *
 *   node tools/test-dndbeyond.js
 *
 * The mapping functions are read straight out of app.js and the bundled SRD
 * data is loaded the way the page loads it, so this cannot drift from the
 * shipped code: it fails loudly if a function it needs has been renamed or
 * restructured, rather than silently testing nothing.
 *
 * Exits non-zero on any failure.
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
const fixture = JSON.parse(fs.readFileSync(path.join(ROOT, 'samples', 'dndbeyond-sample.json'), 'utf8'));

/* ---------------------------------------------------------------- */
/* Reading the real implementations out of app.js                     */
/* ---------------------------------------------------------------- */

function skipQuoted(text, i) {
  const quote = text[i];
  i += 1;
  while (i < text.length) {
    if (text[i] === '\\') i += 2;
    else if (text[i] === quote) return i + 1;
    else i += 1;
  }
  throw new Error('unterminated string');
}

function skipTemplate(text, i) {
  i += 1;
  while (i < text.length) {
    if (text[i] === '\\') i += 2;
    else if (text[i] === '`') return i + 1;
    else if (text[i] === '$' && text[i + 1] === '{') i = skipBraced(text, i + 2);
    else i += 1;
  }
  throw new Error('unterminated template literal');
}

function isRegexStart(text, i) {
  let j = i - 1;
  while (j >= 0 && /\s/.test(text[j])) j -= 1;
  if (j < 0) return true;
  return '([{,;=:!&|?+-*%<>~^'.includes(text[j]);
}

function skipRegex(text, i) {
  i += 1;
  let inClass = false;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '\\') i += 2;
    else if (ch === '[') { inClass = true; i += 1; }
    else if (ch === ']') { inClass = false; i += 1; }
    else if (ch === '/' && !inClass) {
      i += 1;
      while (i < text.length && /[a-z]/i.test(text[i])) i += 1;
      return i;
    } else if (ch === '\n') throw new Error('unterminated regex literal');
    else i += 1;
  }
  throw new Error('unterminated regex literal');
}

function skipTrivia(text, i, onChar) {
  const ch = text[i];
  if (ch === '/' && text[i + 1] === '/') {
    const nl = text.indexOf('\n', i);
    return nl < 0 ? text.length : nl;
  }
  if (ch === '/' && text[i + 1] === '*') return text.indexOf('*/', i + 2) + 2;
  if (ch === '"' || ch === "'") return skipQuoted(text, i);
  if (ch === '`') return skipTemplate(text, i);
  if (ch === '/' && isRegexStart(text, i)) return skipRegex(text, i);
  onChar(ch);
  return i + 1;
}

function skipBraced(text, i) {
  let depth = 1;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '/' && text[i + 1] === '/' && true) {
      const nl = text.indexOf('\n', i);
      i = nl < 0 ? text.length : nl;
      continue;
    }
    if (ch === '/' && text[i + 1] === '*') { i = text.indexOf('*/', i + 2) + 2; continue; }
    if (ch === '"' || ch === "'") { i = skipQuoted(text, i); continue; }
    if (ch === '`') { i = skipTemplate(text, i); continue; }
    if (ch === '/' && isRegexStart(text, i)) { i = skipRegex(text, i); continue; }
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
    i += 1;
  }
  throw new Error('unterminated template expression');
}

function endOfBlock(text, start) {
  let i = start;
  let depth = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '/' && text[i + 1] === '/') {
      const nl = text.indexOf('\n', i);
      i = nl < 0 ? text.length : nl;
      continue;
    }
    if (ch === '/' && text[i + 1] === '*') { i = text.indexOf('*/', i + 2) + 2; continue; }
    if (ch === '"' || ch === "'") { i = skipQuoted(text, i); continue; }
    if (ch === '`') { i = skipTemplate(text, i); continue; }
    if (ch === '/' && isRegexStart(text, i)) { i = skipRegex(text, i); continue; }
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
    i += 1;
  }
  throw new Error(`unterminated block from ${start}`);
}

function constDeclaration(name) {
  const marker = `\nconst ${name} =`;
  const at = source.indexOf(marker);
  if (at === -1) throw new Error(`could not find "const ${name} =" in app.js`);
  const start = at + 1;
  let i = source.indexOf('=', start) + 1;
  let depth = 0;
  while (i < source.length) {
    const ch = source[i];
    if (ch === '/' && source[i + 1] === '/') {
      const nl = source.indexOf('\n', i);
      i = nl < 0 ? source.length : nl;
      continue;
    }
    if (ch === '/' && source[i + 1] === '*') { i = source.indexOf('*/', i + 2) + 2; continue; }
    if (ch === '"' || ch === "'") { i = skipQuoted(source, i); continue; }
    if (ch === '`') { i = skipTemplate(source, i); continue; }
    if (ch === '/' && isRegexStart(source, i)) { i = skipRegex(source, i); continue; }
    if (ch === '{' || ch === '[' || ch === '(') depth += 1;
    else if (ch === '}' || ch === ']' || ch === ')') depth -= 1;
    else if (ch === ';' && depth === 0) return source.slice(start, i + 1);
    i += 1;
  }
  throw new Error(`unterminated "const ${name} =" in app.js`);
}

/** The `{` that opens a function's body, after its parameter list (which may hold `{}`). */
function bodyBrace(start) {
  let i = source.indexOf('(', start);
  let depth = 0;
  while (i < source.length) {
    const ch = source[i];
    if (ch === '/' && source[i + 1] === '/') {
      const nl = source.indexOf('\n', i);
      i = nl < 0 ? source.length : nl;
      continue;
    }
    if (ch === '/' && source[i + 1] === '*') { i = source.indexOf('*/', i + 2) + 2; continue; }
    if (ch === '"' || ch === "'") { i = skipQuoted(source, i); continue; }
    if (ch === '`') { i = skipTemplate(source, i); continue; }
    if (ch === '(') depth += 1;
    else if (ch === ')') {
      depth -= 1;
      if (depth === 0) return source.indexOf('{', i);
    }
    i += 1;
  }
  throw new Error('unterminated parameter list');
}

function functionDeclaration(name) {
  const marker = `\nfunction ${name}(`;
  const at = source.indexOf(marker);
  if (at === -1) throw new Error(`could not find "function ${name}(" in app.js`);
  const start = at + 1;
  return source.slice(start, endOfBlock(source, bodyBrace(start)));
}

const constants = [
  'num', 'clamp', 'uid', 'isObject', 'ABILITIES', 'SKILLS', 'HIT_DICE', 'COINS', 'RULESETS', 'fmt', 'esc',
  'abilityMod', 'profBonus', 'ATTACKS_PER_ACTION_MAX', 'PACT_SLOT_COUNTS', 'SLOT_TABLES', 'CLASS_CASTER', 'SRD_SPECIES',
  'COMPANIONS_LIMIT', 'EFFECTS_LIMIT', 'JOURNAL_LIMIT', 'JOURNAL_KINDS', 'RESOURCE_USES_MAX',
  'DDB_ALIGNMENTS', 'DDB_ABILITY_WORDS', 'DDB_DAMAGE_TYPES', 'DDB_SENSE_WORDS', 'DDB_ARMOR_WORDS',
  'DDB_WEAPON_PROFICIENCIES', 'DDB_WEAPON_WORD', 'DDB_FEATURE_SKIP', 'DDB_HANDLED_ROOTS', 'DDB_WHOLE_ROOTS',
  'DDB_COLLAPSED_PATHS', 'DDB_MAPPED_PATTERNS', 'DDB_UNMAPPED_LABELS',
];
const functions = [
  'emptySlots', 'defaultState', 'blankState', 'mergeDefaults', 'normalize', 'attackCount',
  'casterTable', 'slotProposal', 'slotSummary', 'srdSpecies', 'speciesChoices', 'speciesSpeed',
  'ddbPretty', 'ddbSlug', 'ddbWeaponKey', 'ddbText', 'isDdbCharacter', 'ddbCharacterData', 'ddbRaceBase',
  'ddbDetectEdition', 'ddbSpeciesChoiceMatch', 'ddbFlattenLeaves', 'ddbUnmappedEntries', 'ddbToSheet',
];

const originsSource = fs.readFileSync(path.join(ROOT, 'srd-origins.js'), 'utf8')
  .replace('window.SRD_ORIGINS', 'globalThis.SRD_ORIGINS');
const srd2014Source = fs.readFileSync(path.join(ROOT, 'srd-2014.js'), 'utf8');
const srd2024Source = fs.readFileSync(path.join(ROOT, 'srd-2024.js'), 'utf8');

const code = [
  'const window = globalThis;',
  originsSource,
  srd2014Source,
  srd2024Source,
  ...constants.map(constDeclaration),
  ...functions.map(functionDeclaration),
  'const api = {',
  `  ${constants.join(', ')},`,
  `  ${functions.join(', ')},`,
  '};',
  'api;',
].join('\n');
if (process.env.DUMP_DDB_CODE) {
  fs.writeFileSync(process.env.DUMP_DDB_CODE, code);
  process.exit(0);
}
const api = eval(code);

for (const name of [...constants, ...functions]) {
  if (typeof api[name] === 'undefined') throw new Error(`extraction returned no value for ${name}`);
}
if (typeof api.ddbToSheet !== 'function' || !/ddbUnmappedEntries/.test(api.ddbToSheet.toString())) {
  throw new Error('ddbToSheet came out without its body');
}
const srd2014 = globalThis.SRD['2014'];
const srd2024 = globalThis.SRD['2024'];

/* ---------------------------------------------------------------- */

let checks = 0;
const failures = [];

function eq(label, actual, expected) {
  checks += 1;
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) failures.push(`${label}\n    got      ${a}\n    expected ${b}`);
}

function ok(label, condition, detail = '') {
  checks += 1;
  if (!condition) failures.push(`${label}${detail ? `\n    ${detail}` : ''}`);
}

const clone = (value) => JSON.parse(JSON.stringify(value));
const mapWith = (character, edition = '2014', data = null) => api.ddbToSheet(character, {
  data: data === null ? (edition === '2024' ? srd2024 : srd2014) : data,
  fileName: 'test-character.json',
});
const unmappedAt = (report, wantPath) => report.unmapped.find((entry) => entry.path === wantPath) || null;
const notApplied = (report, group, label) => report.modifiersNotApplied.find((entry) => entry.group === group && entry.label === label) || null;
const featureNamed = (sheet, name) => sheet.features.find((entry) => entry.name === name) || null;
const spellNamed = (sheet, name) => sheet.spellcasting.spells.find((entry) => entry.name === name) || null;
const itemNamed = (sheet, name) => sheet.inventory.find((entry) => entry.name === name) || null;

/** A copy of the fixture with no equipment and no item modifiers, for focused tests. */
function bareCharacter() {
  const character = clone(fixture);
  character.inventory = [];
  character.customItems = [];
  character.characterValues = [];
  character.modifiers.item = [];
  return character;
}

/* ---------------------------------------------------------------- */
/* Shape detection and the file envelope                             */
/* ---------------------------------------------------------------- */

ok('the sample is recognised as a D&D Beyond character', api.isDdbCharacter(fixture));
eq('a bare character passes through', api.ddbCharacterData(fixture), fixture);
eq('a v5 service envelope unwraps to its data', api.ddbCharacterData({ id: 1, success: true, message: null, data: fixture }), fixture);
eq('an empty object is not a character', api.ddbCharacterData({}), null);
ok('a sheet with meta is not mistaken for a D&D Beyond file',
  !api.isDdbCharacter({ meta: fixture.classes ? { name: 'x' } : {}, classes: fixture.classes, stats: fixture.stats }));
ok('classes without stats are not a D&D Beyond file',
  !api.isDdbCharacter({ classes: fixture.classes }));
ok('stats without classes are not a D&D Beyond file',
  !api.isDdbCharacter({ stats: fixture.stats }));
ok('a JSON backup of this sheet is not a D&D Beyond file',
  !api.isDdbCharacter({ meta: { name: 'X' }, abilities: {}, combat: {} }));

/* ---------------------------------------------------------------- */
/* Rules edition detection                                           */
/* ---------------------------------------------------------------- */

eq('the sample is 2014 rules', api.ddbDetectEdition(fixture), {
  edition: '2014',
  reason: 'no 2024 class or species marker was found, so 2014 rules are assumed',
});
{
  const character = clone(fixture);
  character.classes[0].definition.sources = [{ sourceId: 145, pageNumber: 50 }];
  const detected = api.ddbDetectEdition(character);
  eq('a 2024 class source selects 2024 rules', detected.edition, '2024');
  ok('the edition reason names the class', /Paladin/.test(detected.reason) && /2024/.test(detected.reason), detected.reason);
}
{
  const character = clone(fixture);
  character.race.sources = [{ sourceId: 145 }];
  character.race.isLegacy = false;
  const detected = api.ddbDetectEdition(character);
  eq('a 2024 species selects 2024 rules', detected.edition, '2024');
  ok('the edition reason names the species', /Dwarf/.test(detected.reason), detected.reason);
}
{
  const character = clone(fixture);
  character.classes[0].definition.sources = [{ sourceId: 145 }];
  const { sheet, report } = mapWith(character);
  eq('a 2024 file sets the sheet ruleset', sheet.meta.ruleset, '2024');
  eq('a 2024 file reports the 2024 label', report.editionLabel, '5.5e (2024)');
  eq('the reported edition is 2024', report.edition, '2024');
}

/* ---------------------------------------------------------------- */
/* The sample character, field by field                              */
/* ---------------------------------------------------------------- */

const sample = mapWith(fixture);
const sheet = sample.sheet;
const report = sample.report;

eq('the character name is mapped', sheet.meta.name, 'Borin Ironfist');
eq('the player name is mapped', sheet.meta.player, 'Alex');
eq('the class is mapped', sheet.meta.className, 'Paladin');
eq('the subclass is mapped', sheet.meta.subclass, 'Oath of Devotion');
eq('the level is mapped', sheet.meta.level, 5);
eq('the base species is mapped', sheet.meta.race, 'Dwarf');
eq('the subrace choice is mapped', sheet.meta.speciesChoice, 'Hill Dwarf');
eq('the background is mapped', sheet.meta.background, 'Acolyte');
eq('the alignment is mapped', sheet.meta.alignment, 'Neutral Good');
eq('the experience points are mapped', sheet.meta.xp, 6500);
eq('inspiration is mapped', sheet.meta.inspiration, true);
eq('the sheet ruleset comes from the file', sheet.meta.ruleset, '2014');
eq('the sheet name comes from the file', sheet.meta.name, 'Borin Ironfist');

eq('ability scores combine stats, race bonuses, items and sets', sheet.abilities, {
  str: 19, dex: 10, con: 16, int: 8, wis: 11, cha: 13,
});

eq('saving throw proficiencies are mapped', sheet.saveProfs, {
  str: false, dex: false, con: false, int: false, wis: true, cha: true,
});
eq('skill proficiencies keep class, background and expertise', sheet.skillProfs, {
  acrobatics: 0, 'animal-handling': 0, arcana: 0, athletics: 1, deception: 0, history: 0, insight: 1,
  intimidation: 0, investigation: 0, medicine: 0, nature: 0, perception: 2, performance: 0, persuasion: 1,
  religion: 1, 'sleight-of-hand': 0, stealth: 0, survival: 0,
});
ok('modifiers marked isGranted:false (chosen options) are applied',
  sheet.abilities.wis === 11 && sheet.skillProfs.athletics === 1 && sheet.skillProfs.persuasion === 1
  && sheet.skillProfs.insight === 1 && sheet.skillProfs.perception === 2);
eq('tools come from proficiency modifiers', sheet.tools.map((entry) => entry.name), ["Smith's Tools"]);
eq('languages come from modifiers and custom proficiencies',
  sheet.languages.map((entry) => entry.name).slice().sort(),
  ['Celestial', 'Common', 'Dwarvish', 'Elvish', 'Stone Cant']);

eq('defenses and senses are mapped', sheet.defenses, {
  resistances: 'Poison', immunities: '', vulnerabilities: '', conditions: '', senses: 'Darkvision 60 ft',
});

eq('AC comes from armor, shield, Dexterity and bonuses', sheet.combat.ac, 19);
eq('the AC breakdown adds up', sheet.combat.acParts, { armor: 16, shield: 2, dex: 0, other: 1 });
eq('speed comes from the species', sheet.combat.speed, 25);
eq('max HP includes base, bonus, CON and Dwarven Toughness', sheet.combat.maxHp, 56);
eq('current HP is max minus damage taken', sheet.combat.curHp, 51);
eq('temporary HP is mapped', sheet.combat.tempHp, 3);
eq('hit die comes from the kept class', sheet.combat.hitDie, 'd10');
eq('hit dice total is the character level', sheet.combat.hitDiceTotal, 5);
eq('spent hit dice come from the class rows', sheet.combat.hitDiceUsed, 1);

eq('only the equipped weapon becomes an attack', sheet.attacks.length, 1);
eq('the attack row carries name, bonus, magic, damage, count and SRD tag', sheet.attacks[0], {
  id: sheet.attacks[0].id,
  name: 'Longsword +1',
  bonus: '+7',
  magic: 1,
  damage: '1d8+4 slashing',
  count: 2,
  srd: 'Longsword',
});
ok('a proficient attack does not store a false proficiency flag', !('proficient' in sheet.attacks[0]));

const names = sheet.inventory.map((entry) => entry.name);
eq('inventory lists every item plus custom items', names, [
  'Chain Mail', 'Shield', 'Longsword, +1', 'Dagger', "Explorer's pack",
  'Gauntlets of Ogre Power', 'Cloak of Protection', 'Ring of Protection', 'Torch',
]);
eq('a stored custom name replaces the item name',
  itemNamed(sheet, "Explorer's pack").qty, 1);
eq('item weight and quantity are mapped', [
  itemNamed(sheet, 'Chain Mail').weight,
  itemNamed(sheet, 'Shield').weight,
  itemNamed(sheet, 'Longsword, +1').weight,
  itemNamed(sheet, 'Dagger').qty,
  itemNamed(sheet, 'Torch').qty,
  itemNamed(sheet, 'Torch').weight,
], [55, 6, 3, 1, 3, 1]);
ok('attunement is kept for attuned items only',
  itemNamed(sheet, 'Gauntlets of Ogre Power').attuned === true
  && itemNamed(sheet, 'Cloak of Protection').attuned === true
  && !('attuned' in itemNamed(sheet, 'Ring of Protection')));
ok('item descriptions are not copied onto the sheet',
  sheet.inventory.every((entry) => !('notes' in entry)));
eq('coins are mapped', sheet.currency, { cp: 15, sp: 2, ep: 0, gp: 37, pp: 1 });

eq('spellcasting ability comes from the class row', sheet.spellcasting.ability, 'cha');
eq('spell slots are derived from the class table', sheet.spellcasting.slots.map((slot) => slot.total), [4, 2, 0, 0, 0, 0, 0, 0, 0]);
eq('spent spell slots from the file are kept', sheet.spellcasting.slots.map((slot) => slot.used), [1, 0, 0, 0, 0, 0, 0, 0, 0]);
eq('pact magic stays empty for a non-Warlock', sheet.spellcasting.pact, { total: 0, used: 0 });
ok('derived slot totals are marked as the class table wrote them',
  sheet.spellcasting.proposed && sheet.spellcasting.proposed.className === 'Paladin'
  && sheet.spellcasting.proposed.level === 5 && sheet.spellcasting.proposed.ruleset === '2014'
  && sheet.spellcasting.proposed.slots[0] === 4 && sheet.spellcasting.proposed.slots[1] === 2);

eq('spells are grouped by level then name',
  sheet.spellcasting.spells.map((entry) => entry.name),
  ['Fire Bolt', 'Bless', 'Cure Wounds', 'Protection from Evil and Good', 'Sanctuary', 'Lesser Restoration', 'Stone Whisper']);
ok('a duplicated spell across containers appears once', sheet.spellcasting.spells.length === 7);
eq('prepared comes from prepared or alwaysPrepared', [
  spellNamed(sheet, 'Fire Bolt').prepared,
  spellNamed(sheet, 'Bless').prepared,
  spellNamed(sheet, 'Cure Wounds').prepared,
  spellNamed(sheet, 'Protection from Evil and Good').prepared,
  spellNamed(sheet, 'Sanctuary').prepared,
  spellNamed(sheet, 'Lesser Restoration').prepared,
  spellNamed(sheet, 'Stone Whisper').prepared,
], [true, true, false, true, true, false, true]);
ok('SRD spells carry the SRD tag',
  ['Fire Bolt', 'Bless', 'Cure Wounds', 'Protection from Evil and Good', 'Sanctuary', 'Lesser Restoration']
    .every((name) => spellNamed(sheet, name).srd === name));
ok('SRD spells do not keep source description text',
  sheet.spellcasting.spells.filter((entry) => entry.srd).every((entry) => !entry.notes));
ok('a spell outside the SRD keeps its plain-text source description',
  !spellNamed(sheet, 'Stone Whisper').srd
  && /spirits of the stone/.test(spellNamed(sheet, 'Stone Whisper').notes)
  && !/<[a-z]/i.test(spellNamed(sheet, 'Stone Whisper').notes));
eq('the spell level is mapped', spellNamed(sheet, 'Stone Whisper').level, 2);
eq('a cantrip keeps level zero', spellNamed(sheet, 'Fire Bolt').level, 0);

eq('class and subclass features up to the class level are mapped', sheet.features.map((entry) => entry.name), [
  'Divine Sense', 'Lay on Hands', 'Fighting Style', 'Spellcasting', 'Divine Smite', 'Divine Health',
  'Sacred Oath', 'Extra Attack', 'Oath of Devotion Spells', 'Channel Divinity: Sacred Weapon',
  'Steady Eye', 'Great Weapon Fighting',
]);
ok('boilerplate features are skipped', !featureNamed(sheet, 'Hit Points') && !featureNamed(sheet, 'Proficiencies') && !featureNamed(sheet, 'Ability Score Improvement'));
ok('features above the class level are skipped', !featureNamed(sheet, 'Aura of Protection') && !featureNamed(sheet, 'Aura of Devotion'));
ok('feature descriptions are plain text', sheet.features.every((entry) => entry.notes && !/<[a-z][^>]*>/i.test(entry.notes)));
ok('a feat description is mapped', /expertise in Perception/.test(featureNamed(sheet, 'Steady Eye').notes));
ok('a class option description is mapped', /reroll the die/.test(featureNamed(sheet, 'Great Weapon Fighting').notes));
ok('a known SRD species does not repeat its traits as features', !featureNamed(sheet, 'Dwarven Resilience') && !featureNamed(sheet, 'Dwarven Toughness'));

/* The report itself. */
eq('the report names the file', report.fileName, 'test-character.json');
eq('the report states the edition', report.edition, '2014');
ok('the report carries notes',
  report.notes.some((note) => /Maximum HP = 34 base \+ 2 bonus \+ CON \+3 × 5 \+ \(\+1\) per level × 5 = 56\./.test(note))
  && report.notes.some((note) => /uses the Paladin 5 table \(4 \/ 2\)/.test(note))
  && report.notes.some((note) => /Spent slots from the file are kept \(level 1: 1\)/.test(note)),
  JSON.stringify(report.notes));
eq('the report summary lists what reached the sheet', report.summary, {
  name: 'Borin Ironfist',
  className: 'Paladin',
  level: 5,
  subclass: 'Oath of Devotion',
  species: 'Dwarf',
  speciesChoice: 'Hill Dwarf',
  background: 'Acolyte',
  alignment: 'Neutral Good',
  xp: 6500,
  abilities: { str: 19, dex: 10, con: 16, int: 8, wis: 11, cha: 13 },
  saves: ['WIS', 'CHA'],
  skills: ['Athletics', 'Insight', 'Perception (expertise)', 'Persuasion', 'Religion'],
  maxHp: 56, curHp: 51, tempHp: 3,
  ac: 19,
  acParts: { armor: 16, shield: 2, dex: 0, other: 1 },
  speed: 25,
  hitDie: 'd10', hitDiceTotal: 5, hitDiceUsed: 1,
  attacks: ['Longsword +1'],
  spells: 7,
  features: 12,
  inventory: 9,
  slots: [4, 2, 0, 0, 0, 0, 0, 0, 0],
  pact: 0,
});

/* Modifiers that were read but have nowhere to go are named with their reason. */
eq('modifiers not carried are itemised', report.modifiersNotApplied, [
  { group: 'class', label: 'Proficiency — Heavy Armor', reason: 'the sheet has no armor-proficiency field', count: 1 },
  { group: 'class', label: 'Proficiency — Light Armor', reason: 'the sheet has no armor-proficiency field', count: 1 },
  { group: 'class', label: 'Proficiency — Medium Armor', reason: 'the sheet has no armor-proficiency field', count: 1 },
  { group: 'class', label: 'Proficiency — Shields', reason: 'the sheet has no armor-proficiency field', count: 1 },
  { group: 'item', label: 'Bonus — Ability Checks', reason: '', count: 1 },
  { group: 'item', label: 'Bonus — Saving Throws', reason: '', count: 1 },
  { group: 'race', label: 'Advantage — Poison Saving Throws', reason: '', count: 1 },
]);
eq('modifiers not carried total their counts', report.modifiersNotAppliedTotal, 7);

/* Every field that was not mapped is named, at the path it came from. */
ok('unmapped field paths are unique', new Set(report.unmapped.map((entry) => `${entry.path}|${entry.label}`)).size === report.unmapped.length);
eq('unmapped total counts every leaf', report.unmappedTotal, report.unmapped.reduce((sum, entry) => sum + entry.count, 0));
ok('unmapped entries are sorted by path', report.unmapped.every((entry, index, all) => index === 0 || all[index - 1].path.localeCompare(entry.path) <= 0));

const rootLabels = {
  gender: 'Gender (roleplay)',
  notes: 'Backstory, allies and other notes',
  traits: 'Personality traits, ideals, bonds, flaws and appearance',
  campaign: 'Campaign link and name',
  conditions: 'Active conditions and exhaustion',
  deathSaves: 'Death saves',
  actions: 'Actions, limited uses and spell uses',
  avatarUrl: 'Portrait and theme',
  readonlyUrl: 'D&D Beyond character link',
  preferences: 'Sheet preferences',
  lifestyleId: 'Lifestyle',
  age: 'Age (roleplay)',
};
for (const [key, label] of Object.entries(rootLabels)) {
  const entry = unmappedAt(report, key);
  ok(`unmapped root field "${key}" is named`, Boolean(entry) && entry.label === label, JSON.stringify(entry));
}
eq('a root field with no label is still named by its path', unmappedAt(report, 'mysteryHomebrewFlag'), {
  path: 'mysteryHomebrewFlag', label: '', count: 1,
});
ok('unhandled roots are listed even when empty', ['configuration', 'customDefenseAdjustments', 'customSenses', 'customSpeeds']
  .every((key) => Boolean(unmappedAt(report, key))));

const nestedChecks = [
  ['race.size', 1],
  ['race.sizeId', 1],
  ['race.sources[].pageNumber', 1],
  ['race.sources[].sourceType', 1],
  ['background.definition.id', 1],
  ['background.definition.description', 1],
  ['background.definition.sources[].pageNumber', 1],
  ['classes[].definition.id', 1],
  ['classes[].definition.description', 1],
  ['classes[].definition.sources[].pageNumber', 1],
  ['classes[].subclassDefinition.id', 1],
  ['classes[].subclassDefinition.description', 1],
  ['feats[].componentId', 1],
  ['feats[].componentTypeId', 1],
  ['feats[].definition.id', 1],
  ['feats[].definition.categories[].name', 1],
  ['options.class[].componentId', 1],
  ['options.class[].definition.id', 1],
  ['inventory[].definition.rarity', 8],
  ['inventory[].definition.canAttune', 8],
  ['inventory[].definition.description', 3],
  ['inventory[].definition.tags', 4],
  ['inventory[].definition.strengthRequirement', 2],
  ['inventory[].definition.stealthCheck', 2],
  ['inventory[].definition.range', 1],
  ['inventory[].definition.longRange', 1],
  ['inventory[].definition.damage.diceMultiplier', 1],
  ['customItems[].id', 1],
  ['customItems[].description', 1],
  ['customItems[].cost', 1],
  ['characterValues[].valueTypeId', 2],
  ['spells.race[].id', 1],
  ['spells.race[].usesSpellSlot', 1],
  ['spells.race[].definition.school', 1],
  ['spells.race[].definition.components', 2],
  ['spells.race[].definition.range', 1],
  ['spells.race[].definition.duration', 1],
  ['spells.item[].id', 1],
  ['spells.feat[].id', 1],
  ['classSpells[].entityTypeId', 1],
  ['classSpells[].characterClassId', 1],
  ['classSpells[].spells[].id', 5],
  ['classSpells[].spells[].usesSpellSlot', 5],
  ['classSpells[].spells[].definition.school', 5],
];
for (const [path, count] of nestedChecks) {
  const entry = unmappedAt(report, path);
  ok(`unmapped field "${path}" is named with its count`, Boolean(entry) && entry.count === count, JSON.stringify(entry));
}
ok('a custom skill proficiency is named', Boolean(report.unmapped.find((entry) => entry.path === 'customProficiencies[]'
  && /Custom skill proficiency: Glassblowing/.test(entry.label))));
ok('a stored non-name value is named', Boolean(report.unmapped.find((entry) => entry.path === 'characterValues[typeId 3]'
  && /Forge orange/.test(entry.label))));
const traitEntry = report.unmapped.find((entry) => entry.path === 'race.racialTraits[]');
ok('known-species trait text is named as not carried', Boolean(traitEntry) && /SRD species traits/.test(traitEntry.label), JSON.stringify(traitEntry));

for (const mappedPath of [
  'name', 'playerName', 'inspiration', 'alignmentId', 'currentXp', 'baseHitPoints', 'removedHitPoints',
  'stats[].id', 'stats[].value', 'bonusStats[].value', 'overrideStats[].value', 'currencies.gp',
  'classes[].level', 'classes[].isStartingClass', 'classes[].hitDiceUsed', 'classes[].definition.name',
  'classes[].definition.hitDice', 'classes[].definition.spellCastingAbilityId',
  'classes[].classFeatures[].definition.name', 'classes[].subclassDefinition.classFeatures[].name',
  'race.baseName', 'race.fullName', 'race.subRaceShortName', 'race.isLegacy', 'race.weightSpeeds.normal.walk',
  'race.weightSpeeds.override', 'background.definition.name', 'feats[].definition.name',
  'options.class[].definition.description', 'inventory[].equipped', 'inventory[].isAttuned',
  'inventory[].definition.weight', 'inventory[].definition.armorTypeId', 'inventory[].definition.properties[].name',
  'inventory[].definition.damage.diceString', 'characterValues[].valueId', 'characterValues[].value',
  'customProficiencies[].name', 'spellSlots[].available', 'pactMagic[].used',
  'spells.race[].alwaysPrepared', 'spells.race[].definition.description',
  'classSpells[].spells[].definition.definitionKey', 'classSpells[].spells[].prepared',
]) {
  ok(`mapped field "${mappedPath}" is not reported as unmapped`, !unmappedAt(report, mappedPath));
}
ok('modifier, stat and currency roots never appear as unmapped paths',
  report.unmapped.every((entry) => !/^(modifiers|stats|bonusStats|overrideStats|currencies)([.[]|$)/.test(entry.path)));
ok('known class features never appear as unmapped paths',
  report.unmapped.every((entry) => !/\.name$/.test(entry.path) || !/classFeatures/.test(entry.path)));

/* A field the importer has never heard of is still named, wherever it sits. */
{
  const character = clone(fixture);
  character.secretField = { nested: { value: 3 } };
  character.race.unknownNested = ['a', 'b'];
  character.spells.class = [{
    id: 9999, prepared: true, alwaysPrepared: false,
    definition: { id: 8888, name: 'Custom Zap', level: 1, description: '<p>Zap.</p>', customTag: 'x' },
    extraRowField: 1,
  }];
  const result = mapWith(character);
  ok('an unknown root field is named', Boolean(unmappedAt(result.report, 'secretField')) && unmappedAt(result.report, 'secretField').label === '');
  eq('an unknown array inside a handled root is named with its item count',
    unmappedAt(result.report, 'race.unknownNested'), { path: 'race.unknownNested', label: '', count: 2 });
  ok('an unknown field inside a known spell row is named',
    Boolean(unmappedAt(result.report, 'spells.class[].extraRowField'))
    && Boolean(unmappedAt(result.report, 'spells.class[].definition.customTag')));
  eq('an unknown non-SRD spell is still mapped with its plain-text description',
    spellNamed(result.sheet, 'Custom Zap').notes, 'Zap.');
}

/* Without the bundled SRD data the core mapping still works. */
{
  const noData = api.ddbToSheet(fixture, { data: null, fileName: 'offline.json' });
  eq('the mapper runs without SRD data', noData.sheet.meta.name, 'Borin Ironfist');
  eq('scores and HP still map without SRD data', [noData.sheet.abilities.str, noData.sheet.combat.maxHp], [19, 56]);
  ok('a weapon without SRD data is kept without an SRD tag and stays proficient',
    noData.sheet.attacks.length === 1 && noData.sheet.attacks[0].name === 'Longsword +1'
    && !('srd' in noData.sheet.attacks[0]) && noData.sheet.attacks[0].proficient !== false);
  ok('spells outside the SRD keep their notes without SRD data',
    spellNamed(noData.sheet, 'Stone Whisper').notes.length > 0 && !('srd' in spellNamed(noData.sheet, 'Stone Whisper')));
}

/* ---------------------------------------------------------------- */
/* Overrides and bonuses                                            */
/* ---------------------------------------------------------------- */

{
  const character = clone(fixture);
  character.overrideStats[0].value = 10;
  const result = mapWith(character);
  eq('an override score wins over stats, bonuses and item sets', result.sheet.abilities.str, 10);
  ok('the report says an override score was used', result.report.notes.some((note) => /override values/.test(note) && /STR/.test(note)));
}
{
  const character = clone(fixture);
  character.overrideHitPoints = 70;
  const result = mapWith(character);
  eq('an override hit point value wins', [result.sheet.combat.maxHp, result.sheet.combat.curHp], [70, 65]);
  ok('the report says the HP override was used', result.report.notes.some((note) => /Maximum HP is the override value in the file \(70\)/.test(note)));
  ok('HP bonuses do not linger in modifiers not carried',
    !result.report.modifiersNotApplied.some((entry) => /Hit Points/.test(entry.label)));
}
{
  const character = clone(fixture);
  character.bonusStats[1].value = 4;
  character.removedHitPoints = 999;
  const result = mapWith(character);
  eq('bonusStats raises the score before race and item modifiers', result.sheet.abilities.dex, 14);
  eq('current HP cannot go below zero', result.sheet.combat.curHp, 0);
}
{
  const character = clone(fixture);
  // A healing effect with dice attached to an attuned item is not a bonus to the maximum.
  character.modifiers.item.push({
    type: 'bonus', subType: 'hit-points', value: 2, dice: { diceCount: 2, diceValue: 4, diceString: '2d4' },
    friendlyTypeName: 'Bonus', friendlySubtypeName: 'Hit Points', componentId: 9006, componentTypeId: 112130694, requiresAttunement: true,
  });
  const result = mapWith(character);
  eq('a dice healing effect does not change max HP', result.sheet.combat.maxHp, 56);
  ok('a dice healing effect is named as not carried',
    Boolean(notApplied(result.report, 'item', 'Bonus — Hit Points')));
}

/* ---------------------------------------------------------------- */
/* Multiclass                                                        */
/* ---------------------------------------------------------------- */

{
  const character = clone(fixture);
  character.classes.push({
    id: 7770002, entityTypeId: 1446578651, level: 3, isStartingClass: false, hitDiceUsed: 0,
    definition: { id: 12, name: 'Wizard', hitDice: 6, spellCastingAbilityId: 4, sources: [{ sourceId: 1 }] },
    subclassDefinition: { id: 60, name: 'Evocation', isLegacy: true, sources: [{ sourceId: 1 }], classFeatures: [] },
    classFeatures: [{ definition: { name: 'Arcane Recovery', requiredLevel: 1, description: '<p>Recover slots on a short rest.</p>', isSubClassFeature: false } }],
  });
  const result = mapWith(character);
  eq('multiclass keeps the highest-level class', result.sheet.meta.className, 'Paladin');
  eq('multiclass keeps the subclass of that class', result.sheet.meta.subclass, 'Oath of Devotion');
  eq('multiclass totals the level', result.sheet.meta.level, 8);
  eq('multiclass hit dice total the level', [result.sheet.combat.hitDiceTotal, result.sheet.combat.hitDiceUsed], [8, 1]);
  ok('other classes are named in the notes',
    result.report.notes.some((note) => /Multiclass/.test(note) && /Wizard 3/.test(note) && /not kept/.test(note)));
  ok('other classes features are not added', !featureNamed(result.sheet, 'Arcane Recovery'));
  ok('mixed hit dice are named', result.report.notes.some((note) => /Wizard d6/.test(note) && /d10/.test(note)));
  ok('slots from the kept class level are not marked as a single-class table',
    !result.sheet.spellcasting.proposed);
  eq('slot totals still come from the kept class level', result.sheet.spellcasting.slots[0].total, 4);
}
{
  const character = clone(fixture);
  const fighter = clone(character.classes[0]);
  fighter.isStartingClass = false;
  fighter.level = 3;
  fighter.definition = { name: 'Fighter', hitDice: 10, sources: [{ sourceId: 1 }] };
  fighter.subclassDefinition = null;
  fighter.classFeatures = [];
  const paladin = clone(character.classes[0]);
  paladin.isStartingClass = true;
  paladin.level = 3;
  character.classes = [fighter, paladin];
  const result = mapWith(character);
  eq('a level tie keeps the starting class', result.sheet.meta.className, 'Paladin');
  eq('the tied-out class is still counted in the level', result.sheet.meta.level, 6);
  ok('the tied-out class is named', result.report.notes.some((note) => /Fighter 3/.test(note)));
}

/* ---------------------------------------------------------------- */
/* 2024 rules: lineages and legacy species increases                */
/* ---------------------------------------------------------------- */

{
  const character = clone(fixture);
  character.classes[0].definition.sources = [{ sourceId: 145 }];
  character.race.isLegacy = false;
  character.race.sources = [{ sourceId: 145 }];
  character.race.baseName = 'Elf';
  character.race.baseRaceName = 'Elf';
  character.race.fullName = 'Elf';
  delete character.race.subRaceShortName;
  character.race.weightSpeeds.normal.walk = 30;
  character.options.race = [
    { componentId: 1, componentTypeId: 2, definition: { id: 3, name: 'Wood Elf' } },
    { componentId: 4, componentTypeId: 5, definition: { id: 6, name: 'Intelligence' } },
  ];
  const result = mapWith(character, '2024');
  eq('a 2024 lineage is matched from the race options', result.sheet.meta.speciesChoice, 'Elven Lineage: Wood Elf');
  eq('the 2024 sheet sets its ruleset', result.sheet.meta.ruleset, '2024');
  ok('the race options themselves are named as not mapped',
    Boolean(unmappedAt(result.report, 'options.race[].definition.name'))
    && Boolean(unmappedAt(result.report, 'options.race[].componentId')));
  // A species that stops being known in the 2024 list still maps.
  ok('the 2024 species is mapped', result.sheet.meta.race === 'Elf');
}
{
  const character = clone(fixture);
  character.classes[0].definition.sources = [{ sourceId: 145 }];
  character.race.isLegacy = false;
  character.race.baseName = 'Tiefling';
  character.race.baseRaceName = 'Tiefling';
  character.race.fullName = 'Tiefling';
  delete character.race.subRaceShortName;
  character.options.race = [
    { definition: { name: 'Infernal Legacy' } },
    { definition: { name: 'Intelligence' } },
  ];
  const result = mapWith(character, '2024');
  eq('a legacy option name matches its 2024 lineage by its distinctive word',
    result.sheet.meta.speciesChoice, 'Fiendish Legacy: Infernal');
}
{
  const character = clone(fixture);
  character.classes[0].definition.sources = [{ sourceId: 145 }];
  character.race.isLegacy = false;
  character.race.baseName = 'Goliath';
  character.race.baseRaceName = 'Goliath';
  character.race.fullName = 'Goliath';
  delete character.race.subRaceShortName;
  character.options.race = [{ definition: { name: "Stone's Endurance" } }];
  const result = mapWith(character, '2024');
  eq('a 2024 giant ancestry is matched', result.sheet.meta.speciesChoice, "Giant Ancestry: Stone's Endurance");
}
{
  const character = clone(fixture);
  character.options = {
    class: character.options.class,
    race: [{ definition: { name: 'Black Dragon' } }],
    feat: [],
  };
  character.classes[0].definition.sources = [{ sourceId: 145 }];
  character.race.isLegacy = false;
  character.race.baseName = 'Dragonborn';
  character.race.baseRaceName = 'Dragonborn';
  character.race.fullName = 'Dragonborn';
  delete character.race.subRaceShortName;
  const result = mapWith(character, '2024');
  eq('a 2024 draconic ancestor is matched', result.sheet.meta.speciesChoice, 'Draconic Ancestor: Black');
}
{
  const character = clone(fixture);
  character.options = {
    class: character.options.class,
    race: [{ definition: { name: 'Forest Gnome' } }],
    feat: [],
  };
  character.race.baseName = 'Gnome';
  character.race.baseRaceName = 'Gnome';
  character.race.fullName = 'Forest Gnome';
  delete character.race.subRaceShortName;
  const result = mapWith(character);
  eq('a subrace with no SRD equivalent leaves the choice blank', result.sheet.meta.speciesChoice, '');
  ok('the unmatched subrace is named in the notes',
    result.report.notes.some((note) => /Forest Gnome/.test(note) && /no SRD subrace entry/.test(note)));
}
{
  const character = clone(fixture);
  character.race.fullName = 'Mountain Dwarf';
  character.race.subRaceShortName = 'Mountain';
  const result = mapWith(character);
  eq('a different 2014 subrace is not matched to the one SRD subrace', result.sheet.meta.speciesChoice, '');
  ok('the unmatched 2014 subrace is named', result.report.notes.some((note) => /Mountain Dwarf/.test(note)));
}
{
  // A 2014 species with a 2024 background: the background carries the increases.
  const character = clone(fixture);
  character.background.definition.sources = [{ sourceId: 145 }];
  character.feats.push({ definition: { name: 'Sage Ability Score Improvements', description: '<p>Increase two scores.</p>' } });
  character.modifiers.feat.push({ type: 'bonus', subType: 'intelligence-score', value: 2, friendlyTypeName: 'Bonus', friendlySubtypeName: 'Intelligence Score', isGranted: false });
  const result = mapWith(character);
  eq('a 2024 background still leaves the edition at 2014', result.sheet.meta.ruleset, '2014');
  eq('legacy species bonuses are not added on top of a 2024 background',
    [result.sheet.abilities.con, result.sheet.abilities.wis], [14, 10]);
  eq('a 2024 background ability increase feat is still applied', result.sheet.abilities.int, 10);
  ok('the applied background feat increase is not listed as unapplied',
    !notApplied(result.report, 'feat', 'Bonus — Intelligence Score'));
  ok('the suppressed species increases are named',
    Boolean(notApplied(result.report, 'race', 'Bonus — Constitution Score'))
    && notApplied(result.report, 'race', 'Bonus — Constitution Score').reason === 'the 2024 background grants the ability increases');
  ok('the ability score feat is not repeated as a feature',
    !featureNamed(result.sheet, 'Sage Ability Score Improvements')
    && result.report.notes.some((note) => /"Sage Ability Score Improvements"/.test(note)));
}

/* ---------------------------------------------------------------- */
/* Armor class: unarmored rules, armor types and shields            */
/* ---------------------------------------------------------------- */

{
  const character = bareCharacter();
  character.classes[0].definition.name = 'Barbarian';
  character.classes[0].definition.hitDice = 12;
  delete character.classes[0].definition.spellCastingAbilityId;
  character.classes[0].subclassDefinition = null;
  character.classes[0].classFeatures = [];
  character.classSpells = [];
  character.spells = { class: [], race: [], background: [], item: [], feat: [] };
  character.stats[0].value = 14;
  character.stats[1].value = 14;
  character.stats[2].value = 12;
  character.classes[0].classFeatures = [];
  character.modifiers.class.push({ type: 'set', subType: 'unarmored-armor-class', value: 0, statId: 3, friendlyTypeName: 'Set', friendlySubtypeName: 'Unarmored Armor Class' });
  const result = mapWith(character);
  eq('Barbarian Unarmored Defense uses 10 + DEX + CON', [result.sheet.combat.ac, result.sheet.combat.acParts], [14, { armor: 10, shield: 0, dex: 2, other: 2 }]);
  ok('the unarmored note names the ability', result.report.notes.some((note) => /Unarmored Defense: 10 \+ Constitution \(\+2\)/.test(note)), JSON.stringify(result.report.notes));
  eq('the Barbarian hit die is mapped', result.sheet.combat.hitDie, 'd12');
  ok('the Barbarian has no spells and no slots', result.sheet.spellcasting.slots.every((slot) => slot.total === 0) && result.sheet.spellcasting.spells.length === 0);
  eq('the unarmored rule is not listed as unapplied', notApplied(result.report, 'class', 'Set — Unarmored Armor Class'), null);
}
{
  const character = bareCharacter();
  character.classes[0].definition.name = 'Sorcerer';
  character.classes[0].definition.hitDice = 6;
  character.classes[0].subclassDefinition = null;
  character.classes[0].classFeatures = [];
  character.stats[1].value = 14;
  character.modifiers.class.push({ type: 'set', subType: 'unarmored-armor-class', value: 3, friendlyTypeName: 'Set', friendlySubtypeName: 'Unarmored Armor Class' });
  const result = mapWith(character);
  eq('Draconic Resilience sets a base AC of 13 plus Dexterity', [result.sheet.combat.ac, result.sheet.combat.acParts], [15, { armor: 13, shield: 0, dex: 2, other: 0 }]);
  ok('the base-AC note is included', result.report.notes.some((note) => /base of 13/.test(note) && /plus Dexterity/.test(note)));
}
{
  // Armor worn: the unarmored rule has no effect and is not listed as unapplied.
  const character = clone(fixture);
  character.modifiers.class.push({ type: 'set', subType: 'unarmored-armor-class', value: 3, friendlyTypeName: 'Set', friendlySubtypeName: 'Unarmored Armor Class' });
  const result = mapWith(character);
  eq('worn armor wins over an unarmored rule', [result.sheet.combat.ac, result.sheet.combat.acParts], [19, { armor: 16, shield: 2, dex: 0, other: 1 }]);
  ok('the unarmored rule is not listed as unapplied', !notApplied(result.report, 'class', 'Set — Unarmored Armor Class'));
}
{
  // Medium armor caps the Dexterity part at +2.
  const character = clone(fixture);
  character.stats[1].value = 18;
  character.inventory[0].definition.armorClass = 14;
  character.inventory[0].definition.armorTypeId = 2;
  character.inventory[0].definition.type = 'Medium Armor';
  character.modifiers.item = character.modifiers.item.filter((m) => m.componentId !== 9006);
  character.inventory[5].definition.armorClass = 12;
  const result = mapWith(character);
  eq('medium armor caps the Dexterity part at +2', result.sheet.combat.acParts, { armor: 14, shield: 2, dex: 2, other: 0 });
  eq('medium armor AC adds up', result.sheet.combat.ac, 18);
}
{
  // Heavy armor ignores the Dexterity penalty.
  const character = clone(fixture);
  character.stats[1].value = 8;
  const result = mapWith(character);
  eq('heavy armor ignores a Dexterity penalty', result.sheet.combat.acParts, { armor: 16, shield: 2, dex: 0, other: 1 });
  eq('a heavy-armor character with a Dexterity penalty keeps full AC', result.sheet.combat.ac, 19);
}
{
  // A modifier recorded but not usable is listed once, with its reason.
  const character = clone(fixture);
  character.modifiers.class.push({ type: 'bonus', subType: 'unarmored-movement', value: 10, friendlyTypeName: 'Bonus', friendlySubtypeName: 'Unarmored Movement' });
  character.modifiers.feat.push({ type: 'expertise', subType: 'glassblowing', friendlyTypeName: 'Expertise', friendlySubtypeName: 'Glassblowing' });
  character.modifiers.class.push({ type: 'proficiency', subType: 'choose-a-rogue-skill', friendlyTypeName: 'Proficiency', friendlySubtypeName: 'Choose a Rogue Skill' });
  const result = mapWith(character);
  eq('a choice placeholder does not become a tool', result.sheet.tools.map((entry) => entry.name), ["Smith's Tools"]);
  const placeholderEntries = result.report.modifiersNotApplied.filter((entry) => entry.label === 'Proficiency — Choose a Rogue Skill');
  ok('a choice placeholder is named once with its reason',
    placeholderEntries.length === 1 && placeholderEntries[0].reason === 'a choice placeholder; the chosen option is listed separately',
    JSON.stringify(placeholderEntries));
  eq('an unarmored speed bonus is not applied while wearing armor', result.sheet.combat.speed, 25);
  const moveEntries = result.report.modifiersNotApplied.filter((entry) => entry.label === 'Bonus — Unarmored Movement');
  ok('the unused unarmored speed bonus is named once with its reason',
    moveEntries.length === 1 && moveEntries[0].reason === 'requires no armor and no shield' && moveEntries[0].count === 1,
    JSON.stringify(moveEntries));
  const glassEntries = result.report.modifiersNotApplied.filter((entry) => entry.label === 'Expertise — Glassblowing');
  ok('an expertise modifier for no known skill is named once', glassEntries.length === 1 && glassEntries[0].reason === '', JSON.stringify(glassEntries));
}
{
  // A shield bonus (a magic shield) adds to the other part through its item modifier.
  const character = clone(fixture);
  character.modifiers.item.push({ type: 'bonus', subType: 'magic', value: 2, friendlyTypeName: 'Bonus', friendlySubtypeName: 'Magic', componentId: 9003, componentTypeId: 701257905 });
  const result = mapWith(character);
  eq('an equipped armor magic bonus lands in the other part', result.sheet.combat.acParts, { armor: 16, shield: 2, dex: 0, other: 3 });
  eq('an equipped armor magic bonus raises AC', result.sheet.combat.ac, 21);
}

/* ---------------------------------------------------------------- */
/* Attacks: proficiency, finesse, magic and counts                  */
/* ---------------------------------------------------------------- */

{
  const character = clone(fixture);
  character.modifiers.class = character.modifiers.class.filter((m) => !/weapons$/.test(m.subType || ''));
  character.modifiers.class.push({ type: 'proficiency', subType: 'club', friendlyTypeName: 'Proficiency', friendlySubtypeName: 'Club' });
  const result = mapWith(character);
  eq('a weapon outside the proficiency list is marked not proficient', result.sheet.attacks[0].proficient, false);
  eq('a non-proficient attack leaves out the proficiency bonus', result.sheet.attacks[0].bonus, '+4');
}
{
  const character = clone(fixture);
  character.modifiers.class = character.modifiers.class.filter((m) => !/weapons$/.test(m.subType || ''));
  character.modifiers.race = character.modifiers.race.filter((m) => m.subType !== 'battleaxe');
  const result = mapWith(character);
  ok('with no weapon proficiencies recorded the weapon stays proficient', result.sheet.attacks[0].proficient !== false && result.sheet.attacks[0].bonus === '+7');
}
{
  const character = clone(fixture);
  const dagger = character.inventory.find((item) => item.id === 1004);
  dagger.equipped = true;
  character.stats[0].value = 10;
  character.stats[1].value = 16;
  character.modifiers.item = character.modifiers.item.filter((m) => m.componentId !== 9005);
  const result = mapWith(character);
  const daggerRow = result.sheet.attacks.find((attack) => attack.name === 'Dagger');
  ok('an equipped finesse weapon uses the better of Strength and Dexterity', Boolean(daggerRow) && daggerRow.bonus === '+6', JSON.stringify(daggerRow));
  eq('finesse damage uses the chosen ability', daggerRow && daggerRow.damage, '1d4+3 piercing');
  eq('finesse keeps the count from extra attacks', daggerRow && daggerRow.count, 2);
  eq('the SRD tag matches the weapon name', daggerRow && daggerRow.srd, 'Dagger');
}
{
  const character = clone(fixture);
  character.inventory.push({
    id: 1010, quantity: 1, isAttuned: false, equipped: true,
    definition: {
      id: 9010, entityTypeId: 1782728300, name: 'Light Crossbow', type: 'Crossbow, Light', filterType: 'Weapon',
      attackType: 2, damage: { diceCount: 1, diceValue: 8, diceString: '1d8' }, damageType: 'Piercing',
      properties: [{ name: 'Ammunition' }, { name: 'Loading' }, { name: 'Two-Handed' }],
      weight: 5, magic: false, rarity: 'Common', canAttune: false,
    },
  });
  const result = mapWith(character);
  const bow = result.sheet.attacks.find((attack) => /Crossbow/i.test(attack.name));
  ok('a ranged weapon uses Dexterity and matches the SRD by sorted name', Boolean(bow)
    && bow.bonus === '+3' && bow.damage === '1d8 piercing'
    && /crossbow/i.test(bow.srd || '') && bow.proficient !== false, JSON.stringify(bow));
  eq('the crossbow name uses the weapon type, not the item name', bow && bow.name, 'Crossbow, Light');
}
{
  const character = clone(fixture);
  character.modifiers.item = character.modifiers.item.filter((m) => m.componentId !== 9001);
  const result = mapWith(character);
  eq('a magic bonus in the item name is read when no modifier supplies one',
    [result.sheet.attacks[0].name, result.sheet.attacks[0].magic, result.sheet.attacks[0].bonus], ['Longsword +1', 1, '+7']);
}
{
  const character = clone(fixture);
  character.modifiers.class = character.modifiers.class.filter((m) => m.subType !== 'extra-attacks');
  const result = mapWith(character);
  ok('with no extra attack rule the row has no count', !('count' in result.sheet.attacks[0]));
  character.modifiers.class.push({ type: 'set', subType: 'extra-attacks', value: 2, friendlyTypeName: 'Set', friendlySubtypeName: 'Extra Attacks' });
  const result2 = mapWith(character);
  eq('extra attacks set the attacks per action', result2.sheet.attacks[0].count, 3);
}
{
  // The same weapon twice in the inventory makes one attack row.
  const character = clone(fixture);
  const sword = clone(character.inventory.find((item) => item.id === 1003));
  sword.id = 1011;
  character.inventory.push(sword);
  const result = mapWith(character);
  eq('duplicate equipped weapons do not duplicate the attack row', result.sheet.attacks.length, 1);
}
{
  // An item modifier on an unattuned item has no effect, and is not listed.
  const character = clone(fixture);
  character.modifiers.item.push({ type: 'bonus', subType: 'magic', value: 2, friendlyTypeName: 'Bonus', friendlySubtypeName: 'Magic', componentId: 9004, componentTypeId: 1782728300 });
  const result = mapWith(character);
  eq('a modifier on an unequipped item leaves the equipped weapon alone', result.sheet.attacks[0].magic, 1);
}

/* ---------------------------------------------------------------- */
/* Spellcasting: Warlock pact magic, supplied slots and notes       */
/* ---------------------------------------------------------------- */

{
  const character = clone(fixture);
  character.classes[0].definition.name = 'Warlock';
  character.classes[0].definition.hitDice = 8;
  character.classes[0].definition.spellCastingAbilityId = 6;
  character.classes[0].subclassDefinition = null;
  character.classes[0].classFeatures = [];
  character.spellSlots = character.spellSlots.map((row) => ({ ...row, used: 0, available: 0 }));
  character.pactMagic[2].used = 1;
  const result = mapWith(character);
  eq('Warlock pact slots come from the Warlock table at the class level', [result.sheet.spellcasting.pact.total, result.sheet.spellcasting.pact.used], [2, 1]);
  eq('Warlock slots are not set from the class slot table', result.sheet.spellcasting.slots.every((slot) => slot.total === 0), true);
  ok('the derived pact total is noted', result.report.notes.some((note) => /Warlock 5 table gives 2/.test(note)));
  ok('the derived pact total is marked as the table wrote it', result.sheet.spellcasting.proposed && result.sheet.spellcasting.proposed.pact === 2);
}
{
  const character = clone(fixture);
  character.classes[0].definition.name = 'Warlock';
  character.classes[0].definition.hitDice = 8;
  character.classes[0].subclassDefinition = null;
  character.classes[0].classFeatures = [];
  character.pactMagic = { level: 3, used: 1, available: 2 };
  const result = mapWith(character);
  eq('pact slots set in the file are used as given', [result.sheet.spellcasting.pact.total, result.sheet.spellcasting.pact.used], [2, 1]);
  ok('the source pact total is noted', result.report.notes.some((note) => /Pact Magic slots come from the file \(2\)/.test(note)));
}
{
  // Multiclass Warlock: pact slots come from the Warlock level, not the character level.
  const character = clone(fixture);
  character.classes[0].level = 6;
  delete character.classes[0].definition.spellCastingAbilityId;
  character.classes[0].subclassDefinition = null;
  character.classes[0].classFeatures = [];
  character.classes.push({
    id: 7770003, entityTypeId: 1446578651, level: 3, isStartingClass: false, hitDiceUsed: 0,
    definition: { id: 10, name: 'Warlock', hitDice: 8, spellCastingAbilityId: 6, sources: [{ sourceId: 1 }] },
    classFeatures: [],
  });
  character.pactMagic = character.pactMagic.map((row) => ({ ...row, used: 0, available: 0 }));
  const result = mapWith(character);
  eq('multiclass pact slots use the Warlock level', [result.sheet.spellcasting.pact.total, result.sheet.spellcasting.pact.used], [2, 0]);
  eq('the spellcasting ability comes from the casting class', result.sheet.spellcasting.ability, 'cha');
}
{
  const character = clone(fixture);
  character.classes[0].definition.name = 'Wizard';
  character.classes[0].definition.hitDice = 6;
  character.classes[0].definition.spellCastingAbilityId = 4;
  character.classes[0].subclassDefinition = null;
  character.classes[0].classFeatures = [];
  character.spellSlots = character.spellSlots.map((row, index) => (index < 3
    ? { level: index + 1, used: index === 0 ? 2 : index === 1 ? 1 : 0, available: [4, 3, 2][index] }
    : { ...row, used: 0, available: 0 }));
  const result = mapWith(character);
  eq('slot totals available in the file are used as given',
    [result.sheet.spellcasting.slots.map((slot) => slot.total), result.sheet.spellcasting.slots.map((slot) => slot.used)],
    [[4, 3, 2, 0, 0, 0, 0, 0, 0], [2, 1, 0, 0, 0, 0, 0, 0, 0]]);
  ok('source slot totals are noted', result.report.notes.some((note) => /Spell slot totals come from the file \(4 \/ 3 \/ 2\)/.test(note)));
  ok('source slot totals are not replaced by a level-up proposal', !result.sheet.spellcasting.proposed);
  eq('Wizard spellcasting ability is Intelligence', result.sheet.spellcasting.ability, 'int');
}
{
  const character = clone(fixture);
  character.classes[0].definition.name = 'Wizard';
  character.classes[0].definition.hitDice = 6;
  character.classes[0].definition.spellCastingAbilityId = 4;
  character.classes[0].subclassDefinition = null;
  character.classes[0].classFeatures = [];
  character.spellSlots = character.spellSlots.map((row) => ({ ...row, used: 0, available: 0 }));
  const result = mapWith(character);
  eq('Wizard slot totals come from the full-caster table', result.sheet.spellcasting.slots.map((slot) => slot.total).slice(0, 3), [4, 3, 2]);
}
{
  // A level 1 2024 Paladin has slots in 2024 rules.
  const character = clone(fixture);
  character.classes[0].level = 1;
  character.classes[0].definition.sources = [{ sourceId: 145 }];
  character.classes[0].subclassDefinition = null;
  character.classes[0].classFeatures = [];
  character.spellSlots = character.spellSlots.map((row) => ({ ...row, used: 0, available: 0 }));
  const result = mapWith(character, '2024');
  eq('a level 1 2024 Paladin gets slots from the 2024 table', result.sheet.spellcasting.slots[0].total, 2);
}
{
  // Non-SRD spell text: HTML stripped, upcast text appended, length clamped,
  // and the upcast block named as one collapsed unmapped entry.
  const character = clone(fixture);
  const hidden = 'x'.repeat(4000);
  character.classes[0].classFeatures.push({
    definition: { name: 'Custom Lore', requiredLevel: 1, description: `<p>First <strong>line</strong>.</p><p>${hidden}</p>`, isSubClassFeature: false },
  });
  character.spells.class = [{
    id: 4001, prepared: false, alwaysPrepared: false,
    definition: {
      id: 8001, name: 'Custom Frost', level: 1,
      description: '<p>Cold &amp; sharp.</p><ul><li>Slow</li><li>Painful</li></ul>',
      atHigherLevels: { scaleType: 'spellscale', higherLevelDefinitions: [{ description: '<p>One more die.</p>' }] },
      school: 'Evocation',
    },
  }];
  const result = mapWith(character);
  const frost = spellNamed(result.sheet, 'Custom Frost');
  ok('non-SRD spell text is plain text with list items on their own lines',
    frost.notes.startsWith('Cold & sharp.\n• Slow\n• Painful\nAt higher levels: One more die.'), JSON.stringify(frost.notes));
  ok('feature text is clamped to 3000 characters',
    featureNamed(result.sheet, 'Custom Lore').notes.length === 3000);
  const upcast = unmappedAt(result.report, 'spells.class[].definition.atHigherLevels');
  ok('the spell upcast block is named once as a collapsed entry', Boolean(upcast) && upcast.label === 'Spell upcast text' && upcast.count === 1, JSON.stringify(upcast));
  ok('no leaf inside the upcast block is listed', result.report.unmapped.every((entry) => !/atHigherLevels\./.test(entry.path)));
}

/* Spells with a description longer than 3000 characters are clamped on import. */
{
  const character = clone(fixture);
  character.spells.race[0].definition.description = `<p>${'x'.repeat(4000)}</p>`;
  const result = mapWith(character);
  eq('imported spell notes are clamped to 3000 characters', spellNamed(result.sheet, 'Stone Whisper').notes.length, 3000);
}

/* ---------------------------------------------------------------- */
/* Species unknown to the SRD                                       */
/* ---------------------------------------------------------------- */

{
  const character = clone(fixture);
  character.race.baseName = 'Githyanki';
  character.race.baseRaceName = 'Githyanki';
  character.race.fullName = 'Githyanki';
  character.race.subRaceShortName = '';
  character.race.racialTraits = [
    { definition: { name: 'Ability Score Increase', description: '<p>Increase Intelligence.</p>' } },
    { definition: { name: 'Astral Knowledge', description: '<p>You know the <em>astral</em> paths.</p>' } },
  ];
  const result = mapWith(character);
  eq('an unknown species name is still mapped', result.sheet.meta.race, 'Githyanki');
  eq('an unknown species has no SRD choice', result.sheet.meta.speciesChoice, '');
  ok('unknown species traits are added to Features as plain text',
    Boolean(featureNamed(result.sheet, 'Astral Knowledge'))
    && featureNamed(result.sheet, 'Astral Knowledge').notes === 'You know the astral paths.');
  ok('the species ability score increase trait is skipped', !featureNamed(result.sheet, 'Ability Score Increase'));
  ok('the report says the species is not in the SRD list',
    result.report.notes.some((note) => /Githyanki is not in the bundled SRD species list/.test(note)));
  ok('trait text is not also reported as unmapped', !unmappedAt(result.report, 'race.racialTraits[]'));
}

/* ---------------------------------------------------------------- */
/* The description text helper and normalization of spell notes     */
/* ---------------------------------------------------------------- */

eq('description HTML becomes plain lines', api.ddbText('<p>Hello <strong>there</strong> &amp; welcome.</p><ul><li>One</li><li>Two</li></ul>'),
  'Hello there & welcome.\n\u2022 One\n\u2022 Two');
eq('table cells are joined with a dash', api.ddbText('<table><tr><th>Name</th><th>Effect</th></tr><tr><td>Rage</td><td>+2 damage</td></tr></table>'), 'Name — Effect\nRage — +2 damage');
eq('scripts are removed with their content', api.ddbText('<p>Safe</p><script>alert(1)</script>'), 'Safe');
eq('numeric entities are decoded', api.ddbText('<p>It&#8217;s 5&#36; &lt;fine&gt;.</p>'), 'It\u2019s 5$ <fine>.');
eq('an empty value gives an empty string', api.ddbText(null), '');
{
  const longNotes = 'a'.repeat(5000);
  const normalized = api.normalize(api.mergeDefaults(api.defaultState(), {
    spellcasting: { spells: [
      { id: 's1', name: 'Long', level: 1, prepared: true, notes: longNotes },
      { id: 's2', name: 'Blank', level: 1, notes: '   ' },
      { id: 's3', name: 'Short', level: 0, notes: '  Keep me.  ' },
    ] },
  }));
  const [longSpell, blankSpell, shortSpell] = normalized.spellcasting.spells;
  eq('normalize clamps spell notes to 3000 characters', longSpell.notes.length, 3000);
  ok('normalize drops a blank spell note', !('notes' in blankSpell));
  eq('normalize trims a kept spell note', shortSpell.notes, 'Keep me.');
}

/* ---------------------------------------------------------------- */

if (failures.length) {
  console.error(`FAIL — ${failures.length} of ${checks} checks failed\n`);
  for (const failure of failures.slice(0, 40)) console.error(`  - ${failure}`);
  if (failures.length > 40) console.error(`  ... and ${failures.length - 40} more`);
  process.exit(1);
}

console.log(`PASS — ${checks.toLocaleString('en-US')} checks`);
console.log('  D&D Beyond v5 shape detection (bare object and data envelope) and rules edition choice');
console.log('  the synthetic sample: identity, scores, HP, hit dice, AC breakdown, saves, skills, attacks, spells, slots, features, inventory, coins');
console.log('  overrides, multiclass, 2024 lineages and legacy species increases, unarmored AC, weapon proficiency, Warlock pact magic');
console.log('  every unmapped field named at its path, modifier leftovers itemised, source spell text kept and clamped');
