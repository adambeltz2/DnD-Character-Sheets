#!/usr/bin/env node
/**
 * Round-trip and validation checks for the homebrew content importer.
 *
 *   node tools/test-homebrew.js
 *
 * The functions under test are read straight out of app.js, so this cannot
 * drift from the shipped code: it fails loudly if a function it needs has been
 * renamed or restructured, rather than silently testing nothing.
 *
 * Exits non-zero on any failure.
 */

const fs = require('fs');
const path = require('path');

const source = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');

function endOfStatement(start) {
  let depth = 0;
  let quote = null;
  for (let i = start; i < source.length; i += 1) {
    const char = source[i];
    if (quote) {
      if (char === '\\') i += 1;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'" || char === '`') quote = char;
    else if (char === '{' || char === '[' || char === '(') depth += 1;
    else if (char === '}' || char === ']' || char === ')') depth -= 1;
    else if (char === ';' && depth === 0) return i + 1;
  }
  throw new Error('unterminated declaration');
}

function constDeclaration(name) {
  const marker = `const ${name} =`;
  const start = source.indexOf(marker);
  if (start === -1) throw new Error(`could not find "${marker}" in app.js`);
  return source.slice(start, endOfStatement(start));
}

function functionDeclaration(name) {
  const marker = `function ${name}(`;
  const start = source.indexOf(marker);
  if (start === -1) throw new Error(`could not find "${marker}" in app.js`);
  let depth = 0;
  let quote = null;
  for (let i = source.indexOf('{', start); i < source.length; i += 1) {
    const char = source[i];
    if (quote) {
      if (char === '\\') i += 1;
      else if (char === quote) quote = null;
      continue;
    }
    // Comments and regex literals can hold quotes or braces; skip both.
    if (char === '/' && source[i + 1] === '/') {
      i = source.indexOf('\n', i);
      if (i === -1) break;
      continue;
    }
    if (char === '/' && source[i + 1] === '*') {
      i = source.indexOf('*/', i) + 1;
      continue;
    }
    if (char === '/') {
      let j = i + 1;
      let closed = false;
      for (; j < source.length && source[j] !== '\n'; j += 1) {
        if (source[j] === '\\') j += 1;
        else if (source[j] === '/') { closed = true; break; }
      }
      if (closed) { i = j; continue; }
    }
    if (char === '"' || char === "'" || char === '`') quote = char;
    else if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`unterminated "${marker}" in app.js`);
}

const constants = [
  'num', 'clamp', 'uid', 'isObject', 'COINS', 'SKILLS', 'HOMEBREW_LIMIT', 'HOMEBREW_CSV_COLUMNS',
  'APP_VERSION', 'GRANT_SOURCES',
  'HOMEBREW_TYPES', 'HOMEBREW_TYPE_ALIASES', 'HOMEBREW_CSV_KEYS',
];
const functions = [
  'homebrewType', 'homebrewBool', 'splitHomebrewList', 'skillKey', 'normalizeSkillList', 'normalizeNameList',
  'entrySkillKeys', 'skillLabel', 'entrySkillLabels', 'parseCostText',
  'normalizeHomebrewEntry', 'collectHomebrew', 'parseHomebrewJson',
  'homebrewCsvColumns', 'parseHomebrewCsv', 'homebrewCsvRows', 'homebrewSummary',
  'mergeHomebrewEntries', 'sheetHasHomebrew', 'clearSkillGrant', 'applyIdentitySkills',
  'emptyGrantMap', 'grantNameKey', 'listHasName', 'addNameRow', 'removeNameRow', 'clearNameGrant', 'applyNameGrants',
  'applyIdentityGrants',
  'builderApplyIdentitySkills', 'builderApplyNameGrants', 'builderApplyIdentityGrants',
  'parseCsv', 'csvValue', 'csvCell',
  'withHomebrewData', 'sheetSourceKeys', 'homebrewUsedBySheet', 'sheetExportPayload',
  'homebrewCarriedBySheet', 'splitSheetPayload',
];

const api = eval([
  ...constants.map(constDeclaration),
  ...functions.map(functionDeclaration),
  'let state = { spellcasting: { spells: [] }, attacks: [], inventory: [], features: [], tools: [], languages: [], meta: { skillGrants: { background: [], species: [], subclass: [] }, toolGrants: { background: [], species: [], subclass: [] }, languageGrants: { background: [], species: [], subclass: [] } } };',
  'const api = {',
  `  ${constants.join(', ')},`,
  `  ${functions.join(', ')},`,
  '  setState: (next) => { state = next; },',
  '  getState: () => state,',
  '};',
  'api;',
].join('\n'));

for (const name of [...constants, ...functions]) {
  if (typeof api[name] === 'undefined') throw new Error(`extraction returned no value for ${name}`);
}
if (!/splitHomebrewList/.test(api.normalizeHomebrewEntry.toString())) {
  throw new Error('normalizeHomebrewEntry came out without its property reader');
}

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

/** Key order must not decide whether two entries are equal. */
function canon(value) {
  if (Array.isArray(value)) return value.map(canon);
  if (value && typeof value === 'object') {
    return Object.keys(value).sort().reduce((acc, key) => {
      acc[key] = canon(value[key]);
      return acc;
    }, {});
  }
  return value;
}

const strip = (entries) => entries.map(({ id, ...entry }) => canon(entry));

const PACK = {
  format: 'adventurers-ledger-homebrew',
  version: 1,
  name: 'Test pack',
  entries: [
    {
      type: 'spell',
      name: 'Ember Lash',
      level: 1,
      school: 'Evocation',
      time: '1 bonus action',
      range: '30 feet',
      comp: 'VS',
      duration: 'Instantaneous',
      concentration: true,
      ritual: false,
      classes: ['Wizard', 'Sorcerer'],
      desc: 'A whip of embers lashes out.',
    },
    {
      type: 'weapon',
      name: 'Cutlass',
      category: 'Martial Melee',
      range: 'Melee',
      dmg: '1d8',
      dtype: 'Slashing',
      props: ['Finesse', 'Light'],
      weight: 3,
      cost: '25 gp',
      desc: 'A short, broad blade for close work.',
    },
    {
      type: 'armor',
      name: 'Dented Plate',
      category: 'Heavy',
      ac: 18,
      strMin: 15,
      stealth: true,
      weight: 65,
      cost: '1500 gp',
      desc: 'Battered plate that has seen better campaigns.',
    },
    {
      type: 'item',
      name: 'Potion of Vigor',
      category: 'Potion',
      qty: 2,
      weight: 0.5,
      cost: '50 gp',
      desc: 'Tastes of iron and honey.',
    },
    {
      type: 'feature',
      name: 'Steel Resolve',
      class: 'Fighter',
      level: 3,
      desc: 'You steady yourself as a reaction.',
    },
    {
      type: 'species',
      name: 'Saltborn',
      traits: 'You can breathe salt water and hold your breath for an hour.',
      skills: ['Perception', 'survival'],
      tools: ['Herbalism kit'],
      languages: ['Aquan'],
    },
    {
      type: 'subclass',
      name: 'Harbour Warden',
      class: 'Fighter',
      level: 3,
      skills: ['Insight'],
      tools: ["Navigator's tools"],
      desc: 'You guard the docks, and the tide answers when you call.',
    },
  ],
};

/* 1. A JSON pack becomes typed entries. */
{
  const parsed = api.parseHomebrewJson(JSON.stringify(PACK));
  eq('pack entry count', parsed.entries.length, 7);
  eq('pack problems', parsed.problems, []);
  eq('pack types', parsed.entries.map((entry) => entry.type),
    ['spell', 'weapon', 'armor', 'gear', 'feature', 'species', 'subclass']);
  eq('feature class alias', parsed.entries[4].className, 'Fighter');
  eq('spell class list', parsed.entries[0].classes, ['Wizard', 'Sorcerer']);
  eq('gear qty', parsed.entries[3].qty, 2);
  eq('cost text', parsed.entries[1].cost, { quantity: 25, unit: 'gp' });
  eq('species traits become the description', parsed.entries[5].desc,
    'You can breathe salt water and hold your breath for an hour.');
  eq('species skills are canonical', parsed.entries[5].skills, ['perception', 'survival']);
  eq('species tools', parsed.entries[5].tools, ['Herbalism kit']);
  eq('species languages', parsed.entries[5].languages, ['Aquan']);
  eq('subclass class', parsed.entries[6].className, 'Fighter');
  eq('subclass skills are canonical', parsed.entries[6].skills, ['insight']);
  eq('subclass tools', parsed.entries[6].tools, ["Navigator's tools"]);
  eq('summary', api.homebrewSummary(parsed.entries),
    '1 spell · 1 weapon · 1 armor · 1 item · 1 feature · 1 species · 1 subclass');
}

/* 2. A bare array and the SRD's own shape are accepted too. */
{
  eq('bare array', api.parseHomebrewJson(JSON.stringify(PACK.entries)).entries.length, 7);
  const shaped = api.parseHomebrewJson(JSON.stringify({
    spells: [PACK.entries[0]],
    items: [PACK.entries[3]],
    features: [PACK.entries[4]],
    species: [PACK.entries[5]],
    subclasses: [PACK.entries[6]],
  }));
  eq('SRD-shaped pack count', shaped.entries.length, 5);
  eq('SRD-shaped types', shaped.entries.map((entry) => entry.type).sort(),
    ['feature', 'gear', 'species', 'spell', 'subclass']);
}

/* 3. Each unusable row is skipped with a reason, and the good row survives. */
{
  const result = api.parseHomebrewJson(JSON.stringify([
    { type: 'spell', name: '', level: 1 },
    { type: 'ritual', name: 'Mystery' },
    { type: 'weapon', name: 'Fine Blade', dmg: '1d8+1' },
    { type: 'weapon', name: 'Bad Blade', dmg: 'big' },
    { type: 'armor', name: 'Buckler', ac: '' },
    { type: 'spell', name: 'Odd', level: 'lots' },
  ]));
  eq('good row kept', result.entries.map((entry) => entry.name), ['Fine Blade']);
  eq('skip count', result.problems.length, 5);
  ok('missing name reported', result.problems[0] === 'entry 1: missing Name', result.problems[0]);
  ok('unknown type reported', /entry 2: unknown type/.test(result.problems[1]), result.problems[1]);
  ok('damage reported', result.problems[2] === 'entry 4: Damage must look like 1d8', result.problems[2]);
  ok('AC reported', result.problems[3] === 'entry 5: missing AC', result.problems[3]);
  ok('level reported', result.problems[4] === 'entry 6: Level must be a number', result.problems[4]);
  ok('bonus damage is legal', result.entries[0].dmg === '1d8+1');
}

/* 3b. A subclass needs its class; species may arrive under the "race" name. */
{
  const parsed = api.parseHomebrewJson(JSON.stringify([
    { type: 'subclass', name: 'Nameless Path' },
    { type: 'race', name: 'Reefkin', traits: 'You can see in dim light.' },
    { type: 'species', name: 'Tidekin', traits: ['Darkvision', 'Swim speed'] },
    { type: 'archetype', name: 'Tidecaller', class: 'Druid', level: 'soon' },
    { type: 'species', name: 'Typos', skills: 'Perception; Bogus Skill' },
  ]));
  eq('subclass without a class is refused', parsed.entries.map((entry) => entry.name), ['Reefkin', 'Tidekin']);
  eq('race alias lands as a species', parsed.entries[0].type, 'species');
  eq('species traits kept', parsed.entries[0].desc, 'You can see in dim light.');
  eq('species trait lists join up', parsed.entries[1].desc, 'Darkvision · Swim speed');
  ok('missing class reported', parsed.problems[0] === 'entry 1: missing Class', parsed.problems[0]);
  ok('subclass level reported', parsed.problems[1] === 'entry 4: Level must be a number', parsed.problems[1]);
  ok('unknown skill reported', parsed.problems[2] === 'entry 5: unknown skill "Bogus Skill"', parsed.problems[2]);
}

/* 4. JSON that is not a pack is refused with a readable reason. */
{
  ok('invalid JSON', api.parseHomebrewJson('{').problems[0] === 'That file is not valid JSON.');
  ok('no entry list', /No entries found/.test(api.parseHomebrewJson('{"name":"x"}').problems[0]));
}

/* 5. Every field survives an export to CSV and back. */
{
  const normalized = api.parseHomebrewJson(JSON.stringify(PACK)).entries;
  const rows = api.homebrewCsvRows(normalized);
  eq('header row', rows[0], api.HOMEBREW_CSV_COLUMNS);
  const text = rows.map((row) => row.map(api.csvCell).join(',')).join('\r\n');
  const back = api.parseHomebrewCsv(text);
  eq('CSV problems', back.problems, []);
  eq('CSV round trip', strip(back.entries), strip(normalized));
}

/* 6. Column order and header aliases do not matter. */
{
  const text = [
    'Description,Type,Level,Damage,AC,Category,Weight (lb),Cost,Class,Name',
    'A folding blade.,Weapon,,1d6,,Martial Melee,2,10 gp,,Foldblade',
    'A steady stance.,Feature,4,,,,,,,Steady Stance',
  ].join('\r\n');
  const parsed = api.parseHomebrewCsv(text);
  eq('reordered CSV problems', parsed.problems, []);
  eq('reordered CSV names', parsed.entries.map((entry) => entry.name), ['Foldblade', 'Steady Stance']);
  eq('reordered damage', parsed.entries[0].dmg, '1d6');
  eq('reordered feature level', parsed.entries[1].level, 4);
}

/* 7. A CSV without the two essential columns is refused. */
{
  const parsed = api.parseHomebrewCsv('Type,Level\r\nSpell,1');
  eq('missing header entries', parsed.entries, []);
  ok('missing header reason', /Type and Name/.test(parsed.problems[0]), parsed.problems[0]);
  eq('no data rows', api.parseHomebrewCsv('Type,Name').problems[0], 'That CSV has no data rows.');
}

/* 8. Type aliases, booleans, lists and costs. */
{
  eq('spells alias', api.homebrewType('Spells'), 'spell');
  eq('armour alias', api.homebrewType('Armour'), 'armor');
  eq('item alias', api.homebrewType('items'), 'gear');
  eq('race alias', api.homebrewType('Race'), 'species');
  eq('ancestry alias', api.homebrewType('ancestry'), 'species');
  eq('archetype alias', api.homebrewType('Archetype'), 'subclass');
  eq('unknown alias', api.homebrewType('monster'), '');
  eq('skill from a label', api.skillKey('Sleight of Hand'), 'sleight-of-hand');
  eq('skill from a key', api.skillKey('sleight-of-hand'), 'sleight-of-hand');
  eq('skill from loose text', api.skillKey('ANIMAL  handling'), 'animal-handling');
  eq('unknown skill', api.skillKey('Bogus'), '');
  eq('boolean yes', api.homebrewBool('Yes'), true);
  eq('boolean no', api.homebrewBool('No'), false);
  eq('boolean blank', api.homebrewBool(''), false);
  eq('list from cell', api.splitHomebrewList('Finesse; Light'), ['Finesse', 'Light']);
  eq('list from array', api.splitHomebrewList(['Two-handed']), ['Two-handed']);
  eq('cost with unit', api.parseCostText('25 gp'), { quantity: 25, unit: 'gp' });
  eq('cost bare number', api.parseCostText('15'), { quantity: 15, unit: 'gp' });
  eq('cost object', api.parseCostText({ quantity: 3, unit: 'pp' }), { quantity: 3, unit: 'pp' });
  eq('cost junk', api.parseCostText('varies'), null);
  eq('cost zero', api.parseCostText('0 gp'), null);
}

/* 9. Level and AC are clamped into legal ranges. */
{
  const parsed = api.parseHomebrewJson(JSON.stringify([
    { type: 'spell', name: 'Overreach', level: 12 },
    { type: 'feature', name: 'Early', level: 0 },
    { type: 'armor', name: 'Tower', ac: 40 },
    { type: 'subclass', name: 'Late Path', class: 'Rogue', level: 0 },
  ]));
  eq('spell clamp', parsed.entries[0].level, 9);
  eq('feature clamp', parsed.entries[1].level, 1);
  eq('armor clamp', parsed.entries[2].ac, 30);
  eq('subclass clamp', parsed.entries[3].level, 1);
}

/* 10. A bulk add skips what the sheet already records. */
{
  const spell = api.normalizeHomebrewEntry({ type: 'spell', name: 'Ember Lash' }).entry;
  const feature = api.normalizeHomebrewEntry({ type: 'feature', name: 'Steady Stance', level: 3 }).entry;
  const species = api.normalizeHomebrewEntry({ type: 'species', name: 'Saltborn' }).entry;
  const subclass = api.normalizeHomebrewEntry({ type: 'subclass', name: 'Harbour Warden', class: 'Fighter' }).entry;
  const empty = () => ({ meta: {}, spellcasting: { spells: [] }, attacks: [], inventory: [], features: [] });

  api.setState(empty());
  eq('nothing on an empty sheet', api.sheetHasHomebrew(spell), false);

  api.setState({ ...empty(), spellcasting: { spells: [{ name: 'Ember Lash', srd: 'Ember Lash' }] } });
  eq('tagged copy found', api.sheetHasHomebrew(spell), true);

  api.setState({ ...empty(), spellcasting: { spells: [{ name: 'Ember Lash (tweaked)' }] } });
  eq('renamed without tag is not the same copy', api.sheetHasHomebrew(spell), false);

  api.setState({ ...empty(), spellcasting: { spells: [{ name: 'Ember Lash (tweaked)', srd: 'ember lash' }] } });
  eq('tag survives a rename', api.sheetHasHomebrew(spell), true);

  api.setState({ ...empty(), features: [{ name: 'Steady Stance' }] });
  eq('features match in their own list', api.sheetHasHomebrew(feature), true);
  eq('spell is not found in features', api.sheetHasHomebrew(spell), false);

  api.setState({ ...empty(), meta: { race: 'saltborn' } });
  eq('species is found on meta', api.sheetHasHomebrew(species), true);
  api.setState({ ...empty(), meta: { race: 'Saltborn', subclass: 'Harbour Warden' } });
  eq('subclass is found on meta', api.sheetHasHomebrew(subclass), true);
  api.setState(empty());
}

/* 11. Re-importing updates by type + name and adds what is new. */
{
  const existing = api.parseHomebrewJson(JSON.stringify(PACK)).entries;
  const target = existing.find((entry) => entry.name === 'Ember Lash');
  const other = existing.find((entry) => entry.name === 'Cutlass');
  const incoming = api.parseHomebrewJson(JSON.stringify({
    entries: [
      { type: 'spell', name: 'ember lash', level: 2, school: 'Evocation' },
      { type: 'feature', name: 'New Trick', class: 'Rogue', level: 5 },
    ],
  })).entries;
  const merged = api.mergeHomebrewEntries(existing, incoming);
  eq('merge counts', [merged.added, merged.updated], [1, 1]);
  eq('merge size', merged.entries.length, 8);
  eq('merge updated level', merged.entries.find((entry) => entry.name === 'ember lash').level, 2);
  eq('merge keeps id', merged.entries.find((entry) => entry.name === 'ember lash').id, target.id);
  eq('merge leaves others alone', merged.entries.find((entry) => entry.name === 'Cutlass').id, other.id);
}

/* 12. The cap is reported, not silently applied. */
{
  const crowd = Array.from({ length: api.HOMEBREW_LIMIT + 1 }, (_, index) => ({
    type: 'item', name: `Item ${index + 1}`,
  }));
  const parsed = api.parseHomebrewJson(JSON.stringify(crowd));
  eq('cap keeps the limit', parsed.entries.length, api.HOMEBREW_LIMIT);
  ok('cap is reported', /only the first 500 entries/.test(parsed.problems[0]), parsed.problems[0]);
}

/* 13. The builder gets homebrew tabs, with homebrew shadowing the SRD. */
{
  const entries = api.parseHomebrewJson(JSON.stringify(PACK)).entries;
  const srd = {
    spells: [{ name: 'Fire Bolt', classes: ['Wizard'], level: 0 }],
    weapons: [{ name: 'Cutlass', dmg: '1d6', dtype: 'Slashing', category: 'Martial Melee' }],
    armor: [{ name: 'Chain Mail', ac: 16, category: 'Heavy' }],
    gear: [{ name: 'Rope', category: 'Adventuring gear' }],
  };
  const merged = api.withHomebrewData(srd, entries);
  eq('builder keeps the SRD spell', merged.spells.map((spell) => spell.name), ['Ember Lash', 'Fire Bolt']);
  eq('builder weapon is shadowed by homebrew', merged.weapons.map((weapon) => weapon.name), ['Cutlass']);
  eq('builder uses the homebrew damage', merged.weapons[0].dmg, '1d8');
  eq('builder gear joins homebrew', merged.gear.map((item) => item.name), ['Potion of Vigor', 'Rope']);
  eq('builder armour joins homebrew', merged.armor.map((item) => item.name), ['Dented Plate', 'Chain Mail']);
  eq('builder marks homebrew', [merged.spells[0].homebrew, merged.weapons[0].homebrew], [true, true]);
  eq('SRD input is untouched', srd.weapons[0].dmg, '1d6');
  eq('spell classes survive the merge', merged.spells[0].classes, ['Wizard', 'Sorcerer']);
  eq('no homebrew leaves SRD-only data alone', api.withHomebrewData({ spells: [], weapons: [] }, []).spells, []);
}

/* 14. An export carries only the homebrew the sheet still uses. */
{
  const entries = api.parseHomebrewJson(JSON.stringify(PACK)).entries;
  const sheet = {
    meta: { name: 'Salt', race: 'Saltborn', subclass: 'Harbour Warden' },
    spellcasting: { spells: [{ name: 'Ember Lash', srd: 'Ember Lash' }], pact: { total: 2, used: 1 } },
    attacks: [{ name: 'Cutlass +1', srd: 'Cutlass' }, { name: 'Longsword' }],
    inventory: [{ name: 'Dented Plate', srd: 'dented plate' }, { name: 'Rope' }],
    features: [{ name: 'Steel Resolve', srd: 'Steel Resolve', uses: { max: 1, used: 1, recharge: 'short' } }],
  };
  const payload = api.sheetExportPayload(sheet, entries);
  eq('carried entries', payload.homebrew.map((entry) => entry.name).sort(),
    ['Cutlass', 'Dented Plate', 'Ember Lash', 'Harbour Warden', 'Saltborn', 'Steel Resolve']);
  ok('no library ids travel', payload.homebrew.every((entry) => entry.id === undefined));
  eq('payload keeps the sheet', payload.meta.name, 'Salt');
  eq('the file is stamped with the build that wrote it', payload.appVersion, api.APP_VERSION);
  eq('unused homebrew stays home', payload.homebrew.some((entry) => entry.name === 'Potion of Vigor'), false);

  const split = api.splitSheetPayload(JSON.parse(JSON.stringify(payload)));
  eq('split removes the carried block', Object.prototype.hasOwnProperty.call(split.sheet, 'homebrew'), false);
  eq('the version stamp stays out of the sheet', Object.prototype.hasOwnProperty.call(split.sheet, 'appVersion'), false);
  eq('the export keeps feature uses', JSON.stringify(split.sheet.features[0].uses),
    JSON.stringify({ max: 1, used: 1, recharge: 'short' }));
  eq('the export keeps Pact slots', JSON.stringify(split.sheet.spellcasting.pact),
    JSON.stringify({ total: 2, used: 1 }));
  eq('split validates the block', split.carried.entries.length, 6);
  eq('split problems', split.carried.problems, []);
  eq('carried text arrives intact', split.carried.entries.find((entry) => entry.name === 'Cutlass').desc,
    'A short, broad blade for close work.');

  eq('a plain sheet exports as before', api.sheetExportPayload({ meta: {} }, entries).homebrew, undefined);
  eq('a plain sheet has nothing to import', api.splitSheetPayload({ meta: {} }).carried.entries, []);
  const broken = api.splitSheetPayload({
    meta: {},
    homebrew: [{ type: 'spell', name: '' }, { type: 'spell', name: 'Good', level: 1 }],
  });
  eq('bad carried rows are skipped', broken.carried.entries.map((entry) => entry.name), ['Good']);
  eq('bad carried rows are reported', broken.carried.problems.length, 1);
}

/* 15. The shipped sample pack is valid, and both formats agree. */
{
  const jsonText = fs.readFileSync(path.join(__dirname, '..', 'samples', 'homebrew-sample.json'), 'utf8');
  const csvText = fs.readFileSync(path.join(__dirname, '..', 'samples', 'homebrew-sample.csv'), 'utf8');
  const fromJson = api.parseHomebrewJson(jsonText);
  const fromCsv = api.parseHomebrewCsv(csvText);
  eq('sample JSON problems', fromJson.problems, []);
  eq('sample CSV problems', fromCsv.problems, []);
  eq('sample covers seven types', [...new Set(fromJson.entries.map((entry) => entry.type))].sort(),
    ['armor', 'feature', 'gear', 'species', 'spell', 'subclass', 'weapon']);
  eq('sample CSV matches the JSON', strip(fromCsv.entries), strip(fromJson.entries));
  ok('sample keeps a description on every entry',
    fromJson.entries.every((entry) => entry.desc && entry.desc.length > 20));
  ok('sample spell names its classes',
    fromJson.entries.find((entry) => entry.type === 'spell').classes.includes('Wizard'));
  eq('sample species grants skills', fromJson.entries.find((entry) => entry.type === 'species').skills,
    ['perception', 'survival']);
  eq('sample species grants a tool and language',
    [fromJson.entries.find((entry) => entry.type === 'species').tools,
      fromJson.entries.find((entry) => entry.type === 'species').languages],
    [['Herbalism kit'], ['Aquan']]);
  eq('sample subclass grants a skill', fromJson.entries.find((entry) => entry.type === 'subclass').skills,
    ['insight']);
  eq('sample subclass grants a tool', fromJson.entries.find((entry) => entry.type === 'subclass').tools,
    ["Navigator's tools"]);
}

/* 16. Species and subclass skills reach the sheet, without stealing manual picks. */
{
  const speciesA = api.normalizeHomebrewEntry({
    type: 'species', name: 'Reefkin', skills: ['Perception', 'Survival'],
  }).entry;
  const speciesB = api.normalizeHomebrewEntry({
    type: 'species', name: 'Tidekin', skills: ['Survival', 'Stealth'],
  }).entry;
  const subclass = api.normalizeHomebrewEntry({
    type: 'subclass', name: 'Harbour Warden', class: 'Fighter', skills: ['Survival'],
  }).entry;
  const blank = () => {
    const profs = {};
    api.SKILLS.forEach((skill) => { profs[skill.key] = 0; });
    return {
      meta: {
        skillGrants: api.emptyGrantMap(),
        toolGrants: api.emptyGrantMap(),
        languageGrants: api.emptyGrantMap(),
      },
      skillProfs: profs,
      tools: [],
      languages: [],
    };
  };

  api.setState(blank());
  const first = api.applyIdentitySkills('species', speciesA);
  eq('species skills become proficient', [api.getState().skillProfs.perception, api.getState().skillProfs.survival], [1, 1]);
  eq('species records what it granted', api.getState().meta.skillGrants.species, ['perception', 'survival']);
  eq('first grant reports additions', first.added, ['perception', 'survival']);
  eq('first grant reports no removals', first.removed, []);

  const second = api.applyIdentitySkills('species', speciesB);
  eq('old species skill is removed', api.getState().skillProfs.perception, 0);
  eq('shared and new skills stay', [api.getState().skillProfs.survival, api.getState().skillProfs.stealth], [1, 1]);
  eq('only the new species skills are recorded', api.getState().meta.skillGrants.species, ['survival', 'stealth']);
  eq('change reports the drop', second.removed, ['perception']);

  // A proficiency the player already had is not claimed by the species.
  api.setState(blank());
  api.getState().skillProfs.perception = 1;
  api.applyIdentitySkills('species', speciesA);
  eq('preexisting proficiency is left alone', api.getState().skillProfs.perception, 1);
  eq('preexisting proficiency is not claimed', api.getState().meta.skillGrants.species, ['survival']);
  api.applyIdentitySkills('species', null);
  eq('leaving keeps the manual proficiency', api.getState().skillProfs.perception, 1);
  eq('leaving removes only the granted skill', api.getState().skillProfs.survival, 0);

  // Expertise is never downgraded.
  api.setState(blank());
  api.getState().skillProfs.survival = 2;
  api.applyIdentitySkills('species', speciesA);
  api.applyIdentitySkills('species', null);
  eq('expertise survives leaving a species', api.getState().skillProfs.survival, 2);

  // Species and subclass can overlap without one removing the other's skill.
  api.setState(blank());
  api.applyIdentitySkills('species', speciesA);
  api.applyIdentitySkills('subclass', subclass);
  eq('overlapping grant stays proficient', api.getState().skillProfs.survival, 1);
  eq('subclass grant recorded', api.getState().meta.skillGrants.subclass, ['survival']);
  api.applyIdentitySkills('species', null);
  eq('removing one source keeps the other', api.getState().skillProfs.survival, 1);
  api.applyIdentitySkills('subclass', null);
  eq('removing both clears the skill', api.getState().skillProfs.survival, 0);

  // A manual change releases the identity's ownership of that skill.
  api.setState(blank());
  api.applyIdentitySkills('species', speciesA);
  api.clearSkillGrant('survival');
  eq('manual change clears the grant marker', api.getState().meta.skillGrants.species, ['perception']);

  // Tools and languages follow the same ownership rules as skills.
  const acolyte = {
    skills: ['insight', 'religion'], tools: ["Calligrapher's Supplies"], languages: ['Celestial'],
  };
  api.setState(blank());
  api.applyIdentityGrants('background', acolyte);
  eq('background marks its two skills',
    [api.getState().skillProfs.insight, api.getState().skillProfs.religion], [1, 1]);
  eq('background adds its tool', api.getState().tools.map((item) => item.name), ["Calligrapher's Supplies"]);
  eq('background adds its language', api.getState().languages.map((item) => item.name), ['Celestial']);
  eq('background records the tool and language grants',
    [api.getState().meta.toolGrants.background, api.getState().meta.languageGrants.background],
    [["Calligrapher's Supplies"], ['Celestial']]);
  api.applyIdentityGrants('background', null);
  eq('leaving a background removes its tool and language',
    [api.getState().tools.length, api.getState().languages.length], [0, 0]);
  eq('leaving a background clears only granted skills', api.getState().skillProfs.insight, 0);

  api.setState(blank());
  api.applyIdentityGrants('background', acolyte);
  api.applyIdentityGrants('species', { tools: ["Calligrapher's Supplies"], languages: ['Celestial'] });
  api.applyIdentityGrants('background', null);
  eq('a tool two sources grant survives one leaving', api.getState().tools.length, 1);
  eq('a language two sources grant survives one leaving', api.getState().languages.length, 1);
  api.clearNameGrant('toolGrants', "Calligrapher's Supplies");
  eq('a manual edit releases the tool from every source', api.getState().meta.toolGrants.species, []);

  const toolDraft = {
    skills: { insight: 0, religion: 0 },
    skillGrants: api.emptyGrantMap(),
    toolGrants: api.emptyGrantMap(),
    languageGrants: api.emptyGrantMap(),
    tools: [],
    languages: [],
  };
  api.builderApplyIdentityGrants(toolDraft, 'background', acolyte);
  eq('builder applies background skills, tools and languages',
    [toolDraft.skills.insight, toolDraft.skills.religion, toolDraft.tools, toolDraft.languages],
    [1, 1, ["Calligrapher's Supplies"], ['Celestial']]);
  api.builderApplyIdentityGrants(toolDraft, 'background', null);
  eq('builder removes what the background added', [toolDraft.tools.length, toolDraft.languages.length], [0, 0]);

  // Builder drafts apply the same rules.
  const draft = {
    skills: { perception: 0, survival: 0, stealth: 0 },
    skillGrants: { species: [], subclass: [] },
  };
  api.builderApplyIdentitySkills(draft, 'species', speciesA);
  eq('builder marks species skills', [draft.skills.perception, draft.skills.survival], [1, 1]);
  eq('builder records the grant', draft.skillGrants.species, ['perception', 'survival']);
  api.builderApplyIdentitySkills(draft, 'species', speciesB);
  eq('builder swaps the species skills', [draft.skills.perception, draft.skills.survival, draft.skills.stealth], [0, 1, 1]);
  eq('builder keeps only the new grant', draft.skillGrants.species, ['survival', 'stealth']);
}

/* ---------------------------------------------------------------- */

if (failures.length) {
  console.error(`\n${failures.length} of ${checks} homebrew checks failed:\n`);
  failures.forEach((failure) => console.error(` ✗ ${failure}\n`));
  process.exit(1);
}
console.log(`Homebrew checks passed — ${checks} assertions.`);
