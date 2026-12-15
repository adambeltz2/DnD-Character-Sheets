#!/usr/bin/env node
/**
 * Exhaustive checks for the rules maths behind skills.
 *
 * The functions under test are read straight out of app.js, so this cannot drift
 * from the shipped code: it fails loudly if a function it needs has been renamed
 * or restructured, rather than silently testing nothing.
 *
 *   node tools/test-rules.js
 *
 * Exits non-zero on any failure.
 */

const fs = require('fs');
const path = require('path');

const appPath = path.join(__dirname, '..', 'app.js');
const source = fs.readFileSync(appPath, 'utf8');
// The species-choice data is a page script, so the tests load it the same way.
const originsSource = fs.readFileSync(path.join(__dirname, '..', 'srd-origins.js'), 'utf8')
  .replace('window.SRD_ORIGINS', 'globalThis.SRD_ORIGINS');
const itemsSource = fs.readFileSync(path.join(__dirname, '..', 'srd-items.js'), 'utf8')
  .replace('window.SRD_ITEMS', 'globalThis.SRD_ITEMS');

/** Spell names in one bundled edition, read from the payload the page loads. */
function bundledSpellNames(file, edition) {
  const raw = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const marker = `window.SRD["${edition}"] = `;
  const start = raw.indexOf(marker);
  if (start === -1) throw new Error(`could not find the ${edition} spells in ${file}`);
  const payload = raw.slice(start + marker.length).replace(/;\s*$/, '');
  return JSON.parse(payload).spells.map((spell) => spell.name);
}

/* ---------------------------------------------------------------- */
/* Reading the real implementations out of app.js                     */
/* ---------------------------------------------------------------- */

/** End index of a declaration, found by balancing brackets and skipping strings. */
function findEnd(start) {
  let depth = 0;
  let quote = null;
  for (let i = start; i < source.length; i += 1) {
    const char = source[i];
    if (quote) {
      if (char === '\\') i += 1;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'" || char === '`') {
      quote = char;
      continue;
    }
    if (char === '{' || char === '[' || char === '(') depth += 1;
    else if (char === '}' || char === ']' || char === ')') depth -= 1;
    else if (char === ';' && depth === 0) return i + 1;
  }
  throw new Error('unterminated declaration');
}

function declaration(marker) {
  const start = source.indexOf(marker);
  if (start === -1) throw new Error(`could not find "${marker}" in app.js`);
  return source.slice(start, findEnd(start));
}

/** Function declarations end at their closing brace, not at a semicolon. */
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
    if (char === '"' || char === "'" || char === '`') quote = char;
    else if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`unterminated "${marker}" in app.js`);
}

const constants = ['num', 'clamp', 'uid', 'isObject', 'ABILITIES', 'SKILLS', 'RULESETS', 'abilityMod', 'profBonus',
  'POINT_BUY_TOTAL', 'POINT_BUY_MIN', 'POINT_BUY_MAX', 'POINT_BUY_COSTS', 'STANDARD_ARRAY', 'fmt',
  'CLASS_BUILD', 'BUILDER_SCORES', 'SRD_SPECIES', 'SRD_RACES', 'SRD_ALIGNMENTS', 'FEATURE_NAME_ALIASES',
  'SRD_BACKGROUNDS', 'SLOT_TABLES', 'PACT_SLOT_COUNTS', 'CLASS_CASTER', 'DEATH_SAVE_TARGET', 'CONDITIONS',
  'ATTUNEMENT_LIMIT', 'ATTACKS_PER_ACTION_MAX', 'EFFECT_ROUNDS_DEFAULT', 'EFFECT_ROUNDS_MAX', 'EFFECTS_LIMIT',
  'COMPANIONS_LIMIT',
  'CLASS_RESOURCES', 'RESOURCE_USES_MAX', 'EXHAUSTION_2014', 'SPELL_CANTRIPS', 'SPELL_LIMITS',
  'SRD_SUBCLASSES', 'SPECIES_ASI_2014', 'WEAPON_MASTERY', 'SUBCLASS_LEVEL_2014', 'XP_THRESHOLDS',
  'STORAGE_KEY', 'HISTORY_KEY', 'HISTORY_LIMIT', 'CHECKPOINT_IDLE', 'CHECKPOINT_INTERVAL', 'ROLL_DICE_MAX', 'AC_PARTS',
  'JOURNAL_LIMIT', 'JOURNAL_SHOWN', 'JOURNAL_KINDS', 'JOURNAL_FILTER_KINDS', 'SHARE_LINK_MAX', 'SHARE_BYTES_MAX',
  'VALUED_COMPONENTS'];
const functions = [
  'skillBonus', 'normalize',
  'exhaustionPenalty', 'exhaustionDisadvantage', 'd20Modifier', 'rulesetKey', 'resolveRollMode', 'pickKept',
  'hitDieFaces', 'hitDieAverage', 'levelUpHp', 'abilityLabel', 'asiGains', 'asiOverCap', 'asiSummary', 'isAsiFeature',
  'originGains', 'builderScores', 'speciesChoices', 'speciesChoice', 'speciesChoiceAsi', 'speciesChoiceLabel',
  'masteryAllowance', 'masteredCount', 'subclassLevel', 'ordinal', 'subclassTiming', 'xpProgress', 'inspirationLabel', 'itemsData',
  'featureInSubclass', 'classFeaturesAt',
  'classFeaturesUpTo', 'featureNameKey', 'featureMatchKey', 'featureGroupKey', 'missingClassFeatures', 'hitDiceForLevel',
  'srdSubclasses', 'subclassRename',
  'srdSpecies', 'speciesSpeed', 'speciesStatsLine', 'applySpeciesSpeed',
  'featMetaLine', 'featNotes',
  'featureUsesShort', 'shortRest',
  'lifeState', 'clearDeathSaves', 'recordDeathSave', 'stabilizeCharacter', 'acPartsOf', 'acPartsTotal', 'sheetAudit',
  'casterTable', 'slotProposal', 'slotSummary', 'slotPlan', 'applySlotProposal', 'spellLimit', 'spellCount',
  'spellAllowanceChange', 'maxSpellLevel', 'spellLevelWarning', 'pactSlotLevel',
  'pointBuyCost', 'pointBuySpent', 'pointBuyValid', 'standardArrayValid', 'abilityScoreList',
  'standardArrayFor', 'buildDraftScores', 'buildValid', 'buildOverBudget', 'buildDraftFor',
  'attackBonusNumber', 'attackTotal', 'withFlatBonus', 'critFormula', 'builderMaxHp', 'armorClassValue',
  'weaponForAttack', 'attackProficient', 'attackDerivation', 'attackMatches', 'syncedAttacks', 'attackDrift',
  'attunedCount', 'attunementOver', 'attackCount',
  'd20Test', 'attackRolls', 'rollSumText', 'rollMathText', 'rollLogText', 'dcVerdict', 'damageHp', 'healHp',
  'durationRounds', 'castSlotFor', 'rollDiceFaces', 'parseDice', 'effectRounds', 'effectExpired', 'tickEffects',
  'companionHpMax', 'companionDamage', 'companionHeal',
  'spellComponents', 'componentRow', 'componentText', 'spendComponents',
  'weaponPropertyLine', 'spellStatLine', 'spellDamageFormula', 'spellIsAttack', 'cantripDamage', 'spellRollFormula',
  'upcastMatch', 'upcastStep', 'upcastInterval', 'upcastFormula', 'upcastIsTextOnly', 'castAsRitual', 'changeQty',
  'levelStep', 'rageDamage', 'classResourceList', 'resourceUsed', 'setResourceUsed', 'rechargedUses',
  'resourceRechargeLabel', 'conditionEffect', 'conditionCaveats', 'exhaustionText',
  'armorClassParts', 'armorClassFor', 'weaponModFor', 'weaponDamageFor', 'builderAttackFor', 'classBuild',
  'srdRaces', 'srdBackgrounds', 'srdBackground',
  'conditionKeys', 'concentrationSpell', 'concentrationSaveDC', 'clearConcentration',
  'conditionDisadvantage', 'conditionAdvantage', 'conditionAutoFail',
  'emptySlots', 'defaultState', 'blankState', 'mergeDefaults',
  'hasSavedSheet', 'readRestorePoints', 'adoptSavedCharacter',
  'sheetRaw', 'sheetWriteConflict', 'claimSheet', 'storeSheet', 'saveNow',
  'mergeRestorePoints', 'writeRestorePoints', 'persistRestorePoints',
  'pushRestorePoint', 'checkpointBeforeWrite', 'snapshotSheetRaw',
  'handoverOutcome', 'journalAdd', 'journalWhen', 'journalSession', 'journalRecap', 'journalRecapText',
  'journalDate', 'journalMarkdown', 'journalFilterActive', 'journalFilterLabel', 'journalVisibleEntries',
  'journalFilterSummary', 'restoreSnapshot', 'toBase64Url', 'fromBase64Url',
  'shareLinkBytes', 'clearUndo', 'undoLast',
];

const code = [
  'global.window = global;',
  originsSource,
  itemsSource,
  ...constants.map((name) => declaration(`const ${name} =`)),
  declaration('const clone ='),
  ...functions.map((name) => functionDeclaration(name)),
  // The tab's own bookkeeping: what it last saw, and its checkpoint clock.
  'let seenSheetRaw = null;',
  'let lastEditAt = 0;',
  'let lastCheckpointAt = 0;',
  'let saveFailed = false;',
  'let saveBlocked = false;',
  'let undoStack = [];',
  // A minimal stand-in for the browser's store, so adoption can be tested.
  'global.localStorage = {',
  '  data: {},',
  '  getItem(key) { return Object.prototype.hasOwnProperty.call(this.data, key) ? this.data[key] : null; },',
  '  setItem(key, value) { this.data[key] = String(value); },',
  '};',
  'let state = { abilities: {}, skillProfs: {}, meta: { level: 1 } };',
  'let hasCharacter = false;',
  'let restorePoints = [];',
  'const api = {',
  '  num, clamp, uid, isObject, ABILITIES, SKILLS, RULESETS, abilityMod, profBonus, skillBonus, normalize, fmt, CONDITIONS,',
  '  CLASS_BUILD, BUILDER_SCORES, SRD_RACES, SRD_ALIGNMENTS, FEATURE_NAME_ALIASES,',
  '  SRD_BACKGROUNDS, SLOT_TABLES, PACT_SLOT_COUNTS, CLASS_CASTER, DEATH_SAVE_TARGET,',
  '  POINT_BUY_TOTAL, POINT_BUY_MIN, POINT_BUY_MAX, POINT_BUY_COSTS, STANDARD_ARRAY,',
  '  exhaustionPenalty, exhaustionDisadvantage, d20Modifier, rulesetKey, resolveRollMode, pickKept,',
    'hitDieFaces, hitDieAverage, levelUpHp, abilityLabel, asiGains, asiOverCap, asiSummary, isAsiFeature,',
  '  originGains, builderScores, SPECIES_ASI_2014, speciesChoices, speciesChoice, speciesChoiceAsi, speciesChoiceLabel,',
  '  masteryAllowance, masteredCount, subclassLevel, ordinal, subclassTiming, WEAPON_MASTERY, SUBCLASS_LEVEL_2014,',
  '  XP_THRESHOLDS, xpProgress, inspirationLabel, itemsData,',
  '  featureInSubclass, classFeaturesAt,',
  '  classFeaturesUpTo, featureNameKey, featureMatchKey, featureGroupKey, missingClassFeatures, hitDiceForLevel,',
  '  srdSubclasses, SRD_SUBCLASSES, subclassRename, SRD_SPECIES, srdSpecies, speciesSpeed, speciesStatsLine, applySpeciesSpeed,',
  '  featMetaLine, featNotes,',
  '  featureUsesShort, shortRest,',
  '  lifeState, clearDeathSaves, recordDeathSave, stabilizeCharacter, AC_PARTS, acPartsOf, acPartsTotal, sheetAudit,',
  '  casterTable, slotProposal, slotSummary, slotPlan, applySlotProposal, spellLimit, spellCount, spellAllowanceChange,',
  '  maxSpellLevel, spellLevelWarning, pactSlotLevel,',
  '  SPELL_CANTRIPS, SPELL_LIMITS,',
  '  pointBuyCost, pointBuySpent, pointBuyValid, standardArrayValid, abilityScoreList,',
  '  standardArrayFor, buildDraftScores, buildValid, buildOverBudget, buildDraftFor,',
    'attackBonusNumber, attackTotal, withFlatBonus, critFormula, builderMaxHp, armorClassValue,',
  '  weaponForAttack, attackProficient, attackDerivation, attackMatches, syncedAttacks, attackDrift,',
  '  armorClassParts, armorClassFor, weaponModFor, weaponDamageFor, builderAttackFor, classBuild, srdRaces,',
  '  srdBackgrounds, srdBackground,',
  '  conditionKeys, concentrationSpell, concentrationSaveDC, clearConcentration, conditionDisadvantage,',
    'conditionAdvantage, conditionAutoFail, ATTUNEMENT_LIMIT, attunedCount, attunementOver,',
  '  ATTACKS_PER_ACTION_MAX, attackCount, EFFECT_ROUNDS_DEFAULT, EFFECT_ROUNDS_MAX, EFFECTS_LIMIT,',
  '  d20Test, attackRolls, rollSumText, rollMathText, rollLogText, dcVerdict, damageHp, healHp,',
  '  durationRounds, castSlotFor, rollDiceFaces, parseDice, ROLL_DICE_MAX, effectRounds, effectExpired, tickEffects,',
  '  COMPANIONS_LIMIT, companionHpMax, companionDamage, companionHeal,',
  '  VALUED_COMPONENTS, spellComponents, componentRow, componentText, spendComponents,',
  '  weaponPropertyLine, spellStatLine, spellDamageFormula, spellIsAttack, cantripDamage, spellRollFormula,',
  '  upcastMatch, upcastStep, upcastInterval, upcastFormula, upcastIsTextOnly, castAsRitual, changeQty,',
  '  levelStep, rageDamage, classResourceList, resourceUsed, setResourceUsed, rechargedUses,',
  '  resourceRechargeLabel, CLASS_RESOURCES, RESOURCE_USES_MAX, EXHAUSTION_2014,',
  '  conditionEffect, conditionCaveats, exhaustionText,',
  '  emptySlots, defaultState, blankState, mergeDefaults,',
  '  STORAGE_KEY, HISTORY_KEY, HISTORY_LIMIT, CHECKPOINT_IDLE, CHECKPOINT_INTERVAL,',
  '  hasSavedSheet, readRestorePoints, adoptSavedCharacter,',
  '  sheetRaw, sheetWriteConflict, claimSheet, storeSheet, saveNow,',
  '  mergeRestorePoints, writeRestorePoints, persistRestorePoints, pushRestorePoint, checkpointBeforeWrite, snapshotSheetRaw,',
  '  handoverOutcome, JOURNAL_LIMIT, JOURNAL_SHOWN, JOURNAL_KINDS, journalAdd, journalWhen,',
  '  journalSession, journalRecap, journalRecapText, journalDate, journalMarkdown, restoreSnapshot, toBase64Url, fromBase64Url,',
  '  JOURNAL_FILTER_KINDS, journalFilterActive, journalFilterLabel, journalVisibleEntries, journalFilterSummary,',
  '  SHARE_LINK_MAX, SHARE_BYTES_MAX, shareLinkBytes, clearUndo, undoLast,',
  '  getState: () => state,',
  '  getRestorePoints: () => restorePoints,',
  '  setRestorePoints: (list) => { restorePoints = list; },',
  '  getSeenSheetRaw: () => seenSheetRaw,',
  '  setSeenSheetRaw: (raw) => { seenSheetRaw = raw; },',
  '  setHasCharacter: (next) => { hasCharacter = next; },',
  '  setUndoStack: (list) => { undoStack = list; },',
  '  getUndoDepth: () => undoStack.length,',
  '  getHasCharacter: () => hasCharacter,',
  '  setState: (next) => { state = next; },',
  '};',
  'api;',
].join('\n');

const api = eval(code);

// Guard against an extraction that "succeeds" but grabs the wrong thing.
for (const name of [...constants, ...functions]) {
  if (typeof api[name] === 'undefined') throw new Error(`extraction returned no value for ${name}`);
}
if (!/profBonus/.test(api.skillBonus.toString())) throw new Error('skillBonus came out without its proficiency term');
if (!/clamp/.test(api.normalize.toString())) throw new Error('normalize came out without its clamps');

/* ---------------------------------------------------------------- */
/* An oracle written from the rules, independent of the app           */
/* ---------------------------------------------------------------- */

const oracleMod = (score) => Math.floor((score - 10) / 2);
const oracleProficiency = (level) => 2 + Math.floor((level - 1) / 4);
const oracleSkill = (score, level, rank) => oracleMod(score) + oracleProficiency(level) * rank;

/* ---------------------------------------------------------------- */
/* Harness                                                            */
/* ---------------------------------------------------------------- */

let checks = 0;
const failures = [];

function eq(label, actual, expected) {
  checks += 1;
  if (!Object.is(actual, expected)) {
    failures.push(`${label}\n    got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
  }
}

function ok(label, condition, detail = '') {
  checks += 1;
  if (!condition) failures.push(`${label}${detail ? `\n    ${detail}` : ''}`);
}

/**
 * Reads a dice part back out of a log line: its keep/drop modifier, the faces
 * thrown and which of them the total kept. A bracketed face was left out.
 */
function diceBreakdown(text) {
  const match = String(text).match(/^(−?)(\d+)d(\d+)(k[hl]\d+|d[hl]\d+)? \[(.+)\]$/);
  if (!match) return null;
  const dice = match[5].split(', ').map((face) => {
    const dropped = face.startsWith('(');
    return { value: Number(dropped ? face.slice(1, -1) : face), kept: !dropped };
  });
  return {
    negative: match[1] === '−',
    count: Number(match[2]),
    faces: Number(match[3]),
    modifier: match[4] || '',
    dice,
    keptTotal: dice.filter((die) => die.kept).reduce((sum, die) => sum + die.value, 0),
  };
}

/* ---------------------------------------------------------------- */
/* 1. Every skill x level x score x rank                              */
/* ---------------------------------------------------------------- */

for (const skill of api.SKILLS) {
  for (let level = 1; level <= 20; level += 1) {
    for (let score = 1; score <= 30; score += 1) {
      for (let rank = 0; rank <= 2; rank += 1) {
        api.setState({
          abilities: { [skill.ability]: score },
          skillProfs: { [skill.key]: rank },
          meta: { level },
        });
        eq(
          `${skill.label} at level ${level}, ${skill.ability.toUpperCase()} ${score}, rank ${rank}`,
          api.skillBonus(skill),
          oracleSkill(score, level, rank),
        );
      }
    }
  }
}

/* ---------------------------------------------------------------- */
/* 2. Skill -> ability mapping                                        */
/* ---------------------------------------------------------------- */

const SRD_SKILLS = {
  acrobatics: 'dex',
  'animal-handling': 'wis',
  arcana: 'int',
  athletics: 'str',
  deception: 'cha',
  history: 'int',
  insight: 'wis',
  intimidation: 'cha',
  investigation: 'int',
  medicine: 'wis',
  nature: 'int',
  perception: 'wis',
  performance: 'cha',
  persuasion: 'cha',
  religion: 'int',
  'sleight-of-hand': 'dex',
  stealth: 'dex',
  survival: 'wis',
};

eq('skill count', api.SKILLS.length, 18);
for (const [key, ability] of Object.entries(SRD_SKILLS)) {
  const skill = api.SKILLS.find((entry) => entry.key === key);
  ok(`skill "${key}" exists`, Boolean(skill));
  if (skill) eq(`${key} uses ${ability}`, skill.ability, ability);
}

/* ---------------------------------------------------------------- */
/* 3. Proficiency bonus by level                                      */
/* ---------------------------------------------------------------- */

const bands = { 2: [1, 4], 3: [5, 8], 4: [9, 12], 5: [13, 16], 6: [17, 20] };
for (const [bonus, [first, last]] of Object.entries(bands)) {
  for (let level = Number(first); level <= Number(last); level += 1) {
    eq(`proficiency bonus at level ${level}`, api.profBonus(level), Number(bonus));
  }
}
eq('proficiency bonus at level 0 is clamped', api.profBonus(0), 2);
eq('proficiency bonus at level 99 is clamped', api.profBonus(99), 6);

/* ---------------------------------------------------------------- */
/* 4. Passive Perception                                             */
/* ---------------------------------------------------------------- */

{
  const perception = api.SKILLS.find((skill) => skill.key === 'perception');
  api.setState({ abilities: { wis: 14 }, skillProfs: { perception: 1 }, meta: { level: 5 } });
  eq('passive Perception at WIS 14, proficient, level 5', 10 + api.skillBonus(perception), 15);
  api.setState({ abilities: { wis: 8 }, skillProfs: { perception: 2 }, meta: { level: 9 } });
  eq('passive Perception at WIS 8, expertise, level 9', 10 + api.skillBonus(perception), 17);
}

/* ---------------------------------------------------------------- */
/* 5. Exhaustion and advantage / disadvantage                         */
/* ---------------------------------------------------------------- */

{
  // 2024: −2 per level on every d20 test.
  for (let level = 0; level <= 6; level += 1) {
    eq(`2024 exhaustion ${level}`, api.exhaustionPenalty(level, '2024'), level === 0 ? 0 : -2 * level);
  }
  eq('exhaustion 3 is −6 in 2024', api.exhaustionPenalty(3, '2024'), -6);
  eq('2024 exhaustion clamps above 6', api.exhaustionPenalty(9, '2024'), -12);
  eq('2024 exhaustion clamps below 0', api.exhaustionPenalty(-2, '2024'), 0);
  eq('2014 exhaustion is not a numeric penalty', api.exhaustionPenalty(3, '2014'), 0);

  // 2014: disadvantage on ability checks from level 1, on saves from level 3.
  eq('2014 level 1 skills have disadvantage', api.exhaustionDisadvantage(1, '2014', 'check'), true);
  eq('2014 level 1 saves are unaffected', api.exhaustionDisadvantage(1, '2014', 'save'), false);
  eq('2014 level 2 saves are unaffected', api.exhaustionDisadvantage(2, '2014', 'save'), false);
  eq('2014 level 3 saves have disadvantage', api.exhaustionDisadvantage(3, '2014', 'save'), true);
  eq('2014 level 0 has no disadvantage', api.exhaustionDisadvantage(0, '2014', 'check'), false);
  eq('2024 never uses exhaustion disadvantage', api.exhaustionDisadvantage(4, '2024', 'check'), false);

  // A d20 test is a check, a save or an attack roll. 2014 reaches attacks at level 3.
  eq('2014 exhaustion 1 leaves attacks alone', api.exhaustionDisadvantage(1, '2014', 'attack'), false);
  eq('2014 exhaustion 2 leaves attacks alone', api.exhaustionDisadvantage(2, '2014', 'attack'), false);
  eq('2014 exhaustion 3 gives attacks disadvantage', api.exhaustionDisadvantage(3, '2014', 'attack'), true);
  eq('2024 never uses attack disadvantage', api.exhaustionDisadvantage(5, '2024', 'attack'), false);

  // Initiative is a Dexterity check, so 2014 exhaustion 1 already costs it.
  eq('2014 exhaustion 1 gives initiative disadvantage', api.exhaustionDisadvantage(1, '2014', 'check'), true);

  api.setState({ combat: { exhaustion: 3 }, meta: { ruleset: '2024', level: 5 } });
  eq('2024 exhaustion 3 takes 6 off an attack bonus of +5', api.d20Modifier(5), -1);
  eq('2024 exhaustion 3 takes 6 off initiative of +2', api.d20Modifier(2), -4);
  eq('2024 exhaustion does not stack twice on a negative bonus', api.d20Modifier(-1), -7);
  api.setState({ combat: { exhaustion: 3 }, meta: { ruleset: '2014', level: 5 } });
  eq('2014 exhaustion leaves the attack bonus alone', api.d20Modifier(5), 5);
  api.setState({ combat: { exhaustion: 0 }, meta: { level: 1 } });

  // Advantage and disadvantage cancel.
  eq('advantage and disadvantage cancel', api.resolveRollMode(true, true), 'normal');
  eq('advantage alone stands', api.resolveRollMode(true, false), 'advantage');
  eq('disadvantage alone stands', api.resolveRollMode(false, true), 'disadvantage');
  eq('neither is normal', api.resolveRollMode(false, false), 'normal');

  // The right die is kept.
  eq('advantage keeps the higher', api.pickKept([7, 18], 'advantage'), 1);
  eq('advantage keeps the first when higher', api.pickKept([18, 7], 'advantage'), 0);
  eq('disadvantage keeps the lower', api.pickKept([7, 18], 'disadvantage'), 0);
  eq('disadvantage keeps the second when lower', api.pickKept([18, 7], 'disadvantage'), 1);
  eq('a tie keeps the first die', api.pickKept([11, 11], 'advantage'), 0);
  eq('a single die is always kept', api.pickKept([11], 'normal'), 0);

  // The sum as the pinned card shows it.
  eq('exhaustion 3 turns d20 14 with +9 into 17', 14 + 9 + api.exhaustionPenalty(3, '2024'), 17);
  eq('the same at exhaustion 0 is 23', 14 + 9 + api.exhaustionPenalty(0, '2024'), 23);
  eq('advantage 18 with +9 at exhaustion 3 is 21', 18 + 9 + api.exhaustionPenalty(3, '2024'), 21);

  // The sum the pinned card writes out: the die, each modifier, the total.
  eq('a pinned roll writes its sum out',
    api.rollMathText({ dice: [11], kept: 0, total: 14 }, 3, 0), 'd20 11 + 3 = 14');
  eq('a negative modifier is subtracted',
    api.rollMathText({ dice: [7], kept: 0, total: 6 }, -1, 0), 'd20 7 - 1 = 6');
  eq('a roll with no modifier is still a sum',
    api.rollMathText({ dice: [11], kept: 0, total: 11 }, 0, 0), 'd20 11 = 11');
  eq('the exhaustion deduction is named in the sum',
    api.rollMathText({ dice: [11], kept: 0, total: 8 }, 3, -6), 'd20 11 + 3 - 6 exhaustion = 8');
  eq('the sum uses the kept die',
    api.rollMathText({ dice: [18, 7], kept: 1, total: 10 }, 3, 0), 'd20 7 + 3 = 10');
  eq('the sum leaves the discarded die out',
    api.rollMathText({ dice: [3, 19], kept: 0, total: 5 }, 2, 0), 'd20 3 + 2 = 5');
  eq('a natural 20 with no modifier still reads as one',
    api.rollMathText({ dice: [20], kept: 0, total: 20 }, 0, 0), 'd20 20 = 20');

  // Every die and modifier: the sum has to end on the total it added up to.
  for (let die = 1; die <= 20; die += 1) {
    for (const base of [-5, -2, 0, 1, 3, 9]) {
      for (const penalty of [0, -2, -6]) {
        const total = die + base + penalty;
        const term = (value) => ` ${value < 0 ? '-' : '+'} ${Math.abs(value)}`;
        const text = api.rollMathText({ dice: [die], kept: 0, total }, base, penalty);
        const expected = `d20 ${die}${base ? term(base) : ''}${penalty ? `${term(penalty)} exhaustion` : ''} = ${total}`;
        ok(`the sum for d20 ${die} ${base} ${penalty} ends on ${total}`, text === expected, text);
      }
    }
  }

  // A skill, save or attack roll logs one line in that same shape, ending on the
  // total it added up to; a die advantage threw away stays in brackets.
  eq('a skill log line ends on its total',
    api.rollLogText({ dice: [14], kept: 0, total: 17 }, 3, 0), 'd20 14 + 3 = 17');
  eq('an advantage log line keeps the die it threw away',
    api.rollLogText({ dice: [7, 14], kept: 1, total: 17 }, 3, 0), 'd20 (7)/14 + 3 = 17');
  eq('a save log line writes exhaustion out',
    api.rollLogText({ dice: [9], kept: 0, total: 1 }, 0, -8), 'd20 9 - 8 exhaustion = 1');
  eq('a roll with no modifier still ends on its total',
    api.rollLogText({ dice: [11], kept: 0, total: 11 }, 0, 0), 'd20 11 = 11');

  // A DC reads a d20 total as success or failure; no DC means no verdict.
  eq('a total at the DC succeeds', api.dcVerdict(15, 15), 'success');
  eq('a total above the DC succeeds', api.dcVerdict(17, 15), 'success');
  eq('a total below the DC fails', api.dcVerdict(14, 15), 'failure');
  eq('a natural 20 still needs to clear the DC', api.dcVerdict(20, 25), 'failure');
  eq('no DC means no verdict', api.dcVerdict(14, 0), '');

  // A rolled number can be taken off the character: temporary hit points absorb
  // it first, current HP stops at 0, and healing stops at maximum HP.
  const hit = api.damageHp({ curHp: 30, maxHp: 44, tempHp: 5 }, 14);
  eq('temporary HP absorbs damage first', hit.absorbed, 5);
  eq('the rest comes off current HP', hit.taken, 9);
  eq('current HP after the hit', hit.curHp, 21);
  eq('temporary HP is spent', hit.tempHp, 0);
  const throughTemp = api.damageHp({ curHp: 30, maxHp: 44, tempHp: 20 }, 14);
  eq('temporary HP can absorb a whole hit', throughTemp.taken, 0);
  eq('and current HP is untouched', throughTemp.curHp, 30);
  const mortal = api.damageHp({ curHp: 4, maxHp: 44, tempHp: 0 }, 14);
  eq('damage stops at 0 HP', mortal.curHp, 0);
  eq('only the HP that was there is taken', mortal.taken, 4);
  eq('a rolled zero changes nothing', api.damageHp({ curHp: 30, maxHp: 44, tempHp: 0 }, 0).curHp, 30);

  const mend = api.healHp({ curHp: 40, maxHp: 44 }, 8);
  eq('healing stops at maximum HP', mend.curHp, 44);
  eq('the rest is wasted', mend.healed, 4);
  eq('healing from 0 brings the character back', api.healHp({ curHp: 0, maxHp: 44 }, 8).curHp, 8);
  eq('healing never touches temporary HP', api.healHp({ curHp: 10, maxHp: 44, tempHp: 6 }, 5).healed, 5);
  eq('a character at full HP is not healed', api.healHp({ curHp: 44, maxHp: 44 }, 8).healed, 0);

  // A printed duration is what the round timer starts with.
  eq('a minute is ten rounds', api.durationRounds('up to 1 minute'), 10);
  eq('ten minutes is a hundred rounds', api.durationRounds('10 minutes'), 100);
  eq('an hour is six hundred rounds', api.durationRounds('1 hour'), 600);
  eq('a round is one round', api.durationRounds('1 round'), 1);
  eq('instantaneous has no timer', api.durationRounds('Instantaneous'), 0);
  eq('until dispelled has no timer', api.durationRounds('Until dispelled'), 0);
  eq('a special duration has no timer', api.durationRounds('Special'), 0);
  eq('no printed duration means no timer', api.durationRounds(''), 0);

  // Casting spends the lowest slot that can pay for the spell.
  const caster = { spellcasting: { slots: [{ total: 2, used: 2 }, { total: 1, used: 0 }], pact: { total: 0, used: 0 } } };
  eq('a spell takes the lowest free slot at or above its level', api.castSlotFor(caster, 1).level, 2);
  eq('and reports an ordinary slot', api.castSlotFor(caster, 1).kind, 'slot');
  eq('a free slot at its own level is used first',
    api.castSlotFor({ spellcasting: { slots: [{ total: 2, used: 0 }, { total: 1, used: 0 }] } }, 1).level, 1);
  eq('no slot high enough means no cast', api.castSlotFor(caster, 3), null);
  eq('a cantrip spends nothing', api.castSlotFor(caster, 0), null);
  const warlock = { spellcasting: { slots: [], pact: { total: 2, used: 0 } } };
  eq('a warlock pays with a Pact slot', api.castSlotFor(warlock, 2, 3).kind, 'pact');
  eq('a Pact slot too low for the spell is no slot', api.castSlotFor(warlock, 4, 3), null);
  eq('a spent Pact slot is no slot', api.castSlotFor({ spellcasting: { slots: [], pact: { total: 1, used: 1 } } }, 1, 3), null);

  // The Dice log writes a flat bonus as its own term, and the line ends on the
  // total it adds up to.
  const logRoll = api.parseDice('2d6+3');
  const logDice = logRoll.parts[0].match(/^2d6 \[(\d+), (\d+)\]$/);
  ok('a rolled log line names the dice it rolled', Boolean(logDice), logRoll.parts.join(' '));
  eq('a flat bonus is spaced away from the dice', logRoll.parts[1], '+ 3');
  if (logDice) {
    eq('the log line adds up to its total', Number(logDice[1]) + Number(logDice[2]) + 3, logRoll.total);
  }
  eq('a negative flat modifier is spaced too', api.parseDice('d20-1').parts[1], '− 1');

  // Keep-highest and drop-lowest: 4d6-drop-lowest for ability scores and 2d20
  // keep-highest for advantage, typed by hand.
  const kh = api.parseDice('4d6kh3');
  const khRead = diceBreakdown(kh.parts[0]);
  ok('4d6kh3 parses', Boolean(khRead), kh.parts[0]);
  eq('4d6kh3 throws four dice', khRead.dice.length, 4);
  eq('4d6kh3 keeps three of them', khRead.dice.filter((die) => die.kept).length, 3);
  eq('4d6kh3 totals only the kept dice', kh.total, khRead.keptTotal);
  eq('the roll echoes the modifier it was given', khRead.modifier, 'kh3');

  const adv = api.parseDice('2d20kh1');
  const advRead = diceBreakdown(adv.parts[0]);
  eq('2d20kh1 throws two dice', advRead.dice.length, 2);
  eq('2d20kh1 keeps the higher one', adv.total, Math.max(...advRead.dice.map((die) => die.value)));
  eq('2d20kh1 brackets the other', advRead.dice.filter((die) => !die.kept).length, 1);

  const kl = api.parseDice('4d6kl3');
  const klRead = diceBreakdown(kl.parts[0]);
  const klValues = klRead.dice.map((die) => die.value).sort((a, b) => a - b);
  eq('4d6kl3 keeps the three lowest', kl.total, klValues[0] + klValues[1] + klValues[2]);

  const dl = api.parseDice('4d6dl1');
  const dlRead = diceBreakdown(dl.parts[0]);
  eq('4d6dl1 drops one die', dlRead.dice.filter((die) => !die.kept).length, 1);
  eq('4d6dl1 drops the lowest',
    dl.total, dlRead.dice.reduce((sum, die) => sum + die.value, 0) - Math.min(...dlRead.dice.map((die) => die.value)));
  eq('4d6dl1 totals the three that stand', dl.total, dlRead.keptTotal);

  const dh = api.parseDice('4d6dh2');
  const dhRead = diceBreakdown(dh.parts[0]);
  const dhValues = dhRead.dice.map((die) => die.value).sort((a, b) => a - b);
  eq('4d6dh2 drops the two highest', dh.total, dhValues[0] + dhValues[1]);

  // A keep count larger than the dice thrown keeps all of them rather than
  // refusing the roll; a drop count that large leaves nothing.
  const greedy = api.parseDice('4d6kh9');
  const greedyRead = diceBreakdown(greedy.parts[0]);
  eq('keeping more dice than were thrown keeps them all',
    greedyRead.dice.filter((die) => !die.kept).length, 0);
  eq('and still totals every die it threw',
    greedy.total, greedyRead.dice.reduce((sum, die) => sum + die.value, 0));
  const barren = api.parseDice('4d6dl9');
  eq('dropping more dice than were thrown keeps none', barren.total, 0);
  eq('and brackets every one', diceBreakdown(barren.parts[0]).dice.filter((die) => die.kept).length, 0);

  eq('a flat bonus still rides after a kept roll', api.parseDice('4d6kh3+3').parts[1], '+ 3');
  const subtracted = api.parseDice('-2d6kh1');
  ok('a kept roll can be subtracted', subtracted.total < 0, String(subtracted.total));
  eq('and writes its sign on the term', subtracted.parts[0].startsWith('−2d6kh1 ['), true);
  eq('spacing and case are ignored inside a modifier',
    diceBreakdown(api.parseDice(' 4D6 KH3 ').parts[0]).modifier, 'kh3');

  // Everything the grammar took before the modifier still parses the same way.
  const both = api.parseDice('1d4+1d6-2');
  const firstRead = diceBreakdown(both.parts[0]);
  const secondRead = diceBreakdown(both.parts[1]);
  eq('two dice terms still make three parts', both.parts.length, 3);
  eq('each dice term still holds its one die',
    `${firstRead.dice.length},${secondRead.dice.length}`, '1,1');
  eq('the old total is still every die minus the penalty',
    both.total, firstRead.keptTotal + secondRead.keptTotal - 2);
  eq('a bare number is still a total', api.parseDice('3').total, 3);
  eq('a bare number still writes as a modifier', api.parseDice('3').parts[0], '+ 3');
  eq('a lone die still writes as one die', /^1d20 \[\d+\]$/.test(api.parseDice('d20').parts[0]), true);
  eq('a leading plus is still allowed', api.parseDice('+2d8').parts[0].startsWith('2d8 ['), true);
  eq('a keep of one on a lone die still works', api.parseDice('d20kh1').total >= 1, true);
  eq('a keep without its side is refused', api.parseDice('4d6k3'), null);
  eq('a keep with no dice is refused', api.parseDice('kh3'), null);
  eq('junk after a modifier is refused', api.parseDice('4d6kh3x'), null);
  eq('a one-sided die is still refused', api.parseDice('1d1'), null);

  // The pinned card caps its dice: a four-attack row with advantage throws
  // eight, and drawing them all would build a wall in the corner.
  const fourAttacks = [
    { dice: [7, 15], kept: 1 },
    { dice: [3, 9], kept: 0 },
    { dice: [20, 2], kept: 0 },
    { dice: [11, 12], kept: 1 },
  ];
  const drawn = api.rollDiceFaces(fourAttacks);
  eq('four attacks with advantage are eight dice', drawn.faces.length + drawn.hidden, 8);
  eq('only four are drawn', drawn.faces.length, api.ROLL_DICE_MAX);
  eq('the rest are counted', drawn.hidden, 4);
  eq('the drawn dice are the first thrown', drawn.faces.map((face) => face.value).join(), '7,15,3,9');
  eq('a thrown-away die is still marked', drawn.faces.map((face) => face.dropped).join(), 'true,false,false,true');
  eq('a single roll has nothing left over', api.rollDiceFaces([{ dice: [11], kept: 0 }]).hidden, 0);
  eq('an advantage roll draws both dice', api.rollDiceFaces([{ dice: [4, 18], kept: 1 }]).faces.length, 2);
}

/* ---------------------------------------------------------------- */
/* 6. the sheet audit: one list of what the sheet thinks is wrong     */
/* ---------------------------------------------------------------- */

/** A sheet that should audit clean: level 5 Fighter, full HP, no kit. */
function auditFixture(mutate) {
  const sheet = {
    meta: {
      name: 'Audit', className: 'Fighter', level: 5, race: 'Human', background: '',
      alignment: '', xp: 0, player: '', campaign: '', ruleset: '2024',
    },
    abilities: { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 8 },
    skillProfs: {},
    combat: {
      ac: 16, curHp: 44, maxHp: 44, tempHp: 0, hitDiceTotal: 5, hitDiceUsed: 0,
      exhaustion: 0, speed: 30, initiativeBonus: 0, deathSaves: { successes: 0, failures: 0 },
    },
    attacks: [],
    inventory: [],
    features: [],
    tools: [],
    languages: [],
    spellcasting: {
      ability: 'int',
      slots: Array.from({ length: 9 }, () => ({ total: 0, used: 0 })),
      pact: { total: 0, used: 0 },
      spells: [],
    },
    effects: [],
    notes: '',
  };
  if (mutate) mutate(sheet);
  return sheet;
}

const auditKeys = (sheet, options = {}) => api.sheetAudit(sheet, options).map((item) => item.key);
const auditItem = (sheet, key, options = {}) => api.sheetAudit(sheet, options).find((item) => item.key === key);

const cleanAudit = auditFixture();
eq('a clean sheet audits clean', auditKeys(cleanAudit).length, 0);
const cleanBefore = JSON.stringify(cleanAudit);
api.sheetAudit(cleanAudit, { ruleset: '2024' });
eq('the audit never writes to the sheet', JSON.stringify(cleanAudit), cleanBefore);

eq('HP above the maximum is flagged',
  Boolean(auditItem(auditFixture((s) => { s.combat.curHp = 50; }), 'hp-over-max')), true);
eq('and the finding names the card',
  auditItem(auditFixture((s) => { s.combat.curHp = 50; }), 'hp-over-max').card, 'Combat');

const dying = auditFixture((s) => { s.combat.curHp = 0; s.combat.deathSaves = { successes: 0, failures: 1 }; });
eq('a dying character is critical', auditItem(dying, 'hp-dying').severity, 'critical');
eq('and it is the first thing listed', api.sheetAudit(dying)[0].key, 'hp-dying');
eq('the failure count is named', auditItem(dying, 'hp-dying').detail, '1 death save failure recorded.');
eq('a dead character says so',
  auditItem(auditFixture((s) => { s.combat.curHp = 0; s.combat.deathSaves = { successes: 0, failures: 3 }; }), 'hp-dead').label,
  'Dead at 0 HP');
eq('death saves left at full HP are flagged',
  Boolean(auditItem(auditFixture((s) => { s.combat.curHp = 20; s.combat.deathSaves = { successes: 1, failures: 0 }; }), 'hp-stale-death-saves')), true);

eq('Hit Dice that do not match the level are flagged',
  Boolean(auditItem(auditFixture((s) => { s.combat.hitDiceTotal = 3; }), 'hit-dice')), true);
eq('AC parts that do not add up are flagged',
  auditItem(auditFixture((s) => { s.combat.acParts = { armor: 14, shield: 2, dex: 1, other: 0 }; }), 'ac-parts').detail,
  'The parts add to 17; the AC box says 16.');
eq('plain AC with no breakdown is not flagged',
  auditKeys(auditFixture()).includes('ac-parts'), false);

eq('carrying more than the capacity is flagged',
  Boolean(auditItem(auditFixture((s) => { s.inventory = [{ name: 'Anvil', qty: 3, weight: 100 }]; }), 'carry')), true);
eq('four attuned items are flagged',
  auditItem(auditFixture((s) => {
    s.inventory = [1, 2, 3, 4].map((n) => ({ id: `i${n}`, name: `Ring ${n}`, qty: 1, weight: 0, attuned: true }));
  }), 'attunement').detail, '4 attuned; 3 is the limit.');

eq('an attack row that drifted from the scores is flagged',
  Boolean(auditItem(auditFixture((s) => {
    s.attacks = [{ id: 'a1', name: 'Longsword', bonus: '+1', damage: '1d8+1' }];
  }), 'attack-a1', { weapons: [{ name: 'Longsword', dmg: '1d8', range: 'Melee' }] })), true);
eq('and the numbers it should carry are shown',
  auditItem(auditFixture((s) => {
    s.attacks = [{ id: 'a1', name: 'Longsword', bonus: '+1', damage: '1d8+1' }];
  }), 'attack-a1', { weapons: [{ name: 'Longsword', dmg: '1d8', range: 'Melee' }] }).detail,
  '+1 / 1d8+1 → +6 / 1d8+3.');
eq('an attack row without its weapon is not flagged',
  auditKeys(auditFixture((s) => {
    s.attacks = [{ id: 'a1', name: 'Spell attack', bonus: '+5', damage: '2d6' }];
  }), { weapons: [] }).length, 0);

const wizard = (mutate) => auditFixture((s) => {
  s.meta.className = 'Wizard';
  s.meta.level = 1;
  s.combat.hitDiceTotal = 1;
  s.spellcasting.slots[0] = { total: 2, used: 0 };
  mutate(s);
});
eq('a spell list over the allowance is flagged',
  auditItem(wizard((s) => {
    s.spellcasting.spells = [1, 2, 3, 4, 5].map((n) => ({ id: `s${n}`, name: `Spell ${n}`, level: 1, prepared: true }));
  }), 'spells-over', { ruleset: '2024' }).detail, '5 prepared of 4.');
eq('cantrips over their allowance are flagged',
  auditItem(wizard((s) => {
    s.spellcasting.spells = [1, 2, 3, 4].map((n) => ({ id: `c${n}`, name: `Cantrip ${n}`, level: 0 }));
  }), 'cantrips-over', { ruleset: '2024' }).detail, '4 of 3.');
eq('a spell above the class slots is flagged',
  auditItem(wizard((s) => {
    s.spellcasting.spells = [{ id: 's5', name: 'Fireball', level: 3, prepared: true }];
  }), 'spell-s5', { ruleset: '2024' }).label, 'Fireball is above your slots');
eq('a spell level the class cannot cast yet is explained',
  auditItem(wizard((s) => {
    s.spellcasting.spells = [{ id: 's5', name: 'Fireball', level: 3, prepared: true }];
  }), 'spell-s5', { ruleset: '2024' }).detail, 'A level 1 Wizard has no spell slots above level 1.');
eq('a slot total above the class table is noted',
  auditItem(wizard((s) => { s.spellcasting.slots[0] = { total: 4, used: 0 }; }), 'slots-1', { ruleset: '2024' }).severity, 'note');
eq('a 2014 class with no allowance yet shows no spell warning',
  auditKeys(auditFixture((s) => {
    s.meta.className = 'Paladin';
    s.meta.level = 1;
    s.combat.hitDiceTotal = 1;
    s.spellcasting.spells = [{ id: 'p1', name: 'Bless', level: 1, prepared: true }];
  }), { ruleset: '2014' }).filter((key) => key.startsWith('spells-')).length, 0);

eq('a missing class feature is named',
  auditItem(auditFixture(), 'features-missing', { missingFeatures: ['Extra Attack'] }).label,
  '1 class feature not on the sheet');
eq('a missing feature points at the features card',
  auditItem(auditFixture(), 'features-missing', { missingFeatures: ['Extra Attack'] }).card, 'Features and traits');
eq('several missing features become one finding',
  auditItem(auditFixture(), 'features-missing', { missingFeatures: ['Rage', 'Reckless Attack', 'Danger Sense', 'Fast Movement', 'Feral Instinct'] }).detail,
  'Rage, Reckless Attack, Danger Sense, Fast Movement and 1 more.');
eq('a class with no table is not held to slot totals',
  auditKeys(auditFixture((s) => { s.spellcasting.slots[0] = { total: 3, used: 0 }; })).length, 0);
eq('notes sort after warnings and criticals',
  api.sheetAudit(auditFixture((s) => {
    s.combat.curHp = 0;
    s.combat.deathSaves = { successes: 0, failures: 1 };
    s.inventory = [{ name: 'Anvil', qty: 3, weight: 100 }];
  }), { missingFeatures: ['Extra Attack'] }).map((item) => item.severity).join(),
  'critical,warning,note');

/* ---------------------------------------------------------------- */
/* 7. normalize() keeps out-of-range values inside the rules          */
/* ---------------------------------------------------------------- */

function fixture() {
  const ranks = {};
  for (const skill of api.SKILLS) ranks[skill.key] = 0;
  return {
    meta: {
      name: 'Test', className: 'Fighter', level: 5, race: 'Human', background: '',
      alignment: '', xp: 0, player: '', campaign: '', ruleset: '2014',
    },
    abilities: { str: 10, dex: 14, con: 10, int: 10, wis: 10, cha: 10 },
    skillProfs: ranks,
    combat: { ac: 10, hp: 10, hpMax: 10, tempHp: 0, initiativeBonus: 0, speed: 30, exhaustion: 0 },
    attacks: [],
    inventory: [],
    features: [],
    spellcasting: { ability: 'int', slots: [], spells: [] },
    notes: '',
  };
}

/** Run a mutation through normalize and hand back the sheet. */
function normalized(mutate) {
  const sheet = fixture();
  mutate(sheet);
  return api.normalize(sheet);
}

// Levels
eq('level 0 clamps up', normalized((s) => { s.meta.level = 0; }).meta.level, 1);
eq('level 21 clamps down', normalized((s) => { s.meta.level = 21; }).meta.level, 20);
eq('level "7" parses', normalized((s) => { s.meta.level = '7'; }).meta.level, 7);
eq('level 7.6 rounds', normalized((s) => { s.meta.level = 7.6; }).meta.level, 8);
eq('level "" falls back to 1', normalized((s) => { s.meta.level = ''; }).meta.level, 1);
eq('level "wizard" falls back to 1', normalized((s) => { s.meta.level = 'wizard'; }).meta.level, 1);
eq('level null falls back to 1', normalized((s) => { s.meta.level = null; }).meta.level, 1);

// Ability scores
eq('score 0 clamps up', normalized((s) => { s.abilities.dex = 0; }).abilities.dex, 1);
eq('score -3 clamps up', normalized((s) => { s.abilities.dex = -3; }).abilities.dex, 1);
eq('score 40 clamps down', normalized((s) => { s.abilities.dex = 40; }).abilities.dex, 30);
eq('score 15.5 rounds', normalized((s) => { s.abilities.dex = 15.5; }).abilities.dex, 16);
eq('score "" falls back to 10', normalized((s) => { s.abilities.dex = ''; }).abilities.dex, 10);
eq('score "18" parses', normalized((s) => { s.abilities.dex = '18'; }).abilities.dex, 18);
eq('score null falls back to 10', normalized((s) => { s.abilities.dex = null; }).abilities.dex, 10);

// Skill ranks
eq('rank 3 clamps to 2', normalized((s) => { s.skillProfs.stealth = 3; }).skillProfs.stealth, 2);
eq('rank 99 clamps to 2', normalized((s) => { s.skillProfs.stealth = 99; }).skillProfs.stealth, 2);
eq('rank -1 clamps to 0', normalized((s) => { s.skillProfs.stealth = -1; }).skillProfs.stealth, 0);
eq('rank 2.9 truncates to 2', normalized((s) => { s.skillProfs.stealth = 2.9; }).skillProfs.stealth, 2);
eq('rank 1.9 truncates to 1 (no accidental expertise)', normalized((s) => { s.skillProfs.stealth = 1.9; }).skillProfs.stealth, 1);
eq('rank "1" parses', normalized((s) => { s.skillProfs.stealth = '1'; }).skillProfs.stealth, 1);
eq('rank "" becomes 0', normalized((s) => { s.skillProfs.stealth = ''; }).skillProfs.stealth, 0);
eq('rank null becomes 0', normalized((s) => { s.skillProfs.stealth = null; }).skillProfs.stealth, 0);
eq('every skill gets a rank', api.SKILLS.every((skill) => typeof normalized(() => {}).skillProfs[skill.key] === 'number'), true);
eq('skill grants default empty', JSON.stringify(normalized(() => {}).meta.skillGrants), '{"background":[],"species":[],"subclass":[]}');
eq('grants keep known keys once', normalized((s) => {
  s.meta.skillGrants = { species: ['perception', 'perception', 'bogus', 'Perception'], subclass: 'nope' };
}).meta.skillGrants.species.join(), 'perception');
eq('a non-list grant becomes empty', normalized((s) => {
  s.meta.skillGrants = { species: [], subclass: 'nope' };
}).meta.skillGrants.subclass.join(), '');

// Tools and languages are first-class lists, clamped like the rest.
eq('tools default empty', JSON.stringify(normalized(() => {}).tools), '[]');
eq('languages default empty', JSON.stringify(normalized(() => {}).languages), '[]');
{
  const named = normalized((s) => {
    s.tools = [{ name: ' Thieves’ tools ' }, { name: 'thieves’ tools' }, { name: '' }];
    s.languages = ['Common', 'common', 'Elvish'];
    s.meta.toolGrants = { background: [" Thieves' tools "], species: 'nope' };
  });
  eq('tools are trimmed and de-duplicated by name', JSON.stringify(named.tools.map((item) => item.name)), JSON.stringify(['Thieves’ tools']));
  eq('languages are trimmed and de-duplicated by name', JSON.stringify(named.languages.map((item) => item.name)), JSON.stringify(['Common', 'Elvish']));
  eq('tool grants keep a name once', JSON.stringify(named.meta.toolGrants.background), JSON.stringify(["Thieves' tools"]));
  eq('a non-list tool grant becomes empty', named.meta.toolGrants.species.length, 0);
}

// Backgrounds ship only what the SRD actually contains, with real skill keys.
eq('2014 background list', api.srdBackgrounds('2014').map((entry) => entry.name).join(), 'Acolyte');
eq('2024 background list', api.srdBackgrounds('2024').map((entry) => entry.name).join(),
  'Acolyte,Criminal,Sage,Soldier');
ok('every background skill is a known skill', Object.values(api.SRD_BACKGROUNDS).flat()
  .every((entry) => entry.skills.every((key) => api.SKILLS.some((skill) => skill.key === key))));
eq('2014 Acolyte leaves two languages to choose', api.srdBackground('acolyte', '2014').languages, 2);
eq('2024 Criminal grants thieves’ tools', api.srdBackground('Criminal', '2024').tools.join(), "Thieves' Tools");
eq('a background outside the edition is unknown', api.srdBackground('Sailor', '2014'), null);

// The end-to-end case that motivated this: a triple-proficiency import.
{
  const sheet = normalized((s) => {
    s.skillProfs.stealth = 3;
    s.abilities.dex = 40;
    s.meta.level = 21;
  });
  api.setState(sheet);
  const stealth = api.SKILLS.find((skill) => skill.key === 'stealth');
  // DEX 30 -> +10, level 20 -> +6, expertise x2 -> +22 (previously +15 + 18 = +33).
  eq('clamped triple-proficiency sheet yields a legal Stealth', api.skillBonus(stealth), 22);
}

// Legal sheets must pass through untouched, and normalizing twice changes nothing.
{
  const sheet = fixture();
  sheet.abilities.dex = 16;
  sheet.skillProfs.stealth = 2;
  sheet.meta.level = 9;
  const once = api.normalize(JSON.parse(JSON.stringify(sheet)));
  eq('legal streak score survives', once.abilities.dex, 16);
  eq('legal rank survives', once.skillProfs.stealth, 2);
  eq('legal level survives', once.meta.level, 9);
  const twice = api.normalize(JSON.parse(JSON.stringify(once)));
  eq('normalize is idempotent', JSON.stringify(twice), JSON.stringify(once));
}

// Missing sections should not throw.
{
  const bare = api.normalize({});
  eq('bare sheet gets a level', bare.meta.level, 1);
  eq('bare sheet gets an ability score', bare.abilities.str, 10);
  eq('bare sheet gets a rank', bare.skillProfs.stealth, 0);
  eq('bare sheet gets a ruleset', bare.meta.ruleset, '2014');
  ok('bare sheet gets ids support', Array.isArray(bare.spellcasting.spells));
}

// Unsupported rulesets fall back rather than propagating.
eq('unknown ruleset falls back', normalized((s) => { s.meta.ruleset = '3.5'; }).meta.ruleset, '2014');
eq('2024 ruleset is kept', normalized((s) => { s.meta.ruleset = '2024'; }).meta.ruleset, '2024');

/* ---------------------------------------------------------------- */
/* 7. Levelling up                                                    */
/* ---------------------------------------------------------------- */

{
  eq('d4 average is 3', api.hitDieAverage('d4'), 3);
  eq('d6 average is 4', api.hitDieAverage('d6'), 4);
  eq('d8 average is 5', api.hitDieAverage('d8'), 5);
  eq('d10 average is 6', api.hitDieAverage('d10'), 6);
  eq('d12 average is 7', api.hitDieAverage('d12'), 7);
  eq('an unusual hit die falls back to d10', api.hitDieAverage('d7'), 6);
  eq('a blank hit die falls back to d10', api.hitDieAverage(''), 6);

  eq('d10 with +2 CON gains 8', api.levelUpHp('d10', 2), 8);
  eq('d6 with -1 CON gains 3', api.levelUpHp('d6', -1), 3);
  eq('d8 with +0 CON gains 5', api.levelUpHp('d8', 0), 5);
  eq('a heavy CON penalty still gains 1', api.levelUpHp('d6', -9), 1);

  const features = [
    { name: 'Rage', className: 'Barbarian', level: 1 },
    { name: 'Reckless Attack', className: 'Barbarian', level: 2 },
    { name: 'Extra Attack', className: 'Barbarian', level: 5 },
    { name: 'Extra Attack', className: 'Fighter', level: 5 },
    { name: 'Action Surge', className: 'fighter', level: 2 },
  ];
  eq('Fighter 2 gains Action Surge', api.classFeaturesAt(features, 'Fighter', 2).map((f) => f.name).join(','), 'Action Surge');
  eq('class matching ignores case', api.classFeaturesAt(features, 'fighter', 2).map((f) => f.name).join(','), 'Action Surge');
  eq('Barbarian 5 gains Extra Attack', api.classFeaturesAt(features, 'Barbarian', 5).map((f) => f.name).join(','), 'Extra Attack');
  eq('only the named class is returned', api.classFeaturesAt(features, 'Fighter', 5).map((f) => f.name).join(','), 'Extra Attack');
  eq('an empty class matches nothing', api.classFeaturesAt(features, '', 5).length, 0);
  eq('an unknown class matches nothing', api.classFeaturesAt(features, 'Wizard', 5).length, 0);
  eq('a level with nothing new is empty', api.classFeaturesAt(features, 'Fighter', 3).length, 0);

  // Subclass features are tagged with the subclass their printing gives them,
  // so a sheet only meets the ones its own subclass grants.
  const subclassed = [
    { name: 'Frenzy', className: 'Barbarian', level: 3, subclass: 'Path of the Berserker' },
    { name: 'Primal Path', className: 'Barbarian', level: 3 },
    { name: 'Improved Critical', className: 'Fighter', level: 3, subclass: 'Champion' },
    { name: 'Extra Attack', className: 'Fighter', level: 5 },
  ];
  const namesOfSubclass = (list) => list.map((f) => f.name).join(',');
  eq('the chosen subclass gets its features',
    namesOfSubclass(api.classFeaturesAt(subclassed, 'Barbarian', 3, 'Path of the Berserker')), 'Frenzy,Primal Path');
  eq('another subclass does not',
    namesOfSubclass(api.classFeaturesAt(subclassed, 'Barbarian', 3, 'Harbour Warden')), 'Primal Path');
  eq('no subclass chosen leaves the class features',
    namesOfSubclass(api.classFeaturesAt(subclassed, 'Barbarian', 3, '')), 'Primal Path');
  eq('subclass matching ignores case and padding',
    api.classFeaturesAt(subclassed, 'Barbarian', 3, '  path OF the berserker ').length, 2);
  eq('up-to keeps the chosen subclass only',
    namesOfSubclass(api.classFeaturesUpTo(subclassed, 'Fighter', 5, 'Champion')), 'Improved Critical,Extra Attack');
  eq('up-to keeps every class feature for another subclass',
    namesOfSubclass(api.classFeaturesUpTo(subclassed, 'Fighter', 5, 'Harbour Warden')), 'Extra Attack');
  eq('a feature with no subclass passes any choice', api.featureInSubclass({ name: 'Rage' }, 'Champion'), true);
  eq('a feature with a subclass needs the same one', api.featureInSubclass({ subclass: 'Champion' }, 'champion'), true);
  eq('a homebrew subclass matches no SRD subclass', api.featureInSubclass({ subclass: 'Champion' }, 'Harbour Warden'), false);
  eq('a blank subclass matches no SRD subclass', api.featureInSubclass({ subclass: 'Champion' }, ''), false);
  eq('catch-up skips another subclass',
    namesOfSubclass(api.missingClassFeatures(subclassed, 'Fighter', 5, [], 'Harbour Warden')), 'Extra Attack');
  eq('catch-up includes the chosen subclass',
    namesOfSubclass(api.missingClassFeatures(subclassed, 'Fighter', 5, [], 'Champion')), 'Improved Critical,Extra Attack');
  eq('a recorded subclass feature is not missing',
    namesOfSubclass(api.missingClassFeatures(subclassed, 'Fighter', 5, ['Improved Critical'], 'Champion')), 'Extra Attack');

  // The subclass names follow the printing on the sheet.
  eq('2014 names the monk tradition', api.srdSubclasses('Monk', '2014').join(','), 'Way of the Open Hand');
  eq('2024 renames it', api.srdSubclasses('Monk', '2024').join(','), 'Warrior of the Open Hand');
  eq('each class has one subclass per edition', Object.keys(api.SRD_SUBCLASSES['2014']).length, 12);
  eq('the 2024 list is complete too', Object.keys(api.SRD_SUBCLASSES['2024']).length, 12);
  eq('a homebrew class has no SRD subclass', api.srdSubclasses('Tinker', '2014').length, 0);
  eq('a blank class has no SRD subclass', api.srdSubclasses('', '2014').length, 0);
  eq('an unknown edition falls back to 2014', api.srdSubclasses('Wizard', '1999').join(','), 'School of Evocation');

  eq('level 1 needs one hit die', api.hitDiceForLevel(1), 1);
  eq('level 5 needs five hit dice', api.hitDiceForLevel(5), 5);
  eq('level 0 cannot go below one hit die', api.hitDiceForLevel(0), 1);
  eq('level 99 is clamped to 20 hit dice', api.hitDiceForLevel(99), 20);
  eq('a missing level still needs one hit die', api.hitDiceForLevel(undefined), 1);

  // A short rest spends Hit Dice, heals, and recharges short-rest features and Pact slots.
  const restSheet = () => ({
    abilities: { con: 14 },
    combat: { maxHp: 30, curHp: 10, hitDie: 'd10', hitDiceTotal: 5, hitDiceUsed: 1 },
    features: [
      { name: 'Second Wind', uses: { max: 2, used: 2, recharge: 'short' } },
      { name: 'Rage', uses: { max: 3, used: 1, recharge: 'long' } },
      { name: 'Darkvision' },
    ],
    spellcasting: { slots: [], pact: { total: 2, used: 2 } },
  });

  const spentSheet = restSheet();
  const rested = api.shortRest(spentSheet, 2, (faces) => faces);
  eq('two dice are spent', rested.spent, 2);
  eq('each die rolled its maximum', rested.dice.join(','), '10,10');
  eq('the spend is recorded on the sheet', spentSheet.combat.hitDiceUsed, 3);
  eq('healing stops at max HP', spentSheet.combat.curHp, 30);
  eq('the summary reports the hit points actually gained', rested.healed, 20);
  eq('no Hit Dice, no Hit Dice spend',
    [api.shortRest(restSheet(), 0).spent, api.shortRest(restSheet(), 0).healed].join(','), '0,0');

  eq('short-rest features recharge', spentSheet.features[0].uses.used, 0);
  eq('long-rest features wait', spentSheet.features[1].uses.used, 1);
  eq('recharged features are named', rested.recharged.join(','), 'Second Wind');
  eq('Pact slots come back on a short rest',
    [spentSheet.spellcasting.pact.used, rested.pactRestored].join(','), '0,2');

  const capped = restSheet();
  capped.combat.hitDiceUsed = 4;
  eq('a rest cannot spend dice it does not have', api.shortRest(capped, 9, () => 1).spent, 1);

  const frail = restSheet();
  frail.abilities.con = 4; // CON 4 is a −3 modifier.
  const lowCon = api.shortRest(frail, 1, () => 1);
  eq('a Hit Die never heals less than 1', [lowCon.healed, frail.combat.curHp].join(','), '1,11');

  eq('a feature with no counter is not a short-rest feature', api.featureUsesShort({ name: 'Darkvision' }), false);
  eq('a long-rest counter is not one', api.featureUsesShort({ uses: { max: 1, used: 0, recharge: 'long' } }), false);
  eq('a short-rest counter is', api.featureUsesShort({ uses: { max: 1, used: 0, recharge: 'short' } }), true);
  eq('an empty counter is not one', api.featureUsesShort({ uses: { max: 0, used: 0, recharge: 'short' } }), false);

  eq('a zero maximum drops the counter', 'uses' in normalized((s) => {
    s.features.push({ name: 'X', uses: { max: 0, used: 2, recharge: 'short' } });
  }).features[0], false);
  eq('uses spent clamp to the maximum', normalized((s) => {
    s.features.push({ name: 'X', uses: { max: 2, used: 9, recharge: 'short' } });
  }).features[0].uses.used, 2);
  eq('an unknown recharge falls back to long rest', normalized((s) => {
    s.features.push({ name: 'X', uses: { max: 2, used: 0, recharge: 'sometimes' } });
  }).features[0].uses.recharge, 'long');
  eq('a feature without uses keeps none', 'uses' in normalized((s) => {
    s.features.push({ name: 'X' });
  }).features[0], false);
  eq('Pact slots clamp to their total', normalized((s) => {
    s.spellcasting.pact = { total: 2, used: 5 };
  }).spellcasting.pact.used, 2);
  eq('a missing Pact block becomes empty', JSON.stringify(normalized((s) => {
    delete s.spellcasting.pact;
  }).spellcasting.pact), JSON.stringify({ total: 0, used: 0 }));

  // The new fields have to survive a JSON round trip, or a backup loses them.
  const carried = normalized((s) => {
    s.features.push({ name: 'Second Wind', uses: { max: 2, used: 1, recharge: 'short' } });
    s.spellcasting.pact = { total: 2, used: 1 };
  });
  const roundTrip = JSON.parse(JSON.stringify(carried));
  eq('feature uses survive JSON', JSON.stringify(roundTrip.features[0].uses),
    JSON.stringify({ max: 2, used: 1, recharge: 'short' }));
  eq('Pact slots survive JSON', JSON.stringify(roundTrip.spellcasting.pact),
    JSON.stringify({ total: 2, used: 1 }));

  /* ---------------------------------------------------------------- */
  /* 7. Spell slot progression, both editions                           */
  /* ---------------------------------------------------------------- */

  eq('a level 1 wizard has two first-level slots', api.slotSummary(api.slotProposal('Wizard', 1, '2014').slots), '2');
  eq('a level 5 wizard has 4 / 3 / 2', api.slotSummary(api.slotProposal('Wizard', 5, '2024').slots), '4 / 3 / 2');
  eq('a level 20 wizard has the whole table',
    api.slotSummary(api.slotProposal('Wizard', 20, '2014').slots), '4 / 3 / 3 / 3 / 3 / 2 / 2 / 1 / 1');
  eq('a level 3 cleric has 4 / 2', api.slotSummary(api.slotProposal('Cleric', 3, '2024').slots), '4 / 2');
  eq('a 2014 paladin has no slots at level 1', api.slotSummary(api.slotProposal('Paladin', 1, '2014').slots), '');
  eq('a 2014 paladin has two at level 2', api.slotSummary(api.slotProposal('Paladin', 2, '2014').slots), '2');
  eq('a 2024 paladin casts from level 1', api.slotSummary(api.slotProposal('Paladin', 1, '2024').slots), '2');
  eq('a 2024 ranger casts from level 1', api.slotSummary(api.slotProposal('Ranger', 1, '2024').slots), '2');
  eq('a 2014 ranger does not', api.slotSummary(api.slotProposal('Ranger', 1, '2014').slots), '');
  eq('a level 9 warlock has two Pact slots', api.slotProposal('Warlock', 9, '2014').pact, 2);
  eq('a level 11 warlock has three', api.slotProposal('Warlock', 11, '2024').pact, 3);
  eq('a level 17 warlock has four', api.slotProposal('Warlock', 17, '2014').pact, 4);
  eq('a warlock has no ordinary slots', api.slotSummary(api.slotProposal('Warlock', 20, '2024').slots), '');
  eq('a fighter gets neither', `${api.slotSummary(api.slotProposal('Fighter', 10, '2024').slots)}:${api.slotProposal('Fighter', 10, '2024').pact}`, ':0');
  eq('a homebrew class gets nothing', api.slotSummary(api.slotProposal('Dread Knight', 5, '2014').slots), '');
  eq('a class name matches regardless of case', api.slotSummary(api.slotProposal('wizard', 3, '2014').slots), '4 / 2');
  eq('an unknown edition falls back to 2014', api.slotSummary(api.slotProposal('Paladin', 1, 'nope').slots), '');

  /* ---------------------------------------------------------------- */
  /* 8. A proposal fills empty slots but never overwrites an edit       */
  /* ---------------------------------------------------------------- */

  const slotsOf = (totals) => totals.map((total) => ({ total, used: 0 }));
  const zeros = Array.from({ length: 9 }, () => 0);
  const proposed = (className, level, ruleset) => {
    const proposal = api.slotProposal(className, level, ruleset);
    return { className, level, ruleset, slots: proposal.slots, pact: proposal.pact };
  };

  const fresh = { spellcasting: { slots: slotsOf(zeros), pact: { total: 0, used: 0 } } };
  api.applySlotProposal(fresh, api.slotProposal('Wizard', 5, '2014'));
  eq('a new sheet takes the class table', api.slotSummary(fresh.spellcasting.slots), '4 / 3 / 2');
  eq('the proposal is recorded', JSON.stringify(fresh.spellcasting.proposed.slots), JSON.stringify([4, 3, 2, 0, 0, 0, 0, 0, 0]));

  const leveling = {
    spellcasting: { slots: slotsOf([4, 3, 2, 0, 0, 0, 0, 0, 0]), pact: { total: 0, used: 0 }, proposed: proposed('Wizard', 5, '2014') },
  };
  api.applySlotProposal(leveling, api.slotProposal('Wizard', 6, '2014'));
  eq('an untouched slot follows the table', api.slotSummary(leveling.spellcasting.slots), '4 / 3 / 3');

  const edited = {
    spellcasting: { slots: slotsOf([4, 3, 9, 0, 0, 0, 0, 0, 0]), pact: { total: 0, used: 0 }, proposed: proposed('Wizard', 5, '2014') },
  };
  eq('the preview keeps an edited total',
    api.slotSummary(api.slotPlan(edited, api.slotProposal('Wizard', 6, '2014')).slots), '4 / 3 / 9');
  api.applySlotProposal(edited, api.slotProposal('Wizard', 6, '2014'));
  eq('an edited slot total is kept', api.slotSummary(edited.spellcasting.slots), '4 / 3 / 9');

  const untouchedPreview = { spellcasting: { slots: slotsOf(zeros), pact: { total: 0, used: 0 } } };
  const planPreview = api.slotPlan(untouchedPreview, api.slotProposal('Wizard', 5, '2014'));
  eq('a preview does not write the sheet', api.slotSummary(untouchedPreview.spellcasting.slots), '');
  eq('a preview shows what apply will write', api.slotSummary(planPreview.slots), '4 / 3 / 2');
  api.applySlotProposal(untouchedPreview, api.slotProposal('Wizard', 5, '2014'));
  eq('apply writes what the preview showed',
    api.slotSummary(untouchedPreview.spellcasting.slots), api.slotSummary(planPreview.slots));

  const manual = { spellcasting: { slots: slotsOf([2, 0, 0, 0, 0, 0, 0, 0, 0]), pact: { total: 0, used: 0 } } };
  api.applySlotProposal(manual, api.slotProposal('Wizard', 5, '2014'));
  eq('a hand-set total on an older sheet is kept', api.slotSummary(manual.spellcasting.slots), '2 / 3 / 2');

  const shrunk = {
    spellcasting: { slots: [{ total: 4, used: 4 }, { total: 3, used: 3 }], pact: { total: 0, used: 0 }, proposed: proposed('Wizard', 5, '2014') },
  };
  api.applySlotProposal(shrunk, api.slotProposal('Wizard', 1, '2014'));
  eq('spent slots clamp to the new total',
    [shrunk.spellcasting.slots[0].used, shrunk.spellcasting.slots[1].used].join(','), '2,0');

  const pactLevel = {
    spellcasting: { slots: slotsOf(zeros), pact: { total: 2, used: 1 }, proposed: proposed('Warlock', 9, '2014') },
  };
  api.applySlotProposal(pactLevel, api.slotProposal('Warlock', 11, '2014'));
  eq('an untouched Pact total follows the table', pactLevel.spellcasting.pact.total, 3);
  eq('spent Pact slots survive the change', pactLevel.spellcasting.pact.used, 1);

  const pactEdit = {
    spellcasting: { slots: slotsOf(zeros), pact: { total: 5, used: 0 }, proposed: proposed('Warlock', 9, '2014') },
  };
  api.applySlotProposal(pactEdit, api.slotProposal('Warlock', 17, '2014'));
  eq('an edited Pact total is kept', pactEdit.spellcasting.pact.total, 5);

  const pactPreview = {
    spellcasting: { slots: slotsOf(zeros), pact: { total: 5, used: 2 }, proposed: proposed('Warlock', 9, '2014') },
  };
  const pactPlan = api.slotPlan(pactPreview, api.slotProposal('Warlock', 17, '2014'));
  eq('the preview keeps an edited Pact total', pactPlan.pact.total, 5);
  eq('the preview keeps spent Pact slots', pactPlan.pact.used, 2);

  eq('name keys ignore case', api.featureNameKey('Action Surge'), api.featureNameKey('action surge'));
  eq('name keys ignore extra spaces', api.featureNameKey('Action  Surge '), 'action surge');
  eq('a blank name has no key', api.featureNameKey(null), '');

  eq('a rename folds onto the 2024 name', api.featureMatchKey('Action Surge'), api.featureMatchKey('Action Surge (one use)'));
  eq('the 2014 and 2024 spellings match', api.featureMatchKey('Action Surge (1 use)'), api.featureMatchKey('Action Surge (one use)'));
  eq('an old Indomitable matches its first tier', api.featureMatchKey('Indomitable'), api.featureMatchKey('Indomitable (one use)'));
  eq('Indomitable keeps its tiers apart', api.featureMatchKey('Indomitable (one use)') === api.featureMatchKey('Indomitable (two uses)'), false);
  eq('an old Mystic Arcanum matches the level 6 row', api.featureMatchKey('Mystic Arcanum'), api.featureMatchKey('Mystic Arcanum (level 6 spell)'));
  eq('the arcanum tiers stay apart', api.featureMatchKey('Mystic Arcanum (7th level)') === api.featureMatchKey('Mystic Arcanum (level 8 spell)'), false);

  const progression = [
    { name: 'Rage', className: 'Barbarian', level: 1 },
    { name: 'Reckless Attack', className: 'Barbarian', level: 2 },
    { name: 'Extra Attack', className: 'Barbarian', level: 5 },
    { name: 'Primal Champion', className: 'Barbarian', level: 20 },
    { name: 'Action Surge', className: 'Fighter', level: 2 },
    { name: 'Ability Score Improvement', className: 'Fighter', level: 4 },
    { name: 'Ability Score Improvement', className: 'Fighter', level: 6 },
    { name: 'Extra Attack', className: 'Fighter', level: 5 },
  ];
  const namesOf = (list) => list.map((f) => f.name).join(',');

  eq('up to level 2 stops at level 2', namesOf(api.classFeaturesUpTo(progression, 'Barbarian', 2)), 'Rage,Reckless Attack');
  eq('up to level 5 includes everything below', namesOf(api.classFeaturesUpTo(progression, 'Barbarian', 5)), 'Rage,Reckless Attack,Extra Attack');
  eq('up to level 20 reaches the capstone', namesOf(api.classFeaturesUpTo(progression, 'Barbarian', 20)).split(',').pop(), 'Primal Champion');
  eq('up to level 0 is empty', api.classFeaturesUpTo(progression, 'Barbarian', 0).length, 0);
  eq('up-to matching ignores case', api.classFeaturesUpTo(progression, 'barbarian', 2).length, 2);
  eq('up-to with no class is empty', api.classFeaturesUpTo(progression, '', 5).length, 0);

  eq('an empty sheet is missing everything up to the level', namesOf(api.missingClassFeatures(progression, 'Barbarian', 2, [])), 'Rage,Reckless Attack');
  eq('a recorded feature is not missing', namesOf(api.missingClassFeatures(progression, 'Barbarian', 2, ['Rage'])), 'Reckless Attack');
  eq('recorded names ignore case and spacing', namesOf(api.missingClassFeatures(progression, 'Barbarian', 2, ['  rage '])), 'Reckless Attack');
  eq('a blank known name is ignored', namesOf(api.missingClassFeatures(progression, 'Barbarian', 2, ['', 'Reckless Attack'])), 'Rage');
  eq('repeats are listed once', namesOf(api.missingClassFeatures(progression, 'Fighter', 20, [])), 'Action Surge,Ability Score Improvement,Extra Attack');
  eq('repeats collapse to their first level', api.missingClassFeatures(progression, 'Fighter', 20, []).find((f) => f.name === 'Ability Score Improvement').level, 4);
  eq('catch-up never reaches the new level', api.missingClassFeatures(progression, 'Barbarian', 4, []).length, 2);
  eq('nothing recorded is nothing missing', api.missingClassFeatures(progression, 'Barbarian', 5, ['Rage', 'Reckless Attack', 'Extra Attack']).length, 0);
  eq('an unknown class has no gaps', api.missingClassFeatures(progression, 'Wizard', 20, []).length, 0);

  const renamed = [
    { name: 'Action Surge (one use)', className: 'Fighter', level: 2 },
    { name: 'Indomitable (one use)', className: 'Fighter', level: 9 },
    { name: 'Indomitable (two uses)', className: 'Fighter', level: 13 },
  ];
  eq('a pre-rename sheet is not offered Action Surge again', namesOf(api.missingClassFeatures(renamed, 'Fighter', 9, ['Action Surge'])), 'Indomitable (one use)');
  eq('a pre-rename sheet is not offered Indomitable again', api.missingClassFeatures(renamed, 'Fighter', 9, ['Action Surge', 'Indomitable']).length, 0);
  eq('the next Indomitable tier still arrives', namesOf(api.missingClassFeatures(renamed, 'Fighter', 13, ['Action Surge', 'Indomitable'])), 'Indomitable (two uses)');

  eq('an option group keys to its base', api.featureGroupKey('Fighting Style: Archery'), 'fighting style');
  eq('a plain feature is its own group', api.featureGroupKey('Action Surge'), 'action surge');
  eq('a blank name has no group', api.featureGroupKey(''), '');

  const styles = [
    { name: 'Fighting Style', className: 'Fighter', level: 1 },
    { name: 'Fighting Style: Archery', className: 'Fighter', level: 1 },
    { name: 'Fighting Style: Defense', className: 'Fighter', level: 1 },
    { name: 'Action Surge', className: 'Fighter', level: 2 },
  ];
  eq('option groups collapse to the base feature', namesOf(api.missingClassFeatures(styles, 'Fighter', 2, [])), 'Fighting Style,Action Surge');
  eq('a recorded option covers its whole group', namesOf(api.missingClassFeatures(styles, 'Fighter', 2, ['Fighting Style: Defense'])), 'Action Surge');
  eq('a recorded base covers its options', namesOf(api.missingClassFeatures(styles, 'Fighter', 2, ['fighting style'])), 'Action Surge');

  const invocations = [
    { name: 'Eldritch Invocation: Agonizing Blast', className: 'Warlock', level: 2 },
    { name: 'Eldritch Invocation: Devil’s Sight', className: 'Warlock', level: 2 },
    { name: 'Eldritch Invocation: Mask of Many Faces', className: 'Warlock', level: 2 },
  ];
  eq('an option-only group lists one entry', api.missingClassFeatures(invocations, 'Warlock', 2, []).length, 1);
  eq('the first option represents the group', api.missingClassFeatures(invocations, 'Warlock', 2, [])[0].name, 'Eldritch Invocation: Agonizing Blast');
}

/* ---------------------------------------------------------------- */
/* 8. Building ability scores                                        */
/* ---------------------------------------------------------------- */

{
  eq('8 costs nothing', api.pointBuyCost(8), 0);
  eq('13 costs 5', api.pointBuyCost(13), 5);
  eq('14 jumps to 7', api.pointBuyCost(14), 7);
  eq('15 costs 9', api.pointBuyCost(15), 9);
  eq('7 is outside point buy', api.pointBuyCost(7), undefined);
  eq('16 is outside point buy', api.pointBuyCost(16), undefined);
  eq('a non-number is outside point buy', api.pointBuyCost('x'), undefined);
  eq('numeric strings are read as scores', api.pointBuyCost('12'), 4);

  eq('all 8s cost nothing', api.pointBuySpent([8, 8, 8, 8, 8, 8]), 0);
  eq('a maxed spread costs 54', api.pointBuySpent([15, 15, 15, 15, 15, 15]), 54);
  eq('the standard array costs 27', api.pointBuySpent([15, 14, 13, 12, 10, 8]), 27);
  eq('a mix adds up', api.pointBuySpent([15, 13, 12, 10, 8, 8]), 20);

  eq('the standard array is a legal point buy', api.pointBuyValid([15, 14, 13, 12, 10, 8]), true);
  eq('all 8s is legal and unspent', api.pointBuyValid([8, 8, 8, 8, 8, 8]), true);
  eq('a 54-point spread is not legal', api.pointBuyValid([15, 15, 15, 15, 15, 15]), false);
  eq('a score above 15 is not legal', api.pointBuyValid([16, 8, 8, 8, 8, 8]), false);
  eq('a score below 8 is not legal', api.pointBuyValid([7, 9, 9, 9, 9, 9]), false);
  eq('five scores are not legal', api.pointBuyValid([8, 8, 8, 8, 8]), false);
  eq('a fractional score is not legal', api.pointBuyValid([8.5, 8, 8, 8, 8, 8]), false);

  eq('the standard array is valid', api.standardArrayValid([15, 14, 13, 12, 10, 8]), true);
  eq('the array can be in any order', api.standardArrayValid([8, 10, 12, 13, 14, 15]), true);
  eq('a duplicated array value is invalid', api.standardArrayValid([15, 15, 13, 12, 10, 8]), false);
  eq('a point-buy spread is not the array', api.standardArrayValid([13, 13, 13, 12, 10, 8]), false);
  eq('an empty array is invalid', api.standardArrayValid([]), false);

  const sheetScores = { str: 8, dex: 16, con: 14, int: 10, wis: 12, cha: 13 };
  eq('scores list in ability order', api.abilityScoreList(sheetScores).join(','), '8,16,14,10,12,13');
  const array = api.standardArrayFor(sheetScores);
  eq('the highest score keeps the best array value', array.dex, 15);
  eq('the lowest score keeps the worst', array.str, 8);
  eq('the array assignment uses every value', api.standardArrayValid(api.abilityScoreList(array)), true);
  const tied = api.standardArrayFor({ str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 });
  eq('ties fall back to ability order', [tied.str, tied.dex, tied.con, tied.int, tied.wis, tied.cha].join(','), '15,14,13,12,10,8');
  eq('an empty sheet still gets a full array', api.standardArrayValid(api.abilityScoreList(api.standardArrayFor({}))), true);

  eq('point buy clamps a 20 down to 15', api.buildDraftFor('pointbuy', sheetScores).dex, 15);
  eq('point buy lifts a 3 up to 8', api.buildDraftFor('pointbuy', { str: 3 }).str, 8);
  eq('manual keeps scores above 15', api.buildDraftFor('manual', sheetScores).dex, 16);
  eq('array prefill ignores the sheet numbers', api.buildDraftFor('array', sheetScores).dex, 15);

  const legalPointBuy = { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 };
  eq('a legal point-buy draft is valid', api.buildValid({ method: 'pointbuy', scores: legalPointBuy }), true);
  eq('an over-budget draft is invalid', api.buildValid({ method: 'pointbuy', scores: { str: 15, dex: 15, con: 15, int: 15, wis: 15, cha: 8 } }), false);
  eq('an over-budget draft is flagged', api.buildOverBudget({ method: 'pointbuy', scores: { str: 15, dex: 15, con: 15, int: 15, wis: 15, cha: 8 } }), true);
  eq('a legal draft is not flagged', api.buildOverBudget({ method: 'pointbuy', scores: legalPointBuy }), false);
  eq('an array draft is never over budget', api.buildOverBudget({ method: 'array', scores: { str: 15, dex: 15, con: 15, int: 15, wis: 15, cha: 8 } }), false);
  eq('an unassigned array draft is invalid', api.buildValid({ method: 'array', scores: { str: 15, dex: '', con: 13, int: 12, wis: 10, cha: 8 } }), false);
  eq('a whole array draft is valid', api.buildValid({ method: 'array', scores: legalPointBuy }), true);
  eq('a manual score over 30 is invalid', api.buildValid({ method: 'manual', scores: { str: 31, dex: 14, con: 13, int: 12, wis: 10, cha: 8 } }), false);
  eq('a manual draft of legal scores is valid', api.buildValid({ method: 'manual', scores: { str: 18, dex: 14, con: 13, int: 12, wis: 10, cha: 8 } }), true);
  eq('a draft with no method is invalid', api.buildValid(null), false);
}

/* ---------------------------------------------------------------- */
/* 9. Magic weapons and the character builder                        */
/* ---------------------------------------------------------------- */

{
  eq('a plain attack has its typed bonus', api.attackTotal({ bonus: '+4' }), 4);
  eq('magic adds to the typed bonus', api.attackTotal({ bonus: '+4', magic: 1 }), 5);
  eq('a bare attack is zero', api.attackTotal({}), 0);
  eq('magic alone still counts', api.attackTotal({ bonus: '', magic: 2 }), 2);
  eq('a missing attack is zero', api.attackTotal(null), 0);
  eq('a string magic bonus is read', api.attackTotal({ bonus: '+3', magic: '2' }), 5);

  eq('magic bumps the damage modifier', api.withFlatBonus('1d8+2', 1), '1d8+3');
  eq('magic adds a modifier when there is none', api.withFlatBonus('1d8', 1), '1d8+1');
  eq('a penalty plus magic can cancel out', api.withFlatBonus('1d4-1', 1), '1d4');
  eq('no magic leaves the formula alone', api.withFlatBonus('1d8+2', 0), '1d8+2');
  eq('a non-formula is left alone', api.withFlatBonus('No damage', 1), 'No damage');
  eq('multi-dice formulas keep their dice', api.withFlatBonus('2d6+3', 2), '2d6+5');

  // A critical doubles the dice, never the modifier or the magic bonus.
  eq('a crit doubles one die', api.critFormula('1d8+3'), '2d8+3');
  eq('a crit doubles a pool', api.critFormula('2d6+3'), '4d6+3');
  eq('a bare d8 counts as one die', api.critFormula('d8'), '2d8');
  eq('a negative modifier survives a crit', api.critFormula('1d8-1'), '2d8-1');
  eq('a crit leaves the rest of the text alone', api.critFormula('1d10+4 force'), '2d10+4 force');
  eq('magic is added once after a crit', api.withFlatBonus(api.critFormula('1d8+3'), 1), '2d8+4');
  eq('a +1 sword crits for two dice and the same modifier', api.withFlatBonus(api.critFormula('2d6+3'), 1), '4d6+4');
  eq('text with no dice is unchanged', api.critFormula('No damage'), 'No damage');
  eq('a flat number is unchanged', api.critFormula('3'), '3');
  eq('an empty formula stays empty', api.critFormula(''), '');
  // The oracle: dice double, the flat part does not.
  for (const formula of ['1d4', '1d6+2', '2d8-1', '3d10+0', '4d12+5', '1d20']) {
    const [, count, faces, mod] = formula.match(/^(\d*)d(\d+)([+-]\d+)?$/);
    eq(`crit of ${formula}`, api.critFormula(formula),
      `${(count === '' ? 1 : Number(count)) * 2}d${faces}${mod || ''}`);
  }

  // Attunement is three items; the sheet counts ticks, not rows.
  eq('the attunement limit is three', api.ATTUNEMENT_LIMIT, 3);
  eq('an empty pack has no attuned items', api.attunedCount([]), 0);
  eq('a missing inventory is empty', api.attunedCount(null), 0);
  eq('only a real true counts', api.attunedCount([{ attuned: true }, {}, { attuned: 'yes' }, { attuned: 1 }]), 1);
  eq('two ticks are inside the limit', api.attunementOver([{ attuned: true }, { attuned: true }]), false);
  eq('three ticks are exactly at the limit', api.attunementOver(
    [{ attuned: true }, { attuned: true }, { attuned: true }]), false);
  eq('four ticks are over it', api.attunementOver(
    [{ attuned: true }, { attuned: true }, { attuned: true }, { attuned: true }]), true);
  eq('an attuned item survives normalize', normalized((s) => {
    s.inventory.push({ name: 'Cloak', qty: 1, weight: 1, attuned: true });
  }).inventory[0].attuned, true);
  eq('a truthy non-true flag is dropped', 'attuned' in normalized((s) => {
    s.inventory.push({ name: 'Cloak', qty: 1, weight: 1, attuned: 'yes' });
  }).inventory[0], false);

  eq('a d10 fighter at level 1 has 12 HP with +2 CON', api.builderMaxHp('d10', 2, 1), 12);
  eq('level 5 adds the average four times', api.builderMaxHp('d10', 2, 5), 44);
  eq('a d6 at level 1 with -1 CON has 5', api.builderMaxHp('d6', -1, 1), 5);
  eq('a deep CON penalty still gives 1 per level', api.builderMaxHp('d6', -9, 3), 3);
  eq('level 0 still counts as level 1', api.builderMaxHp('d8', 0, 0), 8);

  eq('light armour adds Dex', api.armorClassValue('11 + Dex', 2), 13);
  eq('heavy armour ignores Dex', api.armorClassValue('16', 5), 16);
  eq('medium armour caps Dex', api.armorClassValue('12 + Dex (max 2)', 4), 14);
  eq('medium armour below the cap', api.armorClassValue('12 + Dex (max 2)', 1), 13);

  eq('no armour is 10 + Dex', api.armorClassFor([], 3), 13);
  eq('the best body armour wins', api.armorClassFor([{ name: 'Leather Armor', ac: '11 + Dex' }, { name: 'Plate Armor', ac: '18' }], 2), 18);
  eq('a shield stacks on top', api.armorClassFor([{ name: 'Chain Mail', ac: '16' }, { name: 'Shield', category: 'Shield', ac: '2' }], 2), 18);
  eq('a shield without armour still applies', api.armorClassFor([{ name: 'Shield', category: 'Shield', ac: '2' }], 1), 13);

  eq('no armour breaks down as 10 plus Dex',
    JSON.stringify(api.armorClassParts([], 3)),
    JSON.stringify({ armor: 10, shield: 0, dex: 3, other: 0 }));
  eq('heavy armour puts every point in the armour line',
    JSON.stringify(api.armorClassParts([{ name: 'Chain Mail', ac: '16' }], 2)),
    JSON.stringify({ armor: 16, shield: 0, dex: 0, other: 0 }));
  eq('light armour gives Dex its own line',
    JSON.stringify(api.armorClassParts([{ name: 'Leather Armor', ac: '11 + Dex' }], 2)),
    JSON.stringify({ armor: 11, shield: 0, dex: 2, other: 0 }));
  eq('a medium-armour cap shows as the Dex line',
    JSON.stringify(api.armorClassParts([{ name: 'Scale Mail', ac: '12 + Dex (max 2)' }], 4)),
    JSON.stringify({ armor: 12, shield: 0, dex: 2, other: 0 }));
  eq('the best body armour is the one broken down',
    JSON.stringify(api.armorClassParts([{ name: 'Leather Armor', ac: '11 + Dex' }, { name: 'Plate Armor', ac: '18' }], 2)),
    JSON.stringify({ armor: 18, shield: 0, dex: 0, other: 0 }));
  eq('a shield is its own line',
    JSON.stringify(api.armorClassParts([{ name: 'Chain Mail', ac: '16' }, { name: 'Shield', category: 'Shield', ac: '2' }], 2)),
    JSON.stringify({ armor: 16, shield: 2, dex: 0, other: 0 }));
  const kitParts = api.armorClassParts([{ name: 'Chain Mail', ac: '16' }, { name: 'Shield', category: 'Shield', ac: '2' }], 4);
  eq('the parts always add up to the AC', kitParts.armor + kitParts.shield + kitParts.dex + kitParts.other, 18);

  const scores = { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 8 };
  eq('a longsword uses Strength', api.weaponModFor(scores, { range: 'Melee', props: [] }), 3);
  eq('a longbow uses Dexterity', api.weaponModFor(scores, { range: 'Ranged', props: [] }), 1);
  eq('finesse takes the better modifier', api.weaponModFor(scores, { range: 'Melee', props: ['Finesse'] }), 3);
  eq('finesse follows a higher Dex', api.weaponModFor({ str: 16, dex: 18 }, { range: 'Melee', props: ['Finesse'] }), 4);
  eq('damage includes the ability modifier', api.weaponDamageFor(scores, { dmg: '1d8', dtype: 'Slashing' }, 0), '1d8+3 slashing');
  eq('damage includes the magic bonus', api.weaponDamageFor(scores, { dmg: '1d8', dtype: 'Slashing' }, 1), '1d8+4 slashing');
  eq('a net deals no damage', api.weaponDamageFor(scores, { dmg: '', dtype: 'Bludgeoning' }, 1), 'No damage');

  const sword = { name: 'Longsword', dmg: '1d8', dtype: 'Slashing', range: 'Melee', props: [] };
  const drafted = api.builderAttackFor(scores, 1, sword, 0);
  eq('a drafted attack uses the score modifier and proficiency', `${drafted.name} ${drafted.bonus} ${drafted.damage}`, 'Longsword +5 1d8+3 slashing');
  eq('a drafted attack remembers its SRD weapon', drafted.srd, 'Longsword');
  const magicSword = api.builderAttackFor(scores, 5, sword, 1);
  eq('a higher level raises the drafted bonus', magicSword.bonus, '+6');
  eq('a magic drafted attack names itself and leaves magic out of the damage text', `${magicSword.name} ${magicSword.damage}`, 'Longsword +1 1d8+3 slashing');
  const stronger = api.builderAttackFor({ ...scores, str: 20 }, 1, sword, 0);
  eq('raising Strength raises the drafted bonus and damage', `${stronger.bonus} ${stronger.damage}`, '+7 1d8+5 slashing');
  const finesse = api.builderAttackFor({ str: 8, dex: 18 }, 1, { ...sword, props: ['Finesse'] }, 0);
  eq('a finesse weapon follows Dexterity in the draft', finesse.bonus, '+6');
  eq('the drafted magic bonus is clamped to 10', api.builderAttackFor(scores, 1, sword, 99).magic, 10);
  eq('the drafted attack starts with that same magic bonus', api.builderAttackFor(scores, 1, sword, 0).magic, 0);

  // Weapon rows follow the scores; a row typed over is flagged, never rewritten.
  const weapons = [
    sword,
    { name: 'Rapier', dmg: '1d8', dtype: 'Piercing', range: 'Melee', props: ['Finesse'] },
    { name: 'Longbow', dmg: '1d8', dtype: 'Piercing', range: 'Ranged', props: ['Ammunition'] },
  ];
  eq('a magic weapon name still finds its SRD weapon',
    api.weaponForAttack({ name: '+1 Longsword' }, weapons).name, 'Longsword');
  eq('a trailing magic affix is ignored too',
    api.weaponForAttack({ name: 'Longsword +1' }, weapons).name, 'Longsword');
  eq('weapon names match without case', api.weaponForAttack({ name: 'longsword' }, weapons).name, 'Longsword');
  eq('a weapon named with its magic affix prefers the exact entry',
    api.weaponForAttack({ name: 'Longsword +1' }, [...weapons, { name: 'Longsword +1', dmg: '2d6', dtype: 'Slashing', range: 'Melee', props: [] }]).dmg,
    '2d6');
  eq('an attack that is not a weapon has no weapon', api.weaponForAttack({ name: 'Eldritch Blast' }, weapons), null);

  const plusOne = { id: 'a1', name: '+1 Longsword', bonus: '+5', magic: 1, damage: '1d8+3 slashing' };
  const derivedNow = api.attackDerivation(plusOne, scores, 1, weapons);
  eq('a weapon row derives its bonus from the score and proficiency', derivedNow.bonus, '+5');
  eq('derived damage carries the ability modifier, not the magic bonus', derivedNow.damage, '1d8+3 slashing');
  eq('a higher proficiency raises the derived bonus', api.attackDerivation(plusOne, scores, 5, weapons).bonus, '+6');
  eq('a finesse row derives from the better of Strength and Dexterity',
    api.attackDerivation({ name: 'Rapier' }, { str: 8, dex: 18 }, 1, weapons).bonus, '+6');
  eq('a ranged row derives from Dexterity', api.attackDerivation({ name: 'Longbow' }, scores, 1, weapons).bonus, '+3');

  const raised = { ...scores, str: 18 };
  const synced = api.syncedAttacks([plusOne], { scores, level: 1 }, { scores: raised, level: 1 }, weapons);
  eq('raising a score moves a weapon row that matched it', `${synced[0].bonus} ${synced[0].damage}`, '+6 1d8+4 slashing');
  eq('syncing keeps the row identity and its magic bonus', `${synced[0].id} ${synced[0].magic}`, 'a1 1');
  eq('a hand-typed bonus is never overwritten',
    api.syncedAttacks([{ ...plusOne, bonus: '+9' }], { scores, level: 1 }, { scores: raised, level: 1 }, weapons)[0].bonus, '+9');
  eq('damage typed over by hand also stops the row following',
    api.syncedAttacks([{ ...plusOne, damage: '1d10+3 slashing' }],
      { scores, level: 1 }, { scores: raised, level: 1 }, weapons)[0].damage, '1d10+3 slashing');
  eq('a row with no matching weapon is left alone',
    api.syncedAttacks([{ id: 'x', name: 'Eldritch Blast', bonus: '+7', magic: 0, damage: '1d10 force' }],
      { scores, level: 1 }, { scores: raised, level: 1 }, weapons)[0].bonus, '+7');
  eq('a level-up that raises proficiency moves the row',
    api.syncedAttacks([plusOne], { scores, level: 4 }, { scores, level: 5 }, weapons)[0].bonus, '+6');

  // A weapon the character is not trained with keeps its ability modifier but
  // loses the proficiency bonus, and the sync chip follows that same number.
  const untrained = { ...plusOne, proficient: false, bonus: '+3' };
  eq('a row with no proficiency flag is proficient', api.attackProficient(plusOne), true);
  eq('a row marked non-proficient is not', api.attackProficient(untrained), false);
  eq('a non-proficient row drops the proficiency bonus', api.attackDerivation(untrained, scores, 1, weapons).bonus, '+3');
  eq('non-proficiency never touches the damage', api.attackDerivation(untrained, scores, 1, weapons).damage, '1d8+3 slashing');
  eq('a non-proficient row matching its numbers has no sync chip',
    api.attackDrift(untrained, scores, 1, weapons), null);
  eq('a proficient row carrying the non-proficient bonus shows the chip',
    api.attackDrift({ ...untrained, proficient: true }, scores, 1, weapons).bonus, '+5');
  eq('a non-proficient row follows a score change without gaining proficiency',
    `${api.syncedAttacks([untrained], { scores, level: 1 }, { scores: raised, level: 1 }, weapons)[0].bonus}`,
    '+4');
  eq('a higher proficiency bonus never moves a non-proficient row',
    api.syncedAttacks([untrained], { scores, level: 4 }, { scores, level: 5 }, weapons)[0].bonus, '+3');
  eq('marking a row non-proficient keeps the flag through a sync',
    api.syncedAttacks([untrained], { scores, level: 1 }, { scores: raised, level: 1 }, weapons)[0].proficient, false);
  eq('a non-proficient row is still a weapon row for the chip',
    Boolean(api.attackDrift({ ...untrained, bonus: '+9' }, scores, 1, weapons)), true);

  eq('a row that matches the scores has no sync chip', api.attackDrift(plusOne, scores, 1, weapons), null);
  eq('a stale row reports the numbers it should have',
    `${api.attackDrift(plusOne, raised, 1, weapons).bonus} ${api.attackDrift(plusOne, raised, 1, weapons).damage}`,
    '+6 1d8+4 slashing');
  eq('an attack that is not a weapon never shows a sync chip',
    api.attackDrift({ name: 'Eldritch Blast', bonus: '+7', damage: '1d10 force' }, scores, 1, weapons), null);

  // Attacks per action: Extra Attack and a light weapon's second swing make
  // the row roll one d20 per attack instead of one big one.
  eq('a row with no count makes one attack', api.attackCount({ name: 'Longsword' }), 1);
  eq('a Fighter with Extra Attack makes two', api.attackCount({ count: 2 }), 2);
  eq('a 20th-level Fighter can make four', api.attackCount({ count: 4 }), 4);
  eq('a two-weapon row can count its bonus-action swing', api.attackCount({ count: 2 }), 2);
  eq('count 0 falls back to one attack', api.attackCount({ count: 0 }), 1);
  eq('a negative count falls back to one', api.attackCount({ count: -3 }), 1);
  eq('a count climbs no higher than the maximum',
    api.attackCount({ count: 99 }), api.ATTACKS_PER_ACTION_MAX);
  eq('a fractional count rounds', api.attackCount({ count: 2.6 }), 3);
  eq('a count typed as text parses', api.attackCount({ count: '2' }), 2);
  eq('an unreadable count is one attack', api.attackCount({ count: 'two' }), 1);
  eq('no row at all is one attack', api.attackCount(null), 1);
  eq('a count never reads as a fraction of an attack', api.attackCount({ count: 0.4 }), 1);

  // normalize stores a real count, drops the default, and clamps the rest.
  eq('normalize drops the default count',
    'count' in normalized((s) => { s.attacks = [{ name: 'Longsword', count: 1 }]; }).attacks[0], false);
  eq('normalize keeps a count above one',
    normalized((s) => { s.attacks = [{ name: 'Longsword', count: 3 }]; }).attacks[0].count, 3);
  eq('normalize clamps a huge count',
    normalized((s) => { s.attacks = [{ name: 'Longsword', count: 40 }]; }).attacks[0].count,
    api.ATTACKS_PER_ACTION_MAX);
  eq('normalize turns a zero count into one attack',
    'count' in normalized((s) => { s.attacks = [{ name: 'Longsword', count: 0 }]; }).attacks[0], false);
  eq('normalize rounds a fractional count',
    normalized((s) => { s.attacks = [{ name: 'Longsword', count: 2.6 }]; }).attacks[0].count, 3);
  eq('a stored count leaves the rest of the row alone',
    normalized((s) => {
      s.attacks = [{ name: 'Longsword', bonus: '+5', magic: 1, damage: '1d8+3 slashing', count: 2, proficient: false }];
    }).attacks[0].damage, '1d8+3 slashing');

  eq('the wizard is a d6 with INT and WIS saves', `${api.classBuild('Wizard').die} ${api.classBuild('Wizard').saves.join(',')}`, 'd6 int,wis');
  eq('the rogue picks four skills', api.classBuild('Rogue').choose, 4);
  eq('the bard can pick any skill', api.classBuild('Bard').skills.length, api.SKILLS.length);
  eq('an unknown class falls back to a d10', api.classBuild('Homebrew').die, 'd10');
  eq('only casters get a spell ability', `${Boolean(api.classBuild('Fighter').spellAbility)} ${api.classBuild('Cleric').spellAbility}`, 'false wis');
  eq('a new builder draft spends the whole 27-point budget', api.pointBuySpent(api.abilityScoreList(api.BUILDER_SCORES)), 27);
  eq('a new builder draft is a legal point buy', api.pointBuyValid(api.abilityScoreList(api.BUILDER_SCORES)), true);
  eq('every SRD class has a build entry', api.SKILLS.length > 0 && ['Barbarian', 'Bard', 'Cleric', 'Druid', 'Fighter', 'Monk', 'Paladin', 'Ranger', 'Rogue', 'Sorcerer', 'Warlock', 'Wizard'].every((name) => api.CLASS_BUILD[name] !== undefined), true);

  // Race lists, straight from SRD 5.1 and SRD 5.2.1.
  eq('SRD 5.1 lists nine races', api.srdRaces('2014').length, 9);
  eq('SRD 5.2.1 lists nine species', api.srdRaces('2024').length, 9);
  eq('the 2014 list keeps Half-Elf and Half-Orc',
    ['Half-Elf', 'Half-Orc'].every((name) => api.srdRaces('2014').includes(name)), true);
  eq('the 2024 list has Goliath and Orc instead',
    api.srdRaces('2024').includes('Goliath') && api.srdRaces('2024').includes('Orc'), true);
  eq('Half-Elf is not a 2024 species', api.srdRaces('2024').includes('Half-Elf'), false);
  eq('the seven shared races appear in both lists',
    ['Dragonborn', 'Dwarf', 'Elf', 'Gnome', 'Halfling', 'Human', 'Tiefling']
      .every((name) => api.srdRaces('2014').includes(name) && api.srdRaces('2024').includes(name)), true);
  eq('an unknown edition falls back to the 2014 list', api.srdRaces('bogus').join(), api.srdRaces('2014').join());

  // Each species carries its SRD walking speed, darkvision range and traits.
  eq('2014 dwarves walk 25 feet', api.speciesSpeed('Dwarf', '2014'), 25);
  eq('2024 dwarves walk 30 feet', api.speciesSpeed('Dwarf', '2024'), 30);
  eq('a goliath walks 35 feet', api.speciesSpeed('Goliath', '2024'), 35);
  eq('a halfling walks 5 feet faster in 5.2.1',
    `${api.speciesSpeed('Halfling', '2014')} → ${api.speciesSpeed('Halfling', '2024')}`, '25 → 30');
  eq('species lookup ignores case and padding', api.srdSpecies('  half-orc ', '2014').name, 'Half-Orc');
  eq('a homebrew species has no SRD entry', api.srdSpecies('Tidekin', '2014'), null);
  eq('a blank species has no SRD entry', api.srdSpecies('', '2014'), null);
  eq('an unknown edition falls back to 2014', api.speciesSpeed('Half-Elf', '1999'), 30);
  eq('2014 dwarves see 60 feet in the dark', api.srdSpecies('Dwarf', '2014').darkvision, 60);
  eq('2024 dwarves see 120 feet in the dark', api.srdSpecies('Dwarf', '2024').darkvision, 120);
  eq('a human has no darkvision in either printing',
    [api.srdSpecies('Human', '2014').darkvision, api.srdSpecies('Human', '2024').darkvision].join(), '0,0');
  eq('a 2024 orc sees 120 feet', api.srdSpecies('Orc', '2024').darkvision, 120);
  eq('a 2014 half-orc sees 60 feet', api.srdSpecies('Half-Orc', '2014').darkvision, 60);
  eq('the dwarf trait list names its resilience',
    api.srdSpecies('Dwarf', '2014').traits.map((trait) => trait.name).includes('Dwarven Resilience'), true);
  eq('the 2024 human has Resourceful',
    api.srdSpecies('Human', '2024').traits.map((trait) => trait.name).includes('Resourceful'), true);
  eq('the 2014 human has no named traits', api.srdSpecies('Human', '2014').traits.length, 0);
  eq('every species gives a speed and every trait its text',
    ['2014', '2024'].every((edition) => api.SRD_SPECIES[edition].every((entry) => Number(entry.speed) > 0
      && entry.traits.every((trait) => trait.name && trait.text))), true);
  eq('the species table and the race list agree',
    api.SRD_SPECIES['2024'].map((entry) => entry.name).join(), api.srdRaces('2024').join());
  eq('the stats line reads speed and darkvision',
    api.speciesStatsLine(api.srdSpecies('Dwarf', '2014')), 'Speed 25 ft · Darkvision 60 ft');
  eq('a species without darkvision shows only its speed',
    api.speciesStatsLine(api.srdSpecies('Human', '2014')), 'Speed 30 ft');
  eq('no entry makes no line', api.speciesStatsLine(null), '');
  eq('2014 Stonecunning keeps its double-proficiency clause',
    api.srdSpecies('Dwarf', '2014').traits.find((trait) => trait.name === 'Stonecunning').text
      .endsWith('instead of your normal proficiency bonus.'), true);
  eq('2024 Stonecunning keeps its stone-surface clause',
    api.srdSpecies('Dwarf', '2024').traits.find((trait) => trait.name === 'Stonecunning').text
      .includes('You must be on a stone surface or touching a stone surface'), true);
  eq('the 2024 tiefling carries both printed traits',
    api.srdSpecies('Tiefling', '2024').traits.map((trait) => trait.name).join(','),
    'Fiendish Legacy,Otherworldly Presence');
  eq('every trait text is a finished sentence',
    ['2014', '2024'].every((edition) => api.SRD_SPECIES[edition]
      .every((entry) => entry.traits.every((trait) => /\.$/.test(trait.text)))), true);

  // A feat row names its category and prerequisite, and copies both into its note.
  eq('a feat line names its category and prerequisite',
    api.featMetaLine({ category: 'General', prerequisite: 'Level 4+' }), 'General · Prerequisite: Level 4+');
  eq('an origin feat shows no empty prerequisite',
    api.featMetaLine({ category: 'Origin', prerequisite: '' }), 'Origin');
  eq('a 2014 feat has no category to show',
    api.featMetaLine({ prerequisite: 'Strength 13 or higher' }), 'Prerequisite: Strength 13 or higher');
  eq('no feat makes no line', api.featMetaLine(null), '');
  eq('a copied feat carries category, prerequisite and text',
    api.featNotes({ category: 'Origin', prerequisite: '', desc: 'Benefit.' }), 'Origin · Benefit.');
  eq('a copied 2014 feat carries its prerequisite',
    api.featNotes({ prerequisite: 'Strength 13 or higher', desc: 'Benefit.' }),
    'Prerequisite: Strength 13 or higher · Benefit.');

  // Choosing a species fills Speed while the box still holds what the sheet put there.
  const speedSheet = (speed) => ({ combat: { speed } });
  const untouched = speedSheet(30);
  eq('the default speed follows a new species',
    api.applySpeciesSpeed('Human', 'Dwarf', '2014', '2014', untouched), true);
  eq('the dwarf speed is written', untouched.combat.speed, 25);
  const typed = speedSheet(40);
  eq('a speed typed by the reader is kept',
    api.applySpeciesSpeed('Human', 'Dwarf', '2014', '2014', typed), false);
  eq('and still reads 40', typed.combat.speed, 40);
  const previous = speedSheet(25);
  eq('the previous species speed follows too',
    api.applySpeciesSpeed('Dwarf', 'Elf', '2014', '2014', previous), true);
  eq('the elf speed is written', previous.combat.speed, 30);
  const reprinted = speedSheet(25);
  eq('a printing whose dwarf walks 30 updates the 25',
    api.applySpeciesSpeed('Dwarf', 'Dwarf', '2014', '2024', reprinted), true);
  eq('the 2024 dwarf speed is written', reprinted.combat.speed, 30);
  eq('a homebrew species writes no speed',
    api.applySpeciesSpeed('Human', 'Tidekin', '2014', '2014', speedSheet(30)), false);

  // A subclass renamed between printings is named, not silently dropped.
  const monkRename = api.subclassRename('Monk', 'Way of the Open Hand', '2024');
  eq('the 2014 monk name is recognised on a 2024 sheet',
    `${monkRename.from}|${monkRename.to}`, 'Way of the Open Hand|Warrior of the Open Hand');
  eq('the note names the printing it came from',
    `${monkRename.fromRuleset}|${monkRename.toRuleset}`, '2014|2024');
  eq('the reverse rename works too',
    api.subclassRename('Monk', 'Warrior of the Open Hand', '2014').to, 'Way of the Open Hand');
  eq('the right printing needs no note', api.subclassRename('Monk', 'Warrior of the Open Hand', '2024'), null);
  eq('a homebrew subclass has no rename', api.subclassRename('Fighter', 'Harbour Warden', '2024'), null);
  eq('a blank subclass has no rename', api.subclassRename('Fighter', '', '2024'), null);
  eq('a class with no SRD subclass has no rename', api.subclassRename('Tinker', 'Champion', '2014'), null);
  eq('another class\'s subclass name is not a rename', api.subclassRename('Fighter', 'College of Lore', '2014'), null);

  // Alignment: the nine the 2014 rules print, plus Unaligned.
  eq('alignment lists the nine values plus Unaligned',
    api.SRD_ALIGNMENTS.length, 10);
  eq('the nine run Lawful Good to Chaotic Evil',
    `${api.SRD_ALIGNMENTS[0]} ${api.SRD_ALIGNMENTS[8]}`, 'Lawful Good Chaotic Evil');
  eq('Unaligned is offered for characters with no alignment',
    api.SRD_ALIGNMENTS[9], 'Unaligned');
  eq('every axis appears in the list',
    ['Lawful', 'Neutral', 'Chaotic', 'Good', 'Evil'].every((word) => api.SRD_ALIGNMENTS.join(' ').includes(word)), true);
}

/* ---------------------------------------------------------------- */
/* 9b. One d20 test, and one result per attack                      */
{
  /** A roll function that hands back a fixed sequence of dice. */
  const seq = (...rolls) => {
    let at = 0;
    return () => rolls[at++];
  };

  const normal = api.d20Test(4, 0, 'normal', seq(11), 'check');
  eq('a normal test rolls one die', normal.dice.join(), '11');
  eq('a normal test keeps the only die', normal.kept, 0);
  eq('the total adds the modifier', normal.total, 15);
  eq('an ordinary roll has no note', normal.note, '');
  eq('a natural 20 is noted on a check', api.d20Test(4, 0, 'normal', seq(20), 'check').note, 'natural 20');
  eq('a natural 20 on an attack is a critical hit',
    api.d20Test(4, 0, 'normal', seq(20), 'attack').note, 'natural 20 — critical hit');
  eq('a natural 1 is noted', api.d20Test(4, 0, 'normal', seq(1), 'attack').note, 'natural 1');
  eq('exhaustion comes off the total', api.d20Test(4, -4, 'normal', seq(11), 'attack').total, 11);
  eq('a natural 20 still takes the exhaustion penalty',
    api.d20Test(4, -4, 'normal', seq(20), 'attack').total, 20);

  const advantage = api.d20Test(4, 0, 'advantage', seq(7, 15), 'check');
  eq('advantage rolls two dice', advantage.dice.join(), '7,15');
  eq('advantage keeps the higher die', advantage.dice[advantage.kept], 15);
  eq('advantage totals the kept die', advantage.total, 19);
  const disadvantage = api.d20Test(4, 0, 'disadvantage', seq(7, 15), 'check');
  eq('disadvantage keeps the lower die', disadvantage.dice[disadvantage.kept], 7);
  eq('disadvantage totals the kept die', disadvantage.total, 11);
  eq('a kept natural 20 crits with advantage',
    api.d20Test(4, 0, 'advantage', seq(20, 3), 'attack').note, 'natural 20 — critical hit');
  eq('the discarded die never decides the crit',
    api.d20Test(4, 0, 'disadvantage', seq(3, 20), 'attack').note, '');

  // The dice are asked for exactly as often as they are needed.
  let calls = 0;
  api.d20Test(0, 0, 'normal', () => { calls += 1; return 10; }, 'check');
  eq('a normal test rolls once', calls, 1);
  calls = 0;
  api.d20Test(0, 0, 'advantage', () => { calls += 1; return 10; }, 'check');
  eq('an advantage test rolls twice', calls, 2);

  // Extra Attack is one d20 test per attack, not one bigger roll.
  const two = api.attackRolls(2, 4, 0, 'normal', seq(20, 3));
  eq('two attacks give two results', two.length, 2);
  eq('each attack totals its own die', two.map((result) => result.total).join(), '24,7');
  eq('each attack carries its own crit note',
    two.map((result) => result.note).join('|'), 'natural 20 — critical hit|');
  eq('a single attack is the default', api.attackRolls(1, 4, 0, 'normal', seq(10)).length, 1);
  eq('a count of zero is still one attack', api.attackRolls(0, 4, 0, 'normal', seq(10)).length, 1);
  eq('a count above the maximum is clamped',
    api.attackRolls(99, 4, 0, 'normal', seq(10)).length, api.ATTACKS_PER_ACTION_MAX);
  eq('a fractional count rounds', api.attackRolls(2.6, 4, 0, 'normal', seq(10)).length, 3);
  let pairs = 0;
  api.attackRolls(2, 4, 0, 'advantage', () => { pairs += 1; return 10; });
  eq('two attacks with advantage roll four dice', pairs, 4);
  const mixed = api.attackRolls(2, 4, -2, 'disadvantage', seq(7, 15, 20, 3));
  eq('every attack takes the exhaustion penalty', mixed.map((result) => result.total).join(), '9,5');
  eq('every attack keeps the worse die', mixed.map((result) => result.dice[result.kept]).join(), '7,3');
}

/* 9c. Timed effects count their rounds down                        */
{
  eq('rounds are kept as written', api.effectRounds(3), 3);
  eq('zero rounds is a legal, expired value', api.effectRounds(0), 0);
  eq('negatives clamp to expired', api.effectRounds(-4), 0);
  eq('a fraction rounds', api.effectRounds(2.6), 3);
  eq('a missing count falls back to a minute', api.effectRounds(undefined), api.EFFECT_ROUNDS_DEFAULT);
  eq('an empty count falls back to a minute', api.effectRounds(''), api.EFFECT_ROUNDS_DEFAULT);
  eq('a count written as text parses', api.effectRounds('12'), 12);
  eq('an unreadable count falls back to a minute', api.effectRounds('soon'), api.EFFECT_ROUNDS_DEFAULT);
  eq('a huge count clamps', api.effectRounds(5000), api.EFFECT_ROUNDS_MAX);

  eq('a fresh effect is running', api.effectExpired({ rounds: 1 }), false);
  eq('an effect at zero has expired', api.effectExpired({ rounds: 0 }), true);
  eq('an effect with no count reads as a minute', api.effectExpired({}), false);
  eq('a missing effect is not expired', api.effectExpired(null), false);

  const before = [{ id: 'a', name: 'Bless', rounds: 3 }, { id: 'b', name: 'Rage', rounds: 0 }];
  const after = api.tickEffects(before);
  eq('a round takes one off each running effect', after.map((effect) => effect.rounds).join(), '2,0');
  eq('the list it was handed is left alone', before.map((effect) => effect.rounds).join(), '3,0');
  eq('effects keep their identity and name', `${after[0].id} ${after[0].name}`, 'a Bless');
  eq('expired effects stop at zero', api.tickEffects([{ rounds: 0 }])[0].rounds, 0);
  eq('an effect with no count starts from a minute',
    api.tickEffects([{}])[0].rounds, api.EFFECT_ROUNDS_DEFAULT - 1);
  eq('an empty list ticks to nothing', api.tickEffects([]).length, 0);
  eq('a missing list ticks to nothing', api.tickEffects(null).length, 0);

  // normalize keeps the rows a save can hold and clamps the rest.
  eq('effects default to an empty list', JSON.stringify(normalized(() => {}).effects), '[]');
  const kept = normalized((s) => {
    s.effects = [{ name: ' Bless ', rounds: 4 }, { name: '' }, { name: 'Rage', rounds: -2 }, 'Bardic Inspiration'];
  });
  eq('named effects survive, trimmed',
    kept.effects.map((effect) => effect.name).join(), 'Bless,Rage,Bardic Inspiration');
  eq('rounds are clamped on load', kept.effects.map((effect) => effect.rounds).join(), '4,0,10');
  ok('an effect without an id gets one',
    kept.effects.every((effect) => typeof effect.id === 'string' && effect.id.length > 0));
  eq('the list is capped', normalized((s) => {
    s.effects = Array.from({ length: api.EFFECTS_LIMIT + 5 }, (_, index) => ({ name: `Effect ${index}`, rounds: 2 }));
  }).effects.length, api.EFFECTS_LIMIT);
}

/* 9c-b. Companions keep their own hit points                        */
{
  eq('a missing maximum falls back to one', api.companionHpMax(undefined), 1);
  eq('a maximum of zero is kept', api.companionHpMax(0), 0);
  eq('a negative maximum clamps to zero', api.companionHpMax(-4), 0);
  eq('a fractional maximum rounds', api.companionHpMax(6.6), 7);
  eq('a huge maximum clamps', api.companionHpMax(5000), 999);

  const owl = { hpMax: 3, hpCur: 3 };
  eq('damage comes off a companion', api.companionDamage(owl, 2).hpCur, 1);
  eq('damage reports what was taken', api.companionDamage(owl, 2).taken, 2);
  eq('damage stops at zero', api.companionDamage(owl, 50).hpCur, 0);
  eq('a friend only takes what it had', api.companionDamage(owl, 50).taken, 3);
  eq('zero hit points reads as down', api.companionDamage(owl, 3).down, true);
  eq('a companion above zero is not down', api.companionDamage(owl, 1).down, false);
  eq('the companion it was handed is left alone', owl.hpCur, 3);
  eq('negative damage is ignored', api.companionDamage(owl, -3).hpCur, 3);
  eq('a missing companion takes nothing', api.companionDamage(null, 4).taken, 0);
  eq('hit points above the maximum are read down first',
    api.companionDamage({ hpMax: 5, hpCur: 9 }, 1).taken, 1);

  eq('healing stops at the maximum', api.companionHeal({ hpMax: 5, hpCur: 4 }, 10).hpCur, 5);
  eq('healing reports what it gave back', api.companionHeal({ hpMax: 5, hpCur: 4 }, 10).healed, 1);
  eq('a full companion is given nothing', api.companionHeal({ hpMax: 5, hpCur: 5 }, 2).healed, 0);
  eq('a fraction of healing rounds up', api.companionHeal({ hpMax: 5, hpCur: 1 }, 2.6).hpCur, 4);
  eq('healing a missing row gives nothing', api.companionHeal(null, 2).healed, 0);

  // normalize keeps the row a save can hold and clamps the rest.
  eq('companions default to an empty list', JSON.stringify(normalized(() => {}).companions), '[]');
  const kept = normalized((s) => {
    s.companions = [
      { name: ' Find Familiar ', ac: 13, hpMax: 3, hpCur: 1, attack: ' +4, 1d4+2', notes: ' Owl ' },
      { name: '' },
      { name: 'Raven', ac: 99, hpMax: -2, hpCur: 8 },
      'Wolf',
    ];
  });
  eq('the named companions survive', kept.companions.map((companion) => companion.name).join(), 'Find Familiar,Raven,Wolf');
  eq('the stat block is kept as written',
    `${kept.companions[0].ac} ${kept.companions[0].hpMax} ${kept.companions[0].hpCur} ${kept.companions[0].attack} ${kept.companions[0].notes}`,
    '13 3 1 +4, 1d4+2 Owl');
  eq('an emptied name drops the row', kept.companions.length, 3);
  eq('armour class over the cap clamps', kept.companions[1].ac, 40);
  eq('a negative maximum clamps to zero', kept.companions[1].hpMax, 0);
  eq('hit points above the maximum clamp down', kept.companions[1].hpCur, 0);
  eq('a bare name becomes a full row', `${kept.companions[2].ac} ${kept.companions[2].hpMax}`, '10 1');
  ok('every companion gets an id',
    kept.companions.every((companion) => typeof companion.id === 'string' && companion.id.length > 0));
  eq('the list is capped', normalized((s) => {
    s.companions = Array.from({ length: api.COMPANIONS_LIMIT + 3 }, (_, index) => ({ name: `Companion ${index}` }));
  }).companions.length, api.COMPANIONS_LIMIT);
  eq('normalize is still idempotent with companions',
    JSON.stringify(api.normalize(kept).companions), JSON.stringify(kept.companions));
}

/* 9c-c. Priced spell components come out of the pack                */
{
  eq('SRD 5.1 prices 54 spells', Object.keys(api.VALUED_COMPONENTS[2014]).length, 54);
  eq('SRD 5.2.1 prices 59 spells', Object.keys(api.VALUED_COMPONENTS[2024]).length, 59);

  // Every priced spell is a spell the bundle carries, in that edition.
  for (const edition of ['2014', '2024']) {
    const names = bundledSpellNames(edition === '2014' ? 'srd-2014.js' : 'srd-2024.js', edition);
    const unknown = Object.keys(api.VALUED_COMPONENTS[edition]).filter((spell) => !names.includes(spell));
    eq(`every ${edition} priced spell is in the bundled data`, unknown.join(), '');
  }
  const badRows = [];
  for (const edition of ['2014', '2024']) {
    Object.entries(api.VALUED_COMPONENTS[edition]).forEach(([spell, components]) => {
      if (!Array.isArray(components) || !components.length) badRows.push(`${edition} ${spell}: no components`);
      (components || []).forEach((component) => {
        if (!component.item || !component.cost) badRows.push(`${edition} ${spell}: incomplete component`);
        if (!/\d/.test(String(component.cost || ''))) badRows.push(`${edition} ${spell}: cost without a price`);
        if (component.consumed !== undefined && typeof component.consumed !== 'boolean') {
          badRows.push(`${edition} ${spell}: consumed is not a boolean`);
        }
      });
    });
  }
  eq('every priced component has an item, a price and a spend flag', badRows.join(), '');

  eq('a spell name finds its components without case', api.spellComponents('revivify', 2014).length, 1);
  eq('the printed cost is carried', api.spellComponents('Revivify', 2024)[0].cost, '300 gp');
  eq('a spell with no priced component is empty', api.spellComponents('Fireball', 2014).length, 0);
  eq('an unknown spell is empty', api.spellComponents('Homebrew Blast', 2014).length, 0);
  eq('a missing name is empty', api.spellComponents('', 2014).length, 0);
  eq('an unknown edition reads as SRD 5.1', api.spellComponents('Revivify', 1999).length, 1);

  // The editions differ where the printed components do.
  eq('5.2.1 Bless prices a holy symbol', api.spellComponents('Bless', 2024)[0].item, 'holy symbol');
  eq('5.1 Bless prices nothing', api.spellComponents('Bless', 2014).length, 0);
  eq('5.2.1 prices the copper piece of detect thoughts', api.spellComponents('Detect Thoughts', 2024)[0].cost, '1 cp');
  eq('5.1 prices the same copper piece', api.spellComponents('Detect Thoughts', 2014)[0].cost, '1 cp');
  eq('5.1 Forcecage keeps its ruby dust', api.spellComponents('Forcecage', 2014)[0].consumed, undefined);
  eq('5.2.1 Forcecage spends its ruby dust', api.spellComponents('Forcecage', 2024)[0].consumed, true);

  // Read off the printed stat block: the item, the price and the consume word.
  eq('5.1 forbiddance names the powdered ruby it prints',
    api.spellComponents('Forbiddance', 2014)[0].item, 'powdered ruby');
  eq('5.1 glyph of warding names the powdered diamond it prints',
    api.spellComponents('Glyph of Warding', 2014)[0].item, 'powdered diamond');
  eq('5.2.1 glyph of warding names the powdered diamond it prints',
    api.spellComponents('Glyph of Warding', 2024)[0].item, 'powdered diamond');
  eq('5.1 create undead does not spend its onyx',
    api.spellComponents('Create Undead', 2014)[0].consumed, undefined);
  eq('5.2.1 create undead does not spend its onyx',
    api.spellComponents('Create Undead', 2024)[0].consumed, undefined);
  eq('5.1 detect thoughts prices its copper piece',
    `${api.spellComponents('Detect Thoughts', 2014)[0].item} ${api.spellComponents('Detect Thoughts', 2014)[0].cost}`,
    'copper piece 1 cp');
  eq('5.1 gentle repose prices two copper pieces and keeps them',
    `${api.spellComponents('Gentle Repose', 2014)[0].cost} ${api.spellComponents('Gentle Repose', 2014)[0].consumed}`,
    '2 cp undefined');
  eq('5.2.1 gentle repose spends its two copper pieces',
    api.spellComponents('Gentle Repose', 2024)[0].consumed, true);

  const inventory = [
    { id: 'i1', name: 'Diamond (300 gp)', qty: 2, weight: 0 },
    { id: 'i2', name: 'Pearl', qty: 1, weight: 0 },
    { id: 'i3', name: 'Ruby dust', qty: 0, weight: 0 },
  ];
  eq('a row pays for the component it names', api.componentRow(inventory, 'diamond').id, 'i1');
  eq('the component word is matched without case', api.componentRow(inventory, 'PEARL').id, 'i2');
  eq('a row at zero is not stock', api.componentRow(inventory, 'ruby dust'), null);
  eq('a missing row is null', api.componentRow(inventory, 'incense'), null);
  eq('an empty component matches nothing', api.componentRow(inventory, '  '), null);
  eq('no inventory matches nothing', api.componentRow(null, 'diamond'), null);
  eq('every word of the component must appear', api.componentRow([{ name: 'Jade', qty: 1 }], 'jade dust'), null);
  eq('a component reads back with its price',
    api.componentText({ item: 'diamond', cost: '300 gp' }), 'diamond worth 300 gp');

  const pack = {
    inventory: [
      { id: 'd', name: 'Diamond', qty: 2 },
      { id: 'p', name: 'Pearl (100 gp)', qty: 1 },
    ],
  };
  eq('a consumed component is reported spent',
    api.spendComponents(pack, 'Revivify', 2014).join(), 'diamond worth 300 gp spent');
  eq('it comes off the pack', pack.inventory[0].qty, 1);
  eq('a focus is named but not spent',
    api.spendComponents(pack, 'Identify', 2014).join(), 'pearl worth 100 gp in the pack');
  eq('the pearl stays in the pack', pack.inventory[1].qty, 1);
  eq('a missing component is named with its price',
    api.spendComponents(pack, "Heroes' Feast", 2014).join(), 'missing gem-encrusted bowl worth 1,000 gp');
  eq('a spell with no priced component changes nothing',
    api.spendComponents(pack, 'Fireball', 2014).length, 0);

  const last = { inventory: [{ name: 'Diamond', qty: 1 }] };
  eq('spending the last one says so',
    api.spendComponents(last, 'Revivify', 2014)[0], 'diamond worth 300 gp spent, none left');
  eq('the spent row stays on the sheet at zero', last.inventory[0].qty, 0);
  eq('a row at zero cannot pay twice',
    api.spendComponents(last, 'Raise Dead', 2014)[0], 'missing diamond worth 500 gp');

  const kit = { inventory: [{ name: 'Chest', qty: 1 }, { name: 'Replica of the chest', qty: 1 }] };
  eq('a spell with two components names both',
    api.spendComponents(kit, 'Secret Chest', 2014).length, 2);
  eq('a focus among two is not spent', kit.inventory[0].qty, 1);

  const glyphPack = { inventory: [{ name: 'Powdered diamond (200 gp)', qty: 1 }] };
  eq('the printed powdered diamond pays for glyph of warding',
    api.spendComponents(glyphPack, 'Glyph of Warding', 2014).join(), 'powdered diamond worth 200 gp spent, none left');
  const onyxPack = { inventory: [{ name: 'Black onyx (150 gp)', qty: 1 }] };
  eq('create undead names its onyx but keeps it',
    api.spendComponents(onyxPack, 'Create Undead', 2014).join(), 'black onyx worth 150 gp in the pack');
  eq('the onyx stays for the next corpse', onyxPack.inventory[0].qty, 1);
  const copperPack = { inventory: [{ name: 'Copper piece', qty: 3 }] };
  eq('5.1 detect thoughts names its held copper piece',
    api.spendComponents(copperPack, 'Detect Thoughts', 2014).join(), 'copper piece worth 1 cp in the pack');
  const piecesPack = { inventory: [{ name: 'Copper pieces', qty: 2 }] };
  eq('5.2.1 gentle repose spends two copper pieces',
    api.spendComponents(piecesPack, 'Gentle Repose', 2024).join(), 'copper pieces worth 2 cp spent');
  eq('one of the two copper pieces is spent', piecesPack.inventory[0].qty, 1);

  eq('a sheet with no pack names the component missing',
    api.spendComponents({}, 'Revivify', 2014).join(), 'missing diamond worth 300 gp');
  eq('a missing sheet does not throw', api.spendComponents(null, 'Revivify', 2014).length, 1);
}

/* 9d. What a row shows about the weapon or spell it names              */
{
  const longsword = {
    name: 'Longsword', category: 'Martial Melee', dmg: '1d8', dtype: 'Slashing',
    props: ['Versatile'], versatile: '1d10', rangeNormal: 5,
  };
  const longbow = {
    name: 'Longbow', props: ['Ammunition', 'Heavy', 'Two-Handed'], rangeNormal: 150, rangeLong: 600,
  };
  const dagger = { name: 'Dagger', props: ['Finesse', 'Light', 'Thrown', 'Monk'], throw: '20/60' };

  eq('a versatile weapon names its bigger die', api.weaponPropertyLine(longsword), 'Versatile (1d10)');
  eq('an ammunition weapon carries its range', api.weaponPropertyLine(longbow),
    'Ammunition (150/600 ft) · Heavy · Two-Handed');
  eq('a thrown weapon carries its range and drops the dataset-only Monk tag',
    api.weaponPropertyLine(dagger), 'Finesse · Light · Thrown (20/60 ft)');
  eq('a mastery is named last', api.weaponPropertyLine({ props: ['Light'], mastery: 'Nick' }), 'Light · Nick mastery');
  eq('a weapon with no properties has no line', api.weaponPropertyLine({ name: 'Net', props: [] }), '');
  eq('an empty property is skipped', api.weaponPropertyLine({ props: ['', 'Finesse'] }), 'Finesse');
  eq('a missing weapon has no line', api.weaponPropertyLine(null), '');
  eq('a property list of the wrong shape is ignored', api.weaponPropertyLine({ props: 'Versatile' }), '');

  const bless = {
    name: 'Bless', level: 1, school: 'Enchantment', time: '1 action', range: '30 feet', comp: 'VSM',
    duration: 'Up to 1 minute', concentration: true, ritual: false,
  };
  eq('a spell line reads like the stat block', api.spellStatLine(bless),
    'Enchantment · 1 action · 30 feet · V, S, M · Up to 1 minute (concentration)');
  eq('a ritual is called out', api.spellStatLine({
    school: 'Abjuration', time: '1 minute', range: '30 feet', comp: 'VSM', duration: '8 hours', ritual: true,
  }), 'Abjuration · 1 minute · 30 feet · V, S, M · 8 hours · ritual');
  eq('components expand to initials', api.spellStatLine({ comp: 'VS' }), 'V, S');
  eq('a comma-separated component list reads the same', api.spellStatLine({ comp: 'V, S' }), 'V, S');
  eq('a spell with no components leaves them out', api.spellStatLine({ school: 'Divination', comp: '' }), 'Divination');
  eq('any other component letter is dropped', api.spellStatLine({ comp: 'VSMX' }), 'V, S, M');
  // No SRD spell carries material text today, but a regenerated dataset could.
  eq('material text after the initials is not read as components',
    api.spellStatLine({ comp: 'SM (a pinch of sand)' }), 'S, M');
  eq('a material description full of S and M letters is still ignored',
    api.spellStatLine({ comp: 'VSM (a small piece of string)' }), 'V, S, M');
  eq('a spell with only material text has no component initials',
    api.spellStatLine({ school: 'Abjuration', comp: '(a bit of fleece)' }), 'Abjuration');
  eq('a missing spell has no line', api.spellStatLine(null), '');

  // A spell row can roll the formula the SRD prints, and a spell attack only
  // where the text says the spell makes one.
  eq('a printed formula is read from the data', api.spellDamageFormula({ dice: '8d6' }), '8d6');
  eq('a formula with a modifier is kept whole', api.spellDamageFormula({ dice: '1d10 + 2' }), '1d10+2');
  eq('a bare d20 formula is accepted', api.spellDamageFormula({ dice: 'd20' }), 'd20');
  eq('a spell with no formula has nothing to roll', api.spellDamageFormula({ dice: '' }), '');
  eq('text posing as a formula is not rolled', api.spellDamageFormula({ dice: 'see the spell text' }), '');
  eq('a missing spell has no formula', api.spellDamageFormula(null), '');

  // A cantrip rolls the die its level grants; a levelled spell does not scale.
  const fireBolt51 = {
    name: 'Fire Bolt', level: 0, dice: '1d10',
    desc: "This spell's damage increases by 1d10 when you reach 5th level (2d10), 11th level (3d10), and 17th level (4d10).",
  };
  const fireBolt52 = {
    name: 'Fire Bolt', level: 0, dice: '1d10',
    desc: 'The damage increases by 1d10 when you reach levels 5 (2d10), 11 (3d10), and 17 (4d10).',
  };
  const beams = {
    name: 'Eldritch Blast', level: 0, dice: '1d10',
    desc: 'The spell creates more than one beam when you reach higher levels: two beams at 5th level, three beams at 11th level, and four beams at 17th level.',
  };
  for (const [at, formula] of [[1, '1d10'], [4, '1d10'], [5, '2d10'], [10, '2d10'], [11, '3d10'], [16, '3d10'], [17, '4d10'], [20, '4d10']]) {
    eq(`a 5.1 cantrip at level ${at} rolls ${formula}`, api.cantripDamage(fireBolt51, at), formula);
    eq(`a 5.2.1 cantrip at level ${at} rolls ${formula}`, api.cantripDamage(fireBolt52, at), formula);
  }
  eq('a cantrip that adds beams keeps its printed die', api.cantripDamage(beams, 17), '1d10');
  eq('a levelled spell is not scaled by a cantrip step',
    api.cantripDamage({ level: 3, dice: '8d6', desc: 'At 5th level (9d6) it burns hotter.' }, 17), '8d6');
  eq('a cantrip with no printed formula stays empty', api.cantripDamage({ level: 0, desc: '' }, 17), '');
  eq('an out-of-range level is clamped to the printed steps', api.cantripDamage(fireBolt51, 99), '4d10');
  eq('the row rolls the scaled cantrip formula', api.spellRollFormula(fireBolt51, 11), '3d10');
  eq('the row rolls a levelled spell as printed', api.spellRollFormula({ level: 2, dice: '2d6' }, 11), '2d6');

  // Upcasting: the printed step is the only thing that scales the formula.
  const fireball51 = {
    name: 'Fireball', level: 3, dice: '8d6',
    desc: 'When you cast this spell using a spell slot of 4th level or higher, the damage increases by 1d6 for each slot level above 3rd.',
  };
  const fireball52 = {
    name: 'Fireball', level: 3, dice: '8d6',
    desc: 'The damage increases by 1d6 for each spell slot level above 3.',
  };
  const healingWord = {
    name: 'Healing Word', level: 1, dice: '1d4',
    desc: 'When you cast this spell using a spell slot of 2nd level or higher, the healing increases by 1d4 for each slot level above 1st.',
  };
  eq('the 5.1 upcast step is read', api.upcastStep(fireball51), '1d6');
  eq('the 5.2.1 upcast step is read', api.upcastStep(fireball52), '1d6');
  eq('a healing spell carries its own step', api.upcastStep(healingWord), '1d4');
  eq('a spell with no step in its text has none', api.upcastStep({ desc: 'The spell creates one more dart.' }), '');
  eq('a missing spell has no step', api.upcastStep(null), '');
  // The SRD names the part that grows, words the verb in the plural, or counts
  // two slot levels per step. The bundled spells are patched from the SRD text,
  // so all three wordings have to read.
  const glyph = {
    name: 'Glyph of Warding', level: 3, dice: '5d8',
    desc: 'When you cast this spell using a spell slot of 4th level or higher, the damage of an explosive runes glyph increases by 1d8 for each slot level above 3rd.',
  };
  eq('a step that names the part that grows is read', api.upcastStep(glyph), '1d8');
  eq('a glyph in a 4th-level slot rolls 6d8', api.upcastFormula(glyph, 4), '6d8');
  const thorns = {
    name: 'Wall of Thorns', level: 6, dice: '7d8',
    desc: 'When you cast this spell using a spell slot of 7th level or higher, both types of damage increase by 1d8 for each slot level above 6th.',
  };
  eq('the plural "increase by" is read', api.upcastStep(thorns), '1d8');
  eq('a wall of thorns in a 7th-level slot rolls 8d8', api.upcastFormula(thorns, 7), '8d8');
  const arcaneHand = {
    name: 'Arcane Hand', level: 5, dice: '4d8',
    desc: 'When you cast this spell using a spell slot of 6th level or higher, the damage from the clenched fist option increases by 2d8 and the damage from the grasping hand increases by 2d6 for each slot level above 5th.',
  };
  eq('the first step named is the one read', api.upcastStep(arcaneHand), '2d8');
  eq('the clenched fist in a 6th-level slot rolls 6d8', api.upcastFormula(arcaneHand, 6), '6d8');
  const wallOfIce = {
    name: 'Wall of Ice', level: 6, dice: '10d6',
    desc: 'When you cast this spell using a spell slot of 7th level or higher, the damage the wall deals when it appears increases by 2d6, and the damage from passing through the sheet of frigid air increases by 1d6, for each slot level above 6th.',
  };
  eq('the step that matches the wall keeps its own dice', api.upcastStep(wallOfIce), '2d6');
  const flameBlade = {
    name: 'Flame Blade', level: 2, dice: '3d6',
    desc: 'When you cast this spell using a spell slot of 4th level or higher, the damage increases by 1d6 for every two slot levels above 2nd.',
  };
  eq('a step worth two slot levels is read', api.upcastStep(flameBlade), '1d6');
  eq('that step covers two slot levels', api.upcastInterval(flameBlade), 2);
  eq('ordinary steps cover every level', api.upcastInterval(fireball51), 1);
  eq('a missing spell has no interval', api.upcastInterval(null), 1);
  eq('a 3rd-level slot adds no half step', api.upcastFormula(flameBlade, 3), '3d6');
  eq('a 4th-level slot adds one step', api.upcastFormula(flameBlade, 4), '4d6');
  eq('a 5th-level slot adds no second step', api.upcastFormula(flameBlade, 5), '4d6');
  eq('a 6th-level slot adds the second step', api.upcastFormula(flameBlade, 6), '5d6');
  eq('a 5.1 fireball in a 5th-level slot rolls 10d6', api.upcastFormula(fireball51, 5), '10d6');
  eq('a 5.2.1 fireball in a 5th-level slot rolls 10d6', api.upcastFormula(fireball52, 5), '10d6');
  eq('a slot at the spell\'s own level adds nothing', api.upcastFormula(fireball51, 3), '8d6');
  eq('a lower slot never takes dice away', api.upcastFormula(fireball51, 1), '8d6');
  eq('the extra steps stop at nine', api.upcastFormula(fireball51, 99), '17d6');
  eq('a healing spell scales its own die', api.upcastFormula(healingWord, 3), '3d4');
  eq('a spell with no printed step stays as printed',
    api.upcastFormula({ level: 1, dice: '3d4 + 3', desc: 'The spell creates one more dart.' }, 5), '3d4+3');
  eq('a flat modifier survives the scaling',
    api.upcastFormula({ level: 1, dice: '2d6+3', desc: 'The damage increases by 1d6 for each slot level above 1st.' }, 2), '3d6+3');
  eq('a step on a die the formula does not roll is added as its own term',
    api.upcastFormula({ level: 1, dice: '2d8', desc: 'The damage increases by 1d6 for each slot level above 1st.' }, 3), '2d8+2d6');
  eq('a formula can print more than one term', api.spellDamageFormula({ dice: '1d10+2d6' }), '1d10+2d6');
  eq('a flat modifier after two dice terms is kept', api.spellDamageFormula({ dice: '1d10 + 2d6 + 3' }), '1d10+2d6+3');
  // 5.2.1 ice knife: 1d10 piercing on a hit, 2d6 cold from the shard, and a 1d6
  // cold step. The step raises the cold, not the piercing, so the term it names
  // is the one that grows.
  const iceKnife = {
    name: 'Ice Knife', level: 1, dice: '1d10+2d6',
    desc: 'On a hit, the target takes 1d10 Piercing damage. The target and each creature within 5 feet of it must succeed on a Dexterity saving throw or take 2d6 Cold damage. The Cold damage increases by 1d6 for each spell slot level above 1.',
  };
  eq('the ice knife row rolls both printed terms', api.upcastFormula(iceKnife, 1), '1d10+2d6');
  eq('a 2nd-level ice knife rolls one more d6 of cold', api.upcastFormula(iceKnife, 2), '1d10+3d6');
  eq('a 9th-level ice knife rolls ten d6 of cold', api.upcastFormula(iceKnife, 9), '1d10+10d6');
  eq('the step grows the term it names, not the first one', api.upcastStep(iceKnife), '1d6');
  // A paragraph the sheet cannot roll is text only, and the cast says so: the
  // damage and healing steps are applied by `dmg`, everything else is applied by
  // hand from the printed text.
  const aid = {
    name: 'Aid', level: 2,
    desc: 'A target\'s hit points increase by 5 for the duration. Higher levels: When you cast this spell using a spell slot of 3rd level or higher, a target\'s hit points increase by an additional 5 for each slot level above 2nd.',
  };
  const magicWeapon = {
    name: 'Magic Weapon', level: 2,
    desc: 'The weapon becomes magical. Higher levels: When you cast this spell using a spell slot of 4th level or higher, the bonus increases to +2. When you use a spell slot of 6th level or higher, the bonus increases to +3.',
  };
  const animateObjects = {
    name: 'Animate Objects', level: 5, dice: '1d4',
    desc: 'Objects come to life at your command. Higher levels: If you cast this spell using a spell slot of 6th level or higher, you can animate two additional objects for each slot level above 5th.',
  };
  eq('a paragraph that adds hit points is text only', api.upcastIsTextOnly(aid), true);
  eq('a paragraph that raises a bonus is text only', api.upcastIsTextOnly(magicWeapon), true);
  eq('a paragraph beside a printed damage formula is still text only', api.upcastIsTextOnly(animateObjects), true);
  eq('a rolled damage step is not text only', api.upcastIsTextOnly(fireball51), false);
  eq('a rolled healing step is not text only', api.upcastIsTextOnly(healingWord), false);
  eq('a spell with no higher-level paragraph is not text only', api.upcastIsTextOnly({ level: 1, dice: '1d8', desc: 'A beam of light.' }), false);
  eq('a missing spell is not text only', api.upcastIsTextOnly(null), false);
  eq('a ranged spell attack is an attack roll',
    api.spellIsAttack({ desc: 'Make a ranged spell attack against the target.' }), true);
  eq('a melee spell attack is an attack roll',
    api.spellIsAttack({ desc: 'Make a melee spell attack against a creature you can reach.' }), true);
  eq('a saving-throw spell is not an attack roll',
    api.spellIsAttack({ desc: 'Each creature must make a Dexterity saving throw.' }), false);
  eq('a spell with no text is not an attack roll', api.spellIsAttack(null), false);
  eq('a levelled ritual spends no slot', api.castAsRitual(3, { ritual: true }), true);
  eq('a cantrip is not a ritual to skip a slot for', api.castAsRitual(0, { ritual: true }), false);
  eq('an ordinary spell still spends a slot', api.castAsRitual(2, { ritual: false }), false);
  eq('a hand-typed spell has nothing to cast as a ritual', api.castAsRitual(2, null), false);

  eq('spending one takes one off', api.changeQty(20, -1), 19);
  eq('a quantity never goes below zero', api.changeQty(0, -1), 0);
  eq('a quantity can be handed back', api.changeQty(1, 1), 2);
  eq('a fractional quantity is kept', api.changeQty(2.5, 1), 3.5);
  eq('a text quantity parses', api.changeQty('3', '-1'), 2);
  eq('an unreadable step is no change', api.changeQty(4, 'soon'), 4);
  eq('an empty quantity counts as none', api.changeQty('', -1), 0);
}

/* 10. Death saves and the 0 HP state                                */
/* ---------------------------------------------------------------- */

{
  const dying = (extra = {}) => ({ combat: { curHp: 0, ...extra } });

  eq('above 0 HP the character is steady',
    api.lifeState({ curHp: 3, deathSaves: { successes: 2, failures: 2 } }), 'steady');
  eq('0 HP with no pips is dying', api.lifeState(dying().combat), 'dying');
  eq('three successes make the character stable',
    api.lifeState({ curHp: 0, deathSaves: { successes: 3, failures: 1 } }), 'stable');
  eq('three failures kill',
    api.lifeState({ curHp: 0, deathSaves: { successes: 3, failures: 3 } }), 'dead');
  eq('a missing combat block is not a crash', api.lifeState(null), 'dying');

  const sheet = dying();
  eq('a 10 succeeds', api.recordDeathSave(sheet, 10, 10).outcome, 'success');
  eq('the success is written', sheet.combat.deathSaves.successes, 1);
  eq('a 9 fails', api.recordDeathSave(sheet, 9, 9).outcome, 'failure');
  eq('the failure is written', sheet.combat.deathSaves.failures, 1);
  eq('a natural 1 costs two failures',
    [api.recordDeathSave(sheet, 1, 1).outcome, sheet.combat.deathSaves.failures].join(','), 'failure,3');
  eq('the third failure is death', api.lifeState(sheet.combat), 'dead');
  api.recordDeathSave(sheet, 5, 5);
  eq('failures stay capped at three', sheet.combat.deathSaves.failures, 3);

  const saved = dying({ deathSaves: { successes: 2, failures: 1 } });
  const revived = api.recordDeathSave(saved, 20, 20);
  eq('a natural 20 revives', revived.outcome, 'revived');
  eq('the revived character has 1 HP', saved.combat.curHp, 1);
  eq('reviving clears both counts',
    `${saved.combat.deathSaves.successes}:${saved.combat.deathSaves.failures}`, '0:0');
  eq('the state after a natural 20 is steady', revived.state, 'steady');

  const exhausted = dying();
  eq('2024 exhaustion can turn a 10 into a failure',
    [api.recordDeathSave(exhausted, 10, 8).outcome, exhausted.combat.deathSaves.failures].join(','), 'failure,1');

  const stableSheet = dying({ deathSaves: { successes: 1, failures: 2 } });
  eq('stabilising works', api.stabilizeCharacter(stableSheet), true);
  eq('stabilising sets three successes', api.lifeState(stableSheet.combat), 'stable');
  api.clearDeathSaves(stableSheet);
  eq('clearing the pips leaves the character dying', api.lifeState(stableSheet.combat), 'dying');

  const deadSheet = dying({ deathSaves: { successes: 0, failures: 3 } });
  eq('the dead cannot be stabilised', api.stabilizeCharacter(deadSheet), false);
  eq('stabilising a dead character changes nothing', api.lifeState(deadSheet.combat), 'dead');

  eq('normalize caps the pips at three',
    JSON.stringify(api.normalize({ meta: {}, combat: { deathSaves: { successes: 9, failures: -2 } } }).combat.deathSaves),
    JSON.stringify({ successes: 3, failures: 0 }));
  eq('a sheet with no death saves gets zeros',
    JSON.stringify(api.normalize({ meta: {}, combat: {} }).combat.deathSaves),
    JSON.stringify({ successes: 0, failures: 0 }));

  eq('an AC breakdown is kept and clamped',
    JSON.stringify(api.normalize({ meta: {}, combat: { acParts: { armor: 14, shield: 2, dex: '1', other: '' } } }).combat.acParts),
    JSON.stringify({ armor: 14, shield: 2, dex: 1, other: '' }));
  eq('a sheet with no AC breakdown gets none invented',
    String(api.normalize({ meta: {}, combat: {} }).combat.acParts),
    'undefined');
}

/* ---------------------------------------------------------------- */
/* 11. Conditions and concentration                                  */
/* ---------------------------------------------------------------- */

{
  eq('every SRD condition is offered, exhaustion aside', api.CONDITIONS.length, 14);
  eq('conditions keep the SRD order',
    api.CONDITIONS.map((condition) => condition.label).join(', '),
    'Blinded, Charmed, Deafened, Frightened, Grappled, Incapacitated, Invisible, Paralyzed, Petrified, Poisoned, Prone, Restrained, Stunned, Unconscious');
  eq('every condition carries its rule in both printings',
    api.CONDITIONS.every((condition) => condition.effect['2014'].length > 20
      && condition.effect['2024'].length > 20), true);
  eq('five conditions break concentration',
    api.CONDITIONS.filter((condition) => condition.incapacitating).map((condition) => condition.key).join(),
    'incapacitated,paralyzed,petrified,stunned,unconscious');

  eq('only known keys are kept', api.conditionKeys(['prone', 'homebrew']).join(), 'prone');
  eq('conditions come back in SRD order, not stored order',
    api.conditionKeys(['stunned', 'blinded']).join(), 'blinded,stunned');
  eq('duplicates collapse', api.conditionKeys(['prone', 'prone']).join(), 'prone');
  eq('a missing list is empty', api.conditionKeys(undefined).length, 0);
  eq('a non-list is empty', api.conditionKeys('prone').length, 0);

  eq('no damage is a DC 10 save', api.concentrationSaveDC(''), 10);
  eq('18 damage is still DC 10', api.concentrationSaveDC(18), 10);
  eq('21 damage halves to DC 10', api.concentrationSaveDC(21), 10);
  eq('22 damage raises the save to DC 11', api.concentrationSaveDC(22), 11);
  eq('a hundred damage is DC 50', api.concentrationSaveDC(100), 50);
  eq('negative damage cannot lower the DC', api.concentrationSaveDC(-5), 10);

  eq('a sheet with no concentration holds nothing', api.concentrationSpell({}), '');
  eq('the held spell is read back', api.concentrationSpell({ concentration: { spell: ' Bless ' } }), 'Bless');
  eq('a blank spell name is no concentration', api.concentrationSpell({ concentration: { spell: '   ' } }), '');
  const held = { combat: { concentration: { spell: 'Bless' } } };
  eq('clearing concentration reports it was held', api.clearConcentration(held), true);
  eq('the concentration record is gone', String(held.combat.concentration), 'undefined');
  eq('clearing again reports nothing', api.clearConcentration(held), false);

  eq('normalize keeps known conditions in SRD order',
    JSON.stringify(api.normalize({ meta: {}, combat: { conditionList: ['stunned', 'prone', 'bogus'] } }).combat.conditionList),
    JSON.stringify(['prone', 'stunned']));
  eq('an empty condition list is dropped',
    String(api.normalize({ meta: {}, combat: { conditionList: [] } }).combat.conditionList),
    'undefined');
  eq('a sheet with no condition list gets none invented',
    String(api.normalize({ meta: {}, combat: {} }).combat.conditionList),
    'undefined');
  eq('normalize keeps the named spell',
    JSON.stringify(api.normalize({ meta: {}, combat: { concentration: { spell: '  Bless ' } } }).combat.concentration),
    JSON.stringify({ spell: 'Bless' }));
  eq('a blank concentration is dropped',
    String(api.normalize({ meta: {}, combat: { concentration: { spell: ' ' } } }).combat.concentration),
    'undefined');

  // The ticked conditions that change a roll, by the kind of d20 test.
  eq('poisoned puts attacks at disadvantage',
    api.conditionDisadvantage(['poisoned'], 'attack').join(), 'Poisoned');
  eq('poisoned puts ability checks at disadvantage',
    api.conditionDisadvantage(['poisoned'], 'check').join(), 'Poisoned');
  eq('poisoned leaves saving throws alone',
    api.conditionDisadvantage(['poisoned'], 'save', 'con').length, 0);
  eq('frightened puts attacks at disadvantage',
    api.conditionDisadvantage(['frightened'], 'attack').join(), 'Frightened');
  eq('frightened puts ability checks at disadvantage',
    api.conditionDisadvantage(['frightened'], 'check').join(), 'Frightened');
  eq('frightened leaves saving throws alone',
    api.conditionDisadvantage(['frightened'], 'save', 'wis').length, 0);
  eq('restrained puts attacks at disadvantage',
    api.conditionDisadvantage(['restrained'], 'attack').join(), 'Restrained');
  eq('restrained puts Dexterity saves at disadvantage',
    api.conditionDisadvantage(['restrained'], 'save', 'dex').join(), 'Restrained');
  eq('restrained leaves Constitution saves alone',
    api.conditionDisadvantage(['restrained'], 'save', 'con').length, 0);
  eq('prone puts attacks at disadvantage',
    api.conditionDisadvantage(['prone'], 'attack').join(), 'Prone');
  eq('prone gives no Dexterity save disadvantage',
    api.conditionDisadvantage(['prone'], 'save', 'dex').length, 0);
  eq('prone leaves ability checks alone',
    api.conditionDisadvantage(['prone'], 'check').length, 0);
  eq('a death save names no ability to match',
    api.conditionDisadvantage(['restrained'], 'save').length, 0);
  eq('two conditions are both named, in SRD order',
    api.conditionDisadvantage(['restrained', 'poisoned'], 'attack').join(', '), 'Poisoned, Restrained');
  eq('an unticked sheet has no disadvantage',
    api.conditionDisadvantage(undefined, 'attack').length, 0);
  eq('conditions that do not change a roll add nothing',
    api.conditionDisadvantage(['charmed', 'deafened'], 'attack').length, 0);

  // Blinded and Invisible move the character's own attacks, in opposite ways.
  eq('blinded puts its own attacks at disadvantage',
    api.conditionDisadvantage(['blinded'], 'attack').join(), 'Blinded');
  eq('blinded leaves ability checks alone',
    api.conditionDisadvantage(['blinded'], 'check').length, 0);
  eq('invisible gives its own attacks advantage',
    api.conditionAdvantage(['invisible'], 'attack').join(), 'Invisible');
  eq('invisible gives no advantage on ability checks',
    api.conditionAdvantage(['invisible'], 'check').length, 0);
  eq('invisible gives no advantage on saving throws',
    api.conditionAdvantage(['invisible'], 'save', 'dex').length, 0);
  eq('an unticked sheet has no attack advantage',
    api.conditionAdvantage(undefined, 'attack').length, 0);
  eq('conditions with no attack advantage add nothing',
    api.conditionAdvantage(['poisoned', 'restrained'], 'attack').length, 0);

  // 2024 makes Initiative its own roll: Invisible helps it, Incapacitated hurts it.
  eq('invisible grants initiative advantage under 2024',
    api.conditionAdvantage(['invisible'], 'initiative', '2024').join(), 'Invisible');
  eq('2014 initiative ignores Invisible',
    api.conditionAdvantage(['invisible'], 'initiative', '2014').length, 0);
  eq('invisible still helps attacks in 2014',
    api.conditionAdvantage(['invisible'], 'attack', '2014').join(), 'Invisible');
  eq('incapacitated costs initiative under 2024',
    api.conditionDisadvantage(['incapacitated'], 'initiative', undefined, '2024').join(), 'Incapacitated');
  eq('2014 initiative ignores Incapacitated',
    api.conditionDisadvantage(['incapacitated'], 'initiative', undefined, '2014').length, 0);
  eq('the conditions that include Incapacitated share its initiative cost',
    api.conditionDisadvantage(['unconscious', 'stunned', 'petrified', 'paralyzed'], 'initiative', undefined, '2024').join(', '),
    'Paralyzed, Petrified, Stunned, Unconscious');
  eq('Poisoned still costs initiative as an ability check',
    api.conditionDisadvantage(['poisoned'], 'initiative', undefined, '2024').join(), 'Poisoned');
  eq('invisible and incapacitated cancel on initiative',
    api.resolveRollMode(
      api.conditionAdvantage(['invisible'], 'initiative', '2024').length > 0,
      api.conditionDisadvantage(['incapacitated'], 'initiative', undefined, '2024').length > 0),
    'normal');
  eq('an unticked sheet has no initiative modifiers under 2024',
    api.conditionAdvantage(undefined, 'initiative', '2024').length
      + api.conditionDisadvantage(undefined, 'initiative', undefined, '2024').length, 0);

  // The printings word conditions differently, and a few of them actually differ.
  const conditionByKey = (key) => api.CONDITIONS.find((condition) => condition.key === key);
  const rule = (key, edition) => api.conditionEffect(conditionByKey(key), edition);
  eq('the rule follows the ruleset', api.conditionEffect(conditionByKey('blinded'), '2024'),
    conditionByKey('blinded').effect['2024']);
  eq('an unknown ruleset reads as 2014', api.conditionEffect(conditionByKey('blinded'), '1999'),
    conditionByKey('blinded').effect['2014']);
  eq('a missing condition has no rule', api.conditionEffect(null, '2024'), '');
  eq('a condition without effect text has no rule', api.conditionEffect({ label: 'X' }, '2024'), '');
  eq('identical conditions read the same in both printings', rule('blinded', '2014'), rule('blinded', '2024'));
  eq('Charmed is worded for each printing', rule('charmed', '2014') === rule('charmed', '2024'), false);
  eq('2014 Grappled is speed only', /disadvantage on attacks/.test(rule('grappled', '2014')), false);
  eq('2024 Grappled adds an attack penalty', /disadvantage on attacks/.test(rule('grappled', '2024')), true);
  eq('2014 Incapacitated is actions and reactions',
    /Can't take actions or reactions/.test(rule('incapacitated', '2014')), true);
  eq('2024 Incapacitated names bonus actions', /bonus actions/.test(rule('incapacitated', '2024')), true);
  eq('2024 Incapacitated costs initiative', /initiative/.test(rule('incapacitated', '2024')), true);
  eq('2014 Incapacitated leaves initiative alone', /initiative/.test(rule('incapacitated', '2014')), false);
  eq('2024 Invisible grants initiative advantage', /Advantage on initiative/.test(rule('invisible', '2024')), true);
  eq('2014 Invisible says nothing about initiative', /initiative/.test(rule('invisible', '2014')), false);
  eq('2014 Stunned stops movement', /can't move/.test(rule('stunned', '2014')), true);
  eq('2024 Stunned does not', /can't move/.test(rule('stunned', '2024')), false);
  eq('both printings cost the prone creature its attack rolls',
    [/disadvantage/.test(rule('prone', '2014')), /disadvantage/.test(rule('prone', '2024'))].join(), 'true,true');
  eq('both printings let it stand for half its speed',
    [/half its speed/.test(rule('prone', '2014')), /half its speed/.test(rule('prone', '2024'))].join(), 'true,true');
  eq('both printings give attacks against it advantage within 5 ft',
    [/advantage within 5 ft/.test(rule('prone', '2014')), /advantage within 5 ft/.test(rule('prone', '2024'))].join(), 'true,true');
  eq('2024 Petrified is immune to Poisoned', /Poisoned/.test(rule('petrified', '2024')), true);
  eq('2014 Petrified is immune to poison and disease', /poison and disease/.test(rule('petrified', '2014')), true);
  eq('both printings give attacks against Petrified advantage',
    [/attacks against it have advantage/.test(rule('petrified', '2014')), /attacks against it have advantage/.test(rule('petrified', '2024'))].join(), 'true,true');
  eq('2024 Unconscious drops what it holds', /drops what it holds/.test(rule('unconscious', '2024')), true);
  eq('2014 Unconscious drops what it holds', /drops what it holds/.test(rule('unconscious', '2014')), true);
  eq('2014 Unconscious cannot move or speak', /can't move or speak/.test(rule('unconscious', '2014')), true);
  eq('both printings make Unconscious prone',
    [/prone/.test(rule('unconscious', '2014')), /prone/.test(rule('unconscious', '2024'))].join(), 'true,true');

  // A rule that depends on the target rides along with the roll instead of guessing it.
  eq('a 2024 Grappled attack carries its caveat',
    api.conditionCaveats(['grappled'], 'attack', '2024').join(),
    'Disadvantage on attacks against anyone but the grappler');
  eq('2014 Grappled carries no caveat', api.conditionCaveats(['grappled'], 'attack', '2014').length, 0);
  eq('a Grappled check carries no caveat', api.conditionCaveats(['grappled'], 'check', '2024').length, 0);
  eq('a Grappled save carries no caveat', api.conditionCaveats(['grappled'], 'save', '2024').length, 0);
  eq('Charmed cannot attack the charmer in either printing',
    [api.conditionCaveats(['charmed'], 'attack', '2014').join(), api.conditionCaveats(['charmed'], 'attack', '2024').join()].join('|'),
    "Can't attack the charmer|Can't attack the charmer");
  eq('caveats keep SRD order', api.conditionCaveats(['grappled', 'charmed'], 'attack', '2024').join(' / '),
    "Can't attack the charmer / Disadvantage on attacks against anyone but the grappler");
  eq('no conditions, no caveats', api.conditionCaveats(undefined, 'attack', '2024').length, 0);
  eq('an unknown ruleset falls back to 2014 caveats',
    api.conditionCaveats(['grappled'], 'attack', '1999').length, 0);

  // Exhaustion is a condition in name only here: it has its own stepper and text.
  api.setState({ meta: { ruleset: '2014' }, combat: { exhaustion: 0, speed: 30 } });
  eq('no exhaustion is no penalty', api.exhaustionText(), 'No penalty');
  api.setState({ meta: { ruleset: '2014' }, combat: { exhaustion: 2, speed: 30 } });
  eq('2014 exhaustion lists its levels', api.exhaustionText(), 'ability check disadvantage · speed halved');
  api.setState({ meta: { ruleset: '2024' }, combat: { exhaustion: 2, speed: 30 } });
  eq('2024 exhaustion is −2 per level and −5 ft of speed', api.exhaustionText(), '−4 to d20 tests · speed 20 ft');
  api.setState({ meta: { ruleset: '2024' }, combat: { exhaustion: 4, speed: 10 } });
  eq('2024 exhaustion cannot push speed below zero', api.exhaustionText(), '−8 to d20 tests · speed 0 ft');
  api.setState({ meta: { ruleset: '2024' }, combat: { exhaustion: 6, speed: 30 } });
  eq('six levels of 2024 exhaustion is death', api.exhaustionText(), 'Death');
  api.setState({ meta: { ruleset: '9999' }, combat: { exhaustion: 1, speed: 30 } });
  eq('an unknown ruleset reads exhaustion as 2014', api.exhaustionText(), 'ability check disadvantage');

  // Paralyzed, Petrified, Stunned and Unconscious fail STR and DEX saves without a roll.
  eq('paralyzed fails Strength saves',
    api.conditionAutoFail(['paralyzed'], 'str').join(), 'Paralyzed');
  eq('paralyzed fails Dexterity saves',
    api.conditionAutoFail(['paralyzed'], 'dex').join(), 'Paralyzed');
  eq('paralyzed leaves Constitution saves alone',
    api.conditionAutoFail(['paralyzed'], 'con').length, 0);
  eq('stunned fails Dexterity saves',
    api.conditionAutoFail(['stunned'], 'dex').join(), 'Stunned');
  eq('unconscious fails Strength saves',
    api.conditionAutoFail(['unconscious'], 'str').join(), 'Unconscious');
  eq('petrified fails Strength saves',
    api.conditionAutoFail(['petrified'], 'str').join(), 'Petrified');
  eq('petrified fails Dexterity saves',
    api.conditionAutoFail(['petrified'], 'dex').join(), 'Petrified');
  eq('petrified leaves Constitution saves alone',
    api.conditionAutoFail(['petrified'], 'con').length, 0);
  eq('a save with no ability named cannot auto-fail',
    api.conditionAutoFail(['paralyzed']).length, 0);
  eq('conditions without save effects do not auto-fail',
    api.conditionAutoFail(['poisoned', 'restrained'], 'str').length, 0);
  eq('two failing conditions are both named, in SRD order',
    api.conditionAutoFail(['stunned', 'paralyzed'], 'dex').join(', '), 'Paralyzed, Stunned');
  eq('an unticked sheet auto-fails nothing',
    api.conditionAutoFail(undefined, 'dex').length, 0);
}

/* ---------------------------------------------------------------- */
/* Class resources                                                   */
/* ---------------------------------------------------------------- */

/*
 * Every number below is the table the SRD prints, not a guess: 5.1 Rages
 * 2/3/4/5/6 at 1st/3rd/6th/12th/17th and unlimited at 20th; ki, focus and
 * sorcery points equal class level from 2nd; Second Wind 1 in 5.1 and 2/3/4 in
 * 5.5e at 1/4/10; Action Surge 1 then 2 at 17th; Indomitable 1/2/3 at
 * 9/13/17; cleric Channel Divinity 1/2/3 at 2/6/18 in 5.1 and 2/3/4 in 5.5e;
 * paladin 1 from 3rd in 5.1 and 2/3 at 3/11 in 5.5e; Wild Shape 2 then
 * unlimited at 20th in 5.1 and 2/3/4 at 2/6/17 in 5.5e; Bardic Inspiration CHA
 * (minimum 1) with the die stepping at 5/10/15; Stroke of Luck at 20th.
 */

const RESOURCE_CLASSES = ['Barbarian', 'Bard', 'Cleric', 'Druid', 'Fighter', 'Monk',
  'Paladin', 'Ranger', 'Rogue', 'Sorcerer', 'Warlock', 'Wizard'];
const resource = (className, level, edition = '2014', cha = 16) =>
  api.classResourceList(className, level, { cha }, edition);
const named = (list, name) => list.find((item) => item.name === name);

// Every class at every level produces counters the sheet can render.
for (const edition of ['2014', '2024']) {
  for (const className of RESOURCE_CLASSES) {
    for (let level = 1; level <= 20; level += 1) {
      const list = resource(className, level, edition);
      const keys = list.map((item) => item.key);
      eq(`${edition} ${className} ${level}: one counter per key`, keys.length, new Set(keys).size);
      list.forEach((item) => {
        ok(`${edition} ${className} ${level} ${item.key}: a whole maximum or unlimited`,
          item.max === null || (Number.isInteger(item.max) && item.max >= 0));
        ok(`${edition} ${className} ${level} ${item.key}: recharges on a rest`,
          item.recharge === 'short' || item.recharge === 'long');
        ok(`${edition} ${className} ${level} ${item.key}: a short rest gives all or a count`,
          item.shortGain === 'all' || (Number.isInteger(item.shortGain) && item.shortGain >= 1));
        ok(`${edition} ${className} ${level} ${item.key}: the key names its class`,
          item.key.startsWith(`${className.toLowerCase()}-`));
        ok(`${edition} ${className} ${level} ${item.key}: has a printed name`,
          typeof item.name === 'string' && item.name.length > 0);
      });
    }
  }
}

// Barbarian rage, both printings.
const rage = (level, edition = '2014') => named(resource('Barbarian', level, edition), 'Rage');
eq('2014 rage: two at 1st', rage(1).max, 2);
eq('2014 rage: three at 3rd', rage(3).max, 3);
eq('2014 rage: four at 6th', rage(6).max, 4);
eq('2014 rage: five at 12th', rage(12).max, 5);
eq('2014 rage: six at 17th', rage(17).max, 6);
eq('2014 rage: unlimited at 20th', rage(20).max, null);
eq('2014 rage returns only on a long rest', rage(5).recharge, 'long');
eq('2024 rage: three at 3rd', rage(3, '2024').max, 3);
eq('2024 rage: six at 17th', rage(17, '2024').max, 6);
eq('2024 rage: still six at 20th, never unlimited', rage(20, '2024').max, 6);
eq('2024 rage returns one use on a short rest', rage(5, '2024').shortGain, 1);
eq('2014 rage damage at 8th', rage(8).note, '+2 damage');
eq('2014 rage damage at 9th', rage(9).note, '+3 damage');
eq('2014 rage damage at 16th', rage(16).note, '+4 damage');
eq('2024 rage damage at 1st', rage(1, '2024').note, '+2 damage');

// Monk ki in 5.1, monk focus in 5.5e: one point per level.
eq('2014 monk has no ki at 1st', resource('Monk', 1).length, 0);
eq('2014 ki at 2nd', named(resource('Monk', 2), 'Ki points').max, 2);
eq('2014 ki at 9th', named(resource('Monk', 9), 'Ki points').max, 9);
eq('2014 ki at 20th', named(resource('Monk', 20), 'Ki points').max, 20);
eq('2014 ki returns on a short rest', named(resource('Monk', 5), 'Ki points').shortGain, 'all');
eq('2024 focus points at 2nd', named(resource('Monk', 2, '2024'), 'Focus points').max, 2);
eq('2024 focus points at 20th', named(resource('Monk', 20, '2024'), 'Focus points').max, 20);
eq('2024 focus points have no ki entry', Boolean(named(resource('Monk', 5, '2024'), 'Ki points')), false);

// Fighter.
const fighter = (level, edition = '2014') => resource('Fighter', level, edition);
eq('2014 second wind at 1st', named(fighter(1), 'Second Wind').max, 1);
eq('2014 second wind never grows', named(fighter(20), 'Second Wind').max, 1);
eq('2014 no action surge at 1st', Boolean(named(fighter(1), 'Action Surge')), false);
eq('2014 action surge at 2nd', named(fighter(2), 'Action Surge').max, 1);
eq('2014 action surge at 17th', named(fighter(17), 'Action Surge').max, 2);
eq('2014 no indomitable at 8th', Boolean(named(fighter(8), 'Indomitable')), false);
eq('2014 indomitable at 9th', named(fighter(9), 'Indomitable').max, 1);
eq('2014 indomitable at 13th', named(fighter(13), 'Indomitable').max, 2);
eq('2014 indomitable at 17th', named(fighter(17), 'Indomitable').max, 3);
eq('indomitable waits for a long rest', named(fighter(9), 'Indomitable').recharge, 'long');
eq('2024 second wind at 1st', named(fighter(1, '2024'), 'Second Wind').max, 2);
eq('2024 second wind at 4th', named(fighter(4, '2024'), 'Second Wind').max, 3);
eq('2024 second wind at 9th', named(fighter(9, '2024'), 'Second Wind').max, 3);
eq('2024 second wind at 10th', named(fighter(10, '2024'), 'Second Wind').max, 4);
eq('2024 second wind gives one back on a short rest', named(fighter(10, '2024'), 'Second Wind').shortGain, 1);
eq('2024 action surge at 17th', named(fighter(17, '2024'), 'Action Surge').max, 2);
eq('2024 indomitable at 17th', named(fighter(17, '2024'), 'Indomitable').max, 3);
eq('the SRD has no superiority dice to count',
  resource('Fighter', 20).concat(resource('Fighter', 20, '2024'))
    .some((item) => /superiority|battle master/i.test(item.name)), false);

// Cleric and paladin channel divinity differ sharply between the printings.
eq('2014 cleric has no channel divinity at 1st', resource('Cleric', 1).length, 0);
eq('2014 channel divinity at 2nd', named(resource('Cleric', 2), 'Channel Divinity').max, 1);
eq('2014 channel divinity at 6th', named(resource('Cleric', 6), 'Channel Divinity').max, 2);
eq('2014 channel divinity at 17th', named(resource('Cleric', 17), 'Channel Divinity').max, 2);
eq('2014 channel divinity at 18th', named(resource('Cleric', 18), 'Channel Divinity').max, 3);
eq('2014 channel divinity comes back whole', named(resource('Cleric', 6), 'Channel Divinity').shortGain, 'all');
eq('2024 channel divinity at 2nd', named(resource('Cleric', 2, '2024'), 'Channel Divinity').max, 2);
eq('2024 channel divinity at 6th', named(resource('Cleric', 6, '2024'), 'Channel Divinity').max, 3);
eq('2024 channel divinity at 18th', named(resource('Cleric', 18, '2024'), 'Channel Divinity').max, 4);
eq('2024 channel divinity gives one back', named(resource('Cleric', 6, '2024'), 'Channel Divinity').shortGain, 1);

eq('2014 divine sense is 1 + CHA', named(resource('Paladin', 1), 'Divine Sense').max, 4);
eq('2014 divine sense with CHA 8 has none to spend', named(resource('Paladin', 1, '2014', 8), 'Divine Sense').max, 0);
eq('2014 divine sense with CHA 18 has five', named(resource('Paladin', 1, '2014', 18), 'Divine Sense').max, 5);
eq('2014 divine sense waits for a long rest', named(resource('Paladin', 1), 'Divine Sense').recharge, 'long');
eq('2014 paladin has no channel divinity at 2nd', Boolean(named(resource('Paladin', 2), 'Channel Divinity')), false);
eq('2014 paladin channel divinity at 3rd', named(resource('Paladin', 3), 'Channel Divinity').max, 1);
eq('2014 paladin channel divinity stays at one', named(resource('Paladin', 20), 'Channel Divinity').max, 1);
eq('2024 paladin has nothing at 2nd', resource('Paladin', 2, '2024').length, 0);
eq('2024 paladin channel divinity at 3rd', named(resource('Paladin', 3, '2024'), 'Channel Divinity').max, 2);
eq('2024 paladin channel divinity at 10th', named(resource('Paladin', 10, '2024'), 'Channel Divinity').max, 2);
eq('2024 paladin channel divinity at 11th', named(resource('Paladin', 11, '2024'), 'Channel Divinity').max, 3);
eq('2024 divine sense is a channel divinity option, not its own counter',
  Boolean(named(resource('Paladin', 20, '2024'), 'Divine Sense')), false);

// Druid wild shape.
eq('2014 wild shape at 2nd', named(resource('Druid', 2), 'Wild Shape').max, 2);
eq('2014 wild shape at 19th', named(resource('Druid', 19), 'Wild Shape').max, 2);
eq('2014 wild shape is unlimited at 20th', named(resource('Druid', 20), 'Wild Shape').max, null);
eq('2024 wild shape at 2nd', named(resource('Druid', 2, '2024'), 'Wild Shape').max, 2);
eq('2024 wild shape at 6th', named(resource('Druid', 6, '2024'), 'Wild Shape').max, 3);
eq('2024 wild shape at 16th', named(resource('Druid', 16, '2024'), 'Wild Shape').max, 3);
eq('2024 wild shape at 17th', named(resource('Druid', 17, '2024'), 'Wild Shape').max, 4);
eq('2024 wild shape gives one back', named(resource('Druid', 6, '2024'), 'Wild Shape').shortGain, 1);

// Bardic inspiration is the one counter that follows an ability score.
const bard = (level, cha, edition = '2014') => named(resource('Bard', level, edition, cha), 'Bardic Inspiration');
eq('bardic inspiration is the CHA modifier', bard(1, 18).max, 4);
eq('bardic inspiration is at least one', bard(1, 6).max, 1);
eq('bardic inspiration at CHA 16', bard(1, 16).max, 3);
eq('bardic inspiration waits for a long rest at 1st', bard(1, 16).recharge, 'long');
eq('bardic inspiration comes back on a short rest from 5th', bard(5, 16).recharge, 'short');
eq('bardic inspiration die at 1st', bard(1, 16).die, 'd6');
eq('bardic inspiration die at 5th', bard(5, 16).die, 'd8');
eq('bardic inspiration die at 10th', bard(10, 16).die, 'd10');
eq('bardic inspiration die at 15th', bard(15, 16).die, 'd12');
eq('2024 bardic inspiration die at 15th', bard(15, 16, '2024').die, 'd12');

// The pools that simply equal a level, and the one-use features.
eq('2014 sorcerer has nothing at 1st', resource('Sorcerer', 1).length, 0);
eq('sorcery points equal level at 2nd', named(resource('Sorcerer', 2), 'Sorcery points').max, 2);
eq('sorcery points at 13th', named(resource('Sorcerer', 13), 'Sorcery points').max, 13);
eq('sorcery points at 20th', named(resource('Sorcerer', 20), 'Sorcery points').max, 20);
eq('sorcery points wait for a long rest', named(resource('Sorcerer', 5), 'Sorcery points').recharge, 'long');
eq('2024 sorcery points equal level', named(resource('Sorcerer', 9, '2024'), 'Sorcery points').max, 9);
eq('arcane recovery at 1st', named(resource('Wizard', 1), 'Arcane Recovery').max, 1);
eq('arcane recovery at 20th', named(resource('Wizard', 20), 'Arcane Recovery').max, 1);
eq('arcane recovery prints its pool at 5th', named(resource('Wizard', 5), 'Arcane Recovery').note, '3 slot levels');
eq('arcane recovery prints a single level at 1st', named(resource('Wizard', 1), 'Arcane Recovery').note, '1 slot level');
eq('2024 arcane recovery at 20th', named(resource('Wizard', 20, '2024'), 'Arcane Recovery').note, '10 slot levels');
eq('stroke of luck is absent at 19th', resource('Rogue', 19).length, 0);
eq('stroke of luck at 20th', named(resource('Rogue', 20), 'Stroke of Luck').max, 1);
eq('2024 stroke of luck at 20th', named(resource('Rogue', 20, '2024'), 'Stroke of Luck').max, 1);
eq('the ranger has no class resource', resource('Ranger', 20).length, 0);
eq('pact magic is counted as slots, not as a class resource', resource('Warlock', 20).length, 0);
eq('a homebrew class has no counters', resource('Gunslinger', 5).length, 0);
eq('an unset class has none', resource('', 5).length, 0);
eq('the class name can be typed in any case', named(resource('fighter', 5), 'Action Surge').max, 1);
eq('the level is clamped before the table is read', named(resource('Monk', 99), 'Ki points').max, 20);
eq('an unknown ruleset falls back to 2014', named(resource('Barbarian', 20, '1999'), 'Rage').max, null);

// Spending, reading back, and refilling.
const rageCounter = named(resource('Barbarian', 5), 'Rage');
eq('a spend is read back', api.resourceUsed({ resources: { 'barbarian-rage': { used: 2 } } }, rageCounter), 2);
eq('a spend above the maximum clamps', api.resourceUsed({ resources: { 'barbarian-rage': { used: 99 } } }, rageCounter), 3);
eq('a negative spend reads as none', api.resourceUsed({ resources: { 'barbarian-rage': { used: -4 } } }, rageCounter), 0);
eq('a sheet with no spend has none', api.resourceUsed({}, rageCounter), 0);
eq('a resource that is unlimited tracks nothing',
  api.resourceUsed({ resources: { 'barbarian-rage': { used: 9 } } }, named(resource('Barbarian', 20), 'Rage')), 0);
const spendTarget = {};
eq('setting a spend writes it', api.setResourceUsed(spendTarget, 'barbarian-rage', 2), 2);
eq('the spend is stored by key', spendTarget.resources['barbarian-rage'].used, 2);
eq('setting a spend above the cap stores the cap', api.setResourceUsed(spendTarget, 'barbarian-rage', 500), 99);
eq('setting a negative spend stores none', api.setResourceUsed(spendTarget, 'barbarian-rage', -3), 0);

eq('a long-rest resource comes back whole', api.rechargedUses(3, 6, 'all'), 0);
eq('a 5.5e short rest returns one use', api.rechargedUses(3, 6, 1), 2);
eq('a resource with nothing spent stays full', api.rechargedUses(0, 6, 1), 0);
eq('an over-spent counter returns one from the cap', api.rechargedUses(9, 6, 1), 5);
eq('a resource with nothing to return is unchanged', api.rechargedUses(0, 0, 1), 0);
eq('the short-rest label names the rule', api.resourceRechargeLabel({ recharge: 'short', shortGain: 'all' }), 'short rest');
eq('the partial short-rest label says so', api.resourceRechargeLabel({ recharge: 'short', shortGain: 1 }), '1 back on a short rest');
eq('the long-rest label names the rule', api.resourceRechargeLabel({ recharge: 'long' }), 'long rest');
eq('a missing resource has no label', api.resourceRechargeLabel(null), '');

// A short rest touches only what it says it does.
const restBarbarian = () => ({
  meta: { className: 'Barbarian', level: 5, ruleset: '2024' },
  abilities: { con: 14 },
  combat: { maxHp: 50, curHp: 20, hitDie: 'd12', hitDiceTotal: 5, hitDiceUsed: 0 },
  features: [],
  spellcasting: { slots: [], pact: { total: 0, used: 0 } },
  resources: { 'barbarian-rage': { used: 3 } },
});
const barb = restBarbarian();
const barbRest = api.shortRest(barb, 0);
eq('2024 rage gives one use back on a short rest', barb.resources['barbarian-rage'].used, 2);
eq('the summary names the resource it recharged', barbRest.resources.join(','), 'Rage');
const freshBarbarian = restBarbarian();
freshBarbarian.resources = { 'barbarian-rage': { used: 0 } };
eq('a resource with nothing spent is not named', api.shortRest(freshBarbarian, 0).resources.length, 0);

const restCleric = () => ({
  meta: { className: 'Cleric', level: 6, ruleset: '2014' },
  abilities: { con: 14 },
  combat: { maxHp: 40, curHp: 20, hitDie: 'd8', hitDiceTotal: 6, hitDiceUsed: 0 },
  features: [{ name: 'Channel Divinity', uses: { max: 2, used: 2, recharge: 'short' } }],
  spellcasting: { slots: [], pact: { total: 0, used: 0 } },
  resources: { 'cleric-channel-divinity': { used: 2 } },
});
const cleric = restCleric();
const clericRest = api.shortRest(cleric, 0);
eq('2014 channel divinity comes back whole on a short rest', cleric.resources['cleric-channel-divinity'].used, 0);
eq('both the feature and the resource are named', clericRest.recharged.concat(clericRest.resources).sort().join(','), 'Channel Divinity,Channel Divinity');

const restFighter = () => ({
  meta: { className: 'Fighter', level: 13, ruleset: '2014' },
  abilities: { con: 14 },
  combat: { maxHp: 100, curHp: 90, hitDie: 'd10', hitDiceTotal: 13, hitDiceUsed: 0 },
  features: [],
  spellcasting: { slots: [], pact: { total: 0, used: 0 } },
  resources: { 'fighter-second-wind': { used: 1 }, 'fighter-action-surge': { used: 1 }, 'fighter-indomitable': { used: 1 } },
});
const restedFighter = restFighter();
const fighterRest = api.shortRest(restedFighter, 0);
eq('second wind recharges on a short rest', restedFighter.resources['fighter-second-wind'].used, 0);
eq('action surge recharges on a short rest', restedFighter.resources['fighter-action-surge'].used, 0);
eq('indomitable waits for a long rest', restedFighter.resources['fighter-indomitable'].used, 1);
eq('only short-rest resources are named', fighterRest.resources.sort().join(','), 'Action Surge,Second Wind');

// Normalise: only whole spends on keys the sheet can write survive a load.
eq('a saved spend survives normalize', normalized((s) => { s.resources = { 'barbarian-rage': { used: 2 } }; }).resources['barbarian-rage'].used, 2);
eq('a saved spend above the cap is clamped', normalized((s) => { s.resources = { 'barbarian-rage': { used: 500 } }; }).resources['barbarian-rage'].used, 99);
eq('a negative saved spend becomes none', normalized((s) => { s.resources = { 'barbarian-rage': { used: -2 } }; }).resources['barbarian-rage'].used, 0);
eq('a key the sheet could not write is dropped', Object.keys(normalized((s) => { s.resources = { 'not a key!': { used: 1 } }; }).resources).length, 0);
eq('a sheet with no resources gets an empty object', Object.keys(normalized((s) => { delete s.resources; }).resources).length, 0);
eq('a bare number is read as a spend', normalized((s) => { s.resources = { 'barbarian-rage': 2 }; }).resources['barbarian-rage'].used, 2);

/* ---------------------------------------------------------------- */
/* Spells known and prepared                                         */
/* ---------------------------------------------------------------- */

const limit = (className, level, edition, modifier = 0) => api.spellLimit(className, level, edition, modifier);

// 2014: four classes know a fixed list taken from their class table.
const known2014 = {
  Bard: { 1: 4, 9: 12, 20: 22 },
  Ranger: { 1: 0, 2: 2, 20: 11 },
  Sorcerer: { 1: 2, 20: 15 },
  Warlock: { 1: 2, 10: 10, 20: 15 },
};
for (const [className, rows] of Object.entries(known2014)) {
  for (const [level, expected] of Object.entries(rows)) {
    eq(`2014 ${className} knows ${expected} spells at level ${level}`, limit(className, level, '2014').max, expected);
  }
  eq(`2014 ${className} uses the known-spell rule`, limit(className, 1, '2014').kind, 'known');
}

// 2014: four classes prepare a number the SRD writes as a formula.
eq('2014 cleric prepares WIS modifier + level', limit('Cleric', 5, '2014', 3).max, 8);
eq('2014 cleric prepares at least one with no bonus', limit('Cleric', 1, '2014', 0).max, 1);
eq('2014 cleric at 20th with WIS +5', limit('Cleric', 20, '2014', 5).max, 25);
eq('2014 druid prepares WIS modifier + level', limit('Druid', 7, '2014', 2).max, 9);
eq('2014 wizard prepares INT modifier + level', limit('Wizard', 3, '2014', 4).max, 7);
eq('2014 paladin prepares CHA modifier + whole level', limit('Paladin', 4, '2014', 3).max, 5);
eq('2014 paladin adds half its level, rounded down', limit('Paladin', 7, '2014', 0).max, 3);
eq('2014 paladin has no spells at 1st level', limit('Paladin', 1, '2014', 3).max, 0);
eq('2014 paladin still prepares one with a penalty at 2nd level', limit('Paladin', 2, '2014', -2).max, 1);
eq('2014 paladin prepares CHA modifier + half level at 2nd', limit('Paladin', 2, '2014', 2).max, 3);
eq('2014 paladin at 20th with CHA +5', limit('Paladin', 20, '2014', 5).max, 15);
eq('2014 ranger knows its spells rather than preparing them', limit('Ranger', 9, '2014').kind, 'known');
eq('2014 ranger has no cantrip allowance', limit('Ranger', 9, '2014').cantrips, 0);
eq('2014 paladin has no cantrip allowance', limit('Paladin', 9, '2014').cantrips, 0);
eq('2014 bard knows two cantrips at 1st', limit('Bard', 1, '2014').cantrips, 2);
eq('2014 wizard knows five cantrips at 10th', limit('Wizard', 10, '2014').cantrips, 5);

// 2024: every caster prepares the count printed in its class table.
const prepared2024 = {
  Bard: [4, 9, 15, 18, 22],
  Cleric: [4, 9, 15, 18, 22],
  Druid: [4, 9, 15, 18, 22],
  Paladin: [2, 6, 9, 12, 15],
  Ranger: [2, 6, 9, 12, 15],
  Sorcerer: [2, 9, 15, 18, 22],
  Warlock: [2, 6, 10, 13, 15],
  Wizard: [4, 9, 15, 19, 25],
};
const limitLevels = [1, 5, 10, 15, 20];
for (const [className, counts] of Object.entries(prepared2024)) {
  counts.forEach((expected, index) => {
    eq(`2024 ${className} prepares ${expected} spells at level ${limitLevels[index]}`, limit(className, limitLevels[index], '2024').max, expected);
  });
  eq(`2024 ${className} uses the prepared-spell rule`, limit(className, 1, '2024').kind, 'prepared');
}
const cantrips2024 = {
  Bard: [2, 3, 4, 4, 4],
  Cleric: [3, 4, 5, 5, 5],
  Druid: [2, 3, 4, 4, 4],
  Paladin: [0, 0, 0, 0, 0],
  Ranger: [0, 0, 0, 0, 0],
  Sorcerer: [4, 5, 6, 6, 6],
  Warlock: [2, 3, 4, 4, 4],
  Wizard: [3, 4, 5, 5, 5],
};
for (const [className, counts] of Object.entries(cantrips2024)) {
  counts.forEach((expected, index) => {
    eq(`2024 ${className} knows ${expected} cantrips at level ${limitLevels[index]}`, limit(className, limitLevels[index], '2024').cantrips, expected);
  });
}
eq('2024 prepared counts ignore the ability score', limit('Cleric', 5, '2024', 5).max, 9);
eq('2024 a penalty does not lower the prepared count', limit('Paladin', 1, '2024', -3).max, 2);

// The table itself: a row per level, never shrinking as the character levels.
for (const edition of ['2014', '2024']) {
  for (const className of Object.keys(api.SPELL_LIMITS[edition])) {
    let growing = true;
    for (let level = 2; level <= 20; level += 1) {
      if (limit(className, level, edition).max < limit(className, level - 1, edition).max) growing = false;
    }
    eq(`${edition} ${className} never loses spells as it levels`, growing, true);
    eq(`${edition} ${className} clamps a level past 20`, limit(className, 99, edition).max, limit(className, 20, edition).max);
    eq(`${edition} ${className} clamps a level below 1`, limit(className, 0, edition).max, limit(className, 1, edition).max);
  }
}
eq('the class name is matched in any case', limit('cleric', 5, '2014', 3).max, 8);
eq('a homebrew class has no spell allowance', limit('Gunslinger', 5, '2024'), null);
eq('an unset class has no spell allowance', limit('', 5, '2014'), null);
eq('an unknown edition falls back to 2014', limit('Bard', 1, '1999').kind, 'known');

// Counting a list: cantrips apart, and only ticks on a prepared list.
const spellList = [
  { name: 'Fire Bolt', level: 0 },
  { name: 'Light', level: 0 },
  { name: 'Burning Hands', level: 1, prepared: true },
  { name: 'Shield', level: 1, prepared: true },
  { name: 'Magic Missile', level: 1, prepared: false },
  { name: 'Misty Step', level: 2 },
];
eq('cantrips are counted on their own', api.spellCount(spellList, 'prepared').cantrips, 2);
eq('only ticked spells count against a prepared limit', api.spellCount(spellList, 'prepared').chosen, 2);
eq('a known list counts every level 1+ spell', api.spellCount(spellList, 'known').chosen, 4);
eq('a spell with no prepared flag is not prepared', api.spellCount([{ level: 1 }], 'prepared').chosen, 0);
eq('a missing spell list counts nothing', api.spellCount(null, 'prepared').chosen, 0);
eq('a malformed spell row is ignored', api.spellCount([null, { level: 1, prepared: true }], 'prepared').chosen, 1);

/* ---------------------------------------------------------------- */
/* Level-up: ability scores and the allowance preview                */
/* ---------------------------------------------------------------- */

const asi = (mode, first = '', second = '') => api.asiGains({ mode, first, second });
eq('no ASI choice changes nothing', Object.keys(asi('none').gains).length, 0);
eq('no ASI choice is not an error', asi('none').error, '');
eq('+2 raises one ability by two', asi('one', 'str').gains.str, 2);
eq('+2 with no ability asks for one', Boolean(asi('one').error), true);
eq('+1 two raises both by one', JSON.stringify(asi('two', 'str', 'dex').gains), '{"str":1,"dex":1}');
eq('+1 two with one ability asks for two', Boolean(asi('two', 'str').error), true);
eq('+1 two cannot pick the same ability twice', Boolean(asi('two', 'str', 'str').error), true);
eq('an unknown ASI mode applies nothing', Object.keys(asi('three', 'str').gains).length, 0);
eq('a score at 19 would pass 20', api.asiOverCap({ str: 2 }, { str: 19 }).join(','), 'str');
eq('a score at 18 can take +2', api.asiOverCap({ str: 2 }, { str: 18 }).length, 0);
eq('the cap is a rules limit, not a clamp', api.asiOverCap({ dex: 1 }, { dex: 20 }).join(','), 'dex');
eq('the ASI summary shows both scores', api.asiSummary({ str: 2, dex: 1 }, { str: 15, dex: 13 }), 'Strength 15 → 17 · Dexterity 13 → 14');
eq('an ability name is spelled out', api.abilityLabel('wis'), 'Wisdom');
eq('an unknown ability key stays readable', api.abilityLabel('luck'), 'LUCK');

const allowance = (className, from, to, edition, nowMod = 0, nextMod = 0) => api.spellAllowanceChange(className, from, to, edition, nowMod, nextMod);
eq('a cleric’s 4th level adds a prepared spell', allowance('Cleric', 3, 4, '2014', 3, 3).next, 7);
eq('the preview knows the allowance it starts from', allowance('Cleric', 3, 4, '2014', 3, 3).now, 6);
eq('the allowance label follows the class rule', allowance('Cleric', 3, 4, '2014', 3, 3).label, 'Spells prepared');
eq('a known class says known', allowance('Bard', 3, 4, '2014').label, 'Spells known');
eq('cantrips are previewed apart from spells', allowance('Cleric', 3, 4, '2014', 3, 3).cantripsNext, 4);
eq('a 2024 wizard gains a prepared spell at 4th', allowance('Wizard', 3, 4, '2024', 5, 5).next, 7);
eq('2024 ignores the ability modifier', allowance('Wizard', 3, 4, '2024', 0, 5).next, 7);
eq('an ASI that raises WIS raises the cleric allowance', allowance('Cleric', 4, 5, '2014', 2, 3).next, 8);
eq('a 2014 paladin’s first level has no allowance to show', allowance('Paladin', 1, 2, '2014', 2, 2).now, 0);
eq('a 2014 paladin’s 2nd level previews its first spells', allowance('Paladin', 1, 2, '2014', 2, 2).next, 3);
eq('a non-caster has no allowance preview', allowance('Fighter', 3, 4, '2014'), null);
eq('a level that changes nothing is not marked changed', allowance('Cleric', 7, 7, '2014', 3, 3).changed, false);
eq('a level that adds a spell is marked changed', allowance('Cleric', 7, 8, '2014', 3, 3).changed, true);

/* ---------------------------------------------------------------- */
/* Origin ability increases and spell-level legality                 */
/* ---------------------------------------------------------------- */

const origin = (ruleset, race, background, choice = {}) => api.originGains({ ruleset, race, background, origin: choice });
eq('a 2014 dwarf raises Constitution by 2', origin('2014', 'Dwarf').gains.con, 2);
eq('a 2014 human raises every score by 1', JSON.stringify(origin('2014', 'Human').gains), '{"str":1,"dex":1,"con":1,"int":1,"wis":1,"cha":1}');
eq('a 2014 tiefling raises CHA by 2 and INT by 1', JSON.stringify(origin('2014', 'Tiefling').gains), '{"cha":2,"int":1}');
eq('a 2014 half-orc raises STR by 2 and CON by 1', JSON.stringify(origin('2014', 'Half-Orc').gains), '{"str":2,"con":1}');
eq('a 2014 unknown species adds nothing', Object.keys(origin('2014', 'Gunslinger').gains).length, 0);
eq('a 2014 species has no origin error', origin('2014', 'Dwarf').error, '');
eq('a 2024 background raises two chosen scores', JSON.stringify(origin('2024', '', 'Acolyte', { mode: 'two', first: 'wis', second: 'con' }).gains), '{"wis":2,"con":1}');
eq('a 2024 background can split three +1s', JSON.stringify(origin('2024', '', 'Acolyte', { mode: 'three', first: 'wis', second: 'con', third: 'cha' }).gains), '{"wis":1,"con":1,"cha":1}');
eq('a 2024 background needs its second choice', Boolean(origin('2024', '', 'Acolyte', { mode: 'two', first: 'wis' }).error), true);
eq('a 2024 background needs three choices for +1/+1/+1', Boolean(origin('2024', '', 'Acolyte', { mode: 'three', first: 'wis', second: 'con' }).error), true);
eq('a 2024 background cannot raise one score twice', Boolean(origin('2024', '', 'Acolyte', { mode: 'two', first: 'wis', second: 'wis' }).error), true);
eq('an unknown 2024 background adds nothing without an error', origin('2024', '', 'Haunted One').error, '');
eq('a 2024 background with no choice adds nothing', Object.keys(origin('2024', '', 'Acolyte').gains).length, 0);

const draftScores = (ruleset, race, background, scores, choice) => api.builderScores({ ruleset, race, background, origin: choice, abilities: { scores } });
eq('builder scores add the species increase to the point-buy base', draftScores('2014', 'Dwarf', '', { str: 10, dex: 10, con: 14, int: 10, wis: 10, cha: 10 }).con, 16);
eq('builder scores add a 2024 background increase', draftScores('2024', '', 'Acolyte', { str: 10, dex: 10, con: 10, int: 10, wis: 15, cha: 10 }, { mode: 'two', first: 'wis', second: 'con' }).wis, 17);
eq('builder scores leave an untouched ability alone', draftScores('2014', 'Elf', '', { str: 10, dex: 12, con: 10, int: 10, wis: 10, cha: 10 }).str, 10);

eq('a 1st-level wizard can cast 1st-level spells', api.maxSpellLevel('Wizard', 1, '2014'), 1);
eq('a 3rd-level wizard can cast 2nd-level spells', api.maxSpellLevel('Wizard', 3, '2014'), 2);
eq('a 5th-level wizard can cast 3rd-level spells', api.maxSpellLevel('Wizard', 5, '2014'), 3);
eq('a 20th-level wizard can cast 9th-level spells', api.maxSpellLevel('Wizard', 20, '2014'), 9);
eq('a 2014 paladin has no spell level at 1st', api.maxSpellLevel('Paladin', 1, '2014'), 0);
eq('a 2014 paladin opens at 2nd', api.maxSpellLevel('Paladin', 2, '2014'), 1);
eq('a 2024 paladin casts at 1st', api.maxSpellLevel('Paladin', 1, '2024'), 1);
eq('a warlock’s pact slots are 1st at 1st', api.maxSpellLevel('Warlock', 1, '2024'), 1);
eq('a warlock’s pact slots are 2nd at 3rd', api.maxSpellLevel('Warlock', 3, '2024'), 2);
eq('a warlock’s pact slots stop at 5th', api.maxSpellLevel('Warlock', 20, '2024'), 5);
eq('a fighter has no SRD spell level to police', api.maxSpellLevel('Fighter', 5, '2024'), null);
eq('a 3rd-level wizard is warned about a 3rd-level spell', api.spellLevelWarning('Wizard', 3, '2014', 3), 'A level 3 Wizard has no spell slots above level 2.');
eq('a 5th-level wizard is not warned about a 2nd-level spell', api.spellLevelWarning('Wizard', 5, '2014', 2), '');
eq('a 2014 paladin is warned about any spell at 1st', api.spellLevelWarning('Paladin', 1, '2014', 1), 'A level 1 Paladin has no spell slots yet.');
eq('a fighter’s spell list is left alone', api.spellLevelWarning('Fighter', 5, '2024', 5), '');
eq('pact slots follow the warlock table', [1, 3, 5, 7, 9, 20].map((level) => api.pactSlotLevel(level)).join(','), '1,2,3,4,5,5');
eq('the ASI class feature is recognised', api.isAsiFeature({ name: 'Ability Score Improvement' }), true);
eq('the ASI feat is recognised', api.isAsiFeature({ name: 'Ability Score Improvement' }), true);
eq('another feat is not an ASI', api.isAsiFeature({ name: 'Grappler' }), false);
eq('a missing feature is not an ASI', api.isAsiFeature(null), false);

/* ---------------------------------------------------------------- */
/* Species choices, weapon mastery and subclass levels                */
/* ---------------------------------------------------------------- */

eq('the 2014 dwarf lists its one SRD subrace', api.speciesChoices('Dwarf', '2014').map((entry) => entry.name).join(', '), 'Hill Dwarf');
eq('the 2024 elf lists three lineages', api.speciesChoices('Elf', '2024').length, 3);
eq('the 2024 dragonborn lists ten ancestors', api.speciesChoices('Dragonborn', '2024').length, 10);
eq('a species with no choice lists nothing', api.speciesChoices('Human', '2014').length, 0);
eq('a choice is matched by name', api.speciesChoice('Elf', 'Elven Lineage: Wood Elf', '2024').name, 'Elven Lineage: Wood Elf');
eq('a choice from another species is not found', api.speciesChoice('Elf', 'Hill Dwarf', '2014'), null);
eq('the Drow lineage raises darkvision to 120', api.speciesChoice('Elf', 'Elven Lineage: Drow', '2024').darkvision, 120);
eq('the Infernal legacy is fire resistance', api.speciesChoice('Tiefling', 'Fiendish Legacy: Infernal', '2024').damage, 'fire');
eq('the Abyssal legacy is poison resistance', api.speciesChoice('Tiefling', 'Fiendish Legacy: Abyssal', '2024').damage, 'poison');
eq('the hill dwarf subrace adds +1 WIS', api.speciesChoiceAsi(api.speciesChoice('Dwarf', 'Hill Dwarf', '2014')).wis, 1);
eq('a hill dwarf keeps its species +2 CON and gains +1 WIS', JSON.stringify(api.originGains({ ruleset: '2014', race: 'Dwarf', speciesChoice: 'Hill Dwarf', origin: {} }).gains), '{"con":2,"wis":1}');
eq('a subrace from another species adds nothing', api.originGains({ ruleset: '2014', race: 'Dwarf', speciesChoice: 'High Elf', origin: {} }).gains.wis, undefined);
eq('the choice label follows the edition', api.speciesChoiceLabel('2014'), 'Subrace');
eq('the 2024 label says lineage', api.speciesChoiceLabel('2024'), 'Lineage or ancestry');

eq('a 2024 fighter masters 3 weapons at 1st', api.masteryAllowance('Fighter', 1, '2024'), 3);
eq('a 2024 fighter masters 4 at 4th', api.masteryAllowance('Fighter', 4, '2024'), 4);
eq('a 2024 fighter masters 5 at 10th', api.masteryAllowance('Fighter', 10, '2024'), 5);
eq('a 2024 fighter masters 6 at 16th', api.masteryAllowance('Fighter', 16, '2024'), 6);
eq('a 2024 barbarian masters 2 then 3 then 4', [1, 4, 10].map((level) => api.masteryAllowance('Barbarian', level, '2024')).join(','), '2,3,4');
eq('a 2024 paladin masters 2 at every level', api.masteryAllowance('Paladin', 20, '2024'), 2);
eq('a 2024 rogue masters 2 at every level', api.masteryAllowance('Rogue', 9, '2024'), 2);
eq('a 2014 fighter has no weapon mastery', api.masteryAllowance('Fighter', 10, '2014'), 0);
eq('a 2024 wizard has no weapon mastery', api.masteryAllowance('Wizard', 10, '2024'), 0);
eq('mastered attacks are counted', api.masteredCount([{ mastered: true }, { mastered: false }, {}, { mastered: true }]), 2);
eq('an empty attack list masters nothing', api.masteredCount(null), 0);

eq('a 2014 cleric gets its subclass at 1st', api.subclassLevel('Cleric', '2014'), 1);
eq('a 2014 druid gets its subclass at 2nd', api.subclassLevel('Druid', '2014'), 2);
eq('a 2014 wizard gets its subclass at 2nd', api.subclassLevel('Wizard', '2014'), 2);
eq('a 2014 fighter gets its subclass at 3rd', api.subclassLevel('Fighter', '2014'), 3);
eq('every 2024 class gets its subclass at 3rd', api.subclassLevel('Cleric', '2024'), 3);
eq('an unknown class falls back to 3rd', api.subclassLevel('Gunslinger', '2014'), 3);

// The picker opens on the level that grants the subclass, not before.
const timing = api.subclassTiming;
eq('a 2014 warlock patron is due at 1st', timing('Warlock', 1, '2014').ready, true);
eq('a due subclass carries no note', timing('Warlock', 1, '2014').note, '');
eq('a 2014 sorcerer origin is due at 1st', timing('Sorcerer', 1, '2014').ready, true);
eq('a 2014 fighter waits for 3rd', timing('Fighter', 2, '2014').ready, false);
eq('the waiting note names the level', timing('Fighter', 2, '2014').note, 'Fighter chooses its subclass at 3rd level.');
eq('a 2014 wizard waits out 1st', timing('Wizard', 1, '2014').ready, false);
eq('a 2014 wizard is ready at 2nd', timing('Wizard', 2, '2014').ready, true);
eq('5.5e waits for 3rd even for a warlock', timing('Warlock', 2, '2024').ready, false);
eq('5.5e is ready at 3rd', timing('Warlock', 3, '2024').ready, true);
eq('a homebrew class waits for 3rd', timing('Tinker', 2, '2014').ready, false);
eq('a blank class still names a level', timing('', 1, '2014').note, 'This class chooses its subclass at 3rd level.');
eq('a low level is clamped to 1st', timing('Fighter', 0, '2014').level, 1);
eq('ordinals read 1st through 23rd', [1, 2, 3, 4, 11, 12, 13, 21, 22, 23].map(api.ordinal).join(','),
  '1st,2nd,3rd,4th,11th,12th,13th,21st,22nd,23rd');

/* ---------------------------------------------------------------- */
/* Magic items, experience and inspiration                            */
/* ---------------------------------------------------------------- */

eq('the 2014 magic-item library has 362 entries', api.itemsData().length, 362);
api.setState({ abilities: {}, skillProfs: {}, meta: { level: 1, ruleset: '2024' } });
eq('the 2024 magic-item library has 262 entries', api.itemsData().length, 262);
const adamantine = api.itemsData().find((item) => item.name === 'Adamantine Armor');
eq('Adamantine Armor is armor', adamantine.type, 'Armor');
eq('Adamantine Armor is uncommon', adamantine.rarity, 'Uncommon');
eq('Adamantine Armor needs no attunement', adamantine.attunement, false);
ok('Adamantine Armor carries its printed text', /critical hit against you becomes a normal hit/i.test(adamantine.desc));
eq('the 2024 healing potions vary by rarity', api.itemsData().find((item) => item.name === 'Potions of Healing').rarity, 'Rarity Varies');
eq('the 2014 cloak of protection needs attunement', api.itemsData().find((item) => item.name === 'Cloak of Protection').attunement, true);
eq('the 2014 ring of invisibility needs attunement', api.itemsData().find((item) => item.name === 'Ring of Invisibility').attunement, true);

eq('the XP table starts at 0', api.XP_THRESHOLDS[0], 0);
eq('level 2 begins at 300 XP', api.XP_THRESHOLDS[1], 300);
eq('level 5 begins at 6,500 XP', api.XP_THRESHOLDS[4], 6500);
eq('level 20 begins at 355,000 XP', api.XP_THRESHOLDS[19], 355000);
eq('the XP table is ascending', api.XP_THRESHOLDS.every((value, index, all) => index === 0 || value > all[index - 1]), true);
eq('halfway to level 2 is 150 / 300', JSON.stringify(api.xpProgress(1, 150)), '{"base":0,"next":300,"into":150,"need":300,"pct":50,"atMax":false,"enough":false}');
eq('XP below the level floor does not go negative', api.xpProgress(5, 100).into, 0);
eq('enough XP for the next level is flagged', api.xpProgress(2, 900).enough, true);
eq('a 20th-level sheet is at the top', api.xpProgress(20, 400000).atMax, true);

api.setState({ abilities: {}, skillProfs: {}, meta: { level: 1, ruleset: '2014' } });
eq('2014 calls it Inspiration', api.inspirationLabel(), 'Inspiration');
api.setState({ abilities: {}, skillProfs: {}, meta: { level: 1, ruleset: '2024' } });
eq('2024 calls it Heroic Inspiration', api.inspirationLabel(), 'Heroic Inspiration');

/* ---------------------------------------------------------------- */
/* Starting a character                                               */
/* ---------------------------------------------------------------- */

const blank = api.blankState();
eq('a blank sheet names no class', blank.meta.className, '');
eq('a blank sheet names no species', blank.meta.race, '');
eq('a blank sheet names no subclass', blank.meta.subclass, '');
eq('a blank sheet names no background', blank.meta.background, '');
eq('a blank sheet starts at level 1', blank.meta.level, 1);
eq('a blank sheet starts every ability at 10', JSON.stringify(blank.abilities), '{"str":10,"dex":10,"con":10,"int":10,"wis":10,"cha":10}');
eq('a blank sheet has no attacks', blank.attacks.length, 0);
eq('a blank sheet has no inventory', blank.inventory.length, 0);
eq('a blank sheet has no features', blank.features.length, 0);
eq('a blank sheet has no spells', blank.spellcasting.spells.length, 0);
eq('a blank sheet has no skill proficiencies', api.SKILLS.every((skill) => blank.skillProfs[skill.key] === 0), true);
eq('a blank sheet has no save proficiencies', api.ABILITIES.every((ability) => blank.saveProfs[ability.key] === false), true);
eq('a blank sheet has 10 HP', [blank.combat.curHp, blank.combat.maxHp].join('/'), '10/10');
eq('a blank sheet is still a legal sheet to normalize', JSON.stringify(api.normalize(blank).meta).length > 0, true);
eq('the prepared default sheet is unchanged', api.defaultState().meta.className, 'Fighter');
eq('the prepared default sheet still has its kit', api.defaultState().inventory.length, 3);

/* ---------------------------------------------------------------- */
/* A second tab's character, and the start screen                     */
/* ---------------------------------------------------------------- */

eq('a tab with nothing saved has nothing to adopt', api.adoptSavedCharacter(), false);
eq('and still has no character', api.getHasCharacter(), false);

// Another tab creates the first character while this one is on the start screen.
localStorage.setItem(api.STORAGE_KEY, JSON.stringify({
  meta: { name: 'From Tab A', className: 'Rogue', level: 3 },
}));
eq('a sheet saved by another tab is noticed', api.hasSavedSheet(), true);
eq('and adopted before anything can replace it', api.adoptSavedCharacter(), true);
eq('the start screen now has a character to protect', api.getHasCharacter(), true);
eq('the adopted character is the one the other tab made', api.getState().meta.name, 'From Tab A');
eq('the adopted class comes with it', api.getState().meta.className, 'Rogue');
eq('the adopted level comes with it', api.getState().meta.level, 3);
eq('a full sheet is filled in from the defaults', api.getState().combat.curHp, 12);
eq('adopting a second time changes nothing', api.adoptSavedCharacter(), false);

// A tab that already holds a character is the sheet's own warning, not this.
api.setHasCharacter(true);
eq('a tab showing a character does not adopt', api.adoptSavedCharacter(), false);
eq('and leaves that character alone', api.getState().meta.name, 'From Tab A');

// With no save anywhere, a new sheet still needs no confirmation.
localStorage.data = {};
api.setHasCharacter(false);
eq('a cleared browser has nothing to adopt', api.adoptSavedCharacter(), false);
eq('and no character to protect', api.getHasCharacter(), false);

/* ---------------------------------------------------------------- */
/* Save history survives a write from another tab                     */
/* ---------------------------------------------------------------- */

const point = (id, at, name) => ({ id, at, reason: 'Test', sheet: { meta: { name } } });

localStorage.data = {};
api.setRestorePoints([]);
api.writeRestorePoints([point('mine-1', 2000, 'Mine')]);
eq('a restore point is written', api.readRestorePoints().length, 1);
eq('and this tab now holds it', api.getRestorePoints().length, 1);

// The other tab appends its own point to the list it read.
localStorage.setItem(api.HISTORY_KEY, JSON.stringify([
  point('theirs-1', 3000, 'Theirs'),
  ...api.readRestorePoints(),
]));
api.writeRestorePoints([point('mine-2', 4000, 'Mine again')]);
eq('a write keeps the other tab\'s restore points',
  api.readRestorePoints().map((entry) => entry.id).join(','), 'mine-2,theirs-1,mine-1');
eq('the newest point leads the list', api.readRestorePoints()[0].id, 'mine-2');
eq('and this tab holds the merged list', api.getRestorePoints().length, 3);

// A point both tabs already hold is written once.
api.writeRestorePoints([point('theirs-1', 3000, 'Theirs'), point('mine-3', 5000, 'Newest')]);
eq('a point both tabs hold appears once',
  api.readRestorePoints().filter((entry) => entry.id === 'theirs-1').length, 1);
eq('and the newest still leads', api.readRestorePoints()[0].id, 'mine-3');

// A restore that consumes a point keeps it gone even though storage still had it.
api.writeRestorePoints([point('mine-4', 6000, 'After restore')], ['mine-3']);
eq('a restored point leaves history',
  api.readRestorePoints().some((entry) => entry.id === 'mine-3'), false);
eq('the other points are kept',
  api.readRestorePoints().some((entry) => entry.id === 'theirs-1'), true);

// Twenty is still the cap once the lists are merged.
localStorage.data = {};
api.setRestorePoints([]);
localStorage.setItem(api.HISTORY_KEY, JSON.stringify(
  Array.from({ length: 24 }, (_, index) => point(`old-${index}`, 1000 - index, `Old ${index}`)),
));
api.writeRestorePoints([point('fresh', 9999, 'Fresh')]);
eq('a merged history is still capped', api.readRestorePoints().length, api.HISTORY_LIMIT);
eq('and keeps the point this tab just made', api.readRestorePoints()[0].id, 'fresh');

/* ---------------------------------------------------------------- */
/* A save another tab got to first is refused                        */
/* ---------------------------------------------------------------- */

localStorage.data = {};
const tabA = JSON.stringify({ meta: { name: 'Tab A', level: 1 } });
localStorage.setItem(api.STORAGE_KEY, tabA);
api.setSeenSheetRaw(tabA);
api.setState({ meta: { name: 'Tab A', level: 1 } });
eq('a tab that just read the sheet has no conflict', api.sheetWriteConflict(), false);
eq('so its save writes', api.storeSheet(), 'saved');
eq('and is the stored sheet', JSON.parse(localStorage.getItem(api.STORAGE_KEY)).meta.name, 'Tab A');
eq('a save this tab made is not a conflict', api.sheetWriteConflict(), false);

// Another tab saves after this one last read.
const tabAAgain = JSON.stringify({ meta: { name: 'Tab A again', level: 3 } });
localStorage.setItem(api.STORAGE_KEY, tabAAgain);
api.setState({ meta: { name: 'Tab B', level: 4 } });
eq('a write from another tab is a conflict', api.sheetWriteConflict(), true);
eq('this tab\'s save is refused', api.storeSheet(), 'blocked');
eq('and the other tab\'s sheet is left alone', localStorage.getItem(api.STORAGE_KEY), tabAAgain);
eq('this tab still holds its own sheet in memory', api.getState().meta.name, 'Tab B');
eq('and nothing was stamped as seen', api.sheetWriteConflict(), true);

// "Keep this tab" settles it and the save goes through.
api.claimSheet();
eq('keeping this tab clears the conflict', api.sheetWriteConflict(), false);
eq('and its save writes', api.storeSheet(), 'saved');
eq('over the other tab\'s version', JSON.parse(localStorage.getItem(api.STORAGE_KEY)).meta.name, 'Tab B');
eq('a refused save never claims the other version as seen',
  api.getSeenSheetRaw(), localStorage.getItem(api.STORAGE_KEY));

// "Load other version" claims the sheet it just adopted.
api.setSeenSheetRaw(tabAAgain);
localStorage.setItem(api.STORAGE_KEY, tabAAgain);
eq('reading the other version settles the conflict', api.sheetWriteConflict(), false);
eq('and the save path asks the guard first', /sheetWriteConflict\(\)/.test(api.storeSheet.toString()), true);
eq('while saveNow reports a refused save', /blocked/.test(api.saveNow.toString()), true);

/* ---------------------------------------------------------------- */
/* Report                                                            */
/* ---------------------------------------------------------------- */

/* 10. a worker handover: first install or a release this tab has not loaded */
{
  eq('a page that was already controlled reads a handover as a release', api.handoverOutcome(true), 'release');
  eq('a page that loaded before any worker reads its first install as an install', api.handoverOutcome(false), 'install');
  // The flag only goes up: the tab is controlled from the first handover on, so
  // the next release in the same tab is announced instead of skipped.
  let flag = false;
  const seen = [];
  for (const next of ['install', 'release', 'release']) {
    const outcome = api.handoverOutcome(flag);
    flag = true;
    seen.push(outcome);
    eq(`handover ${seen.length} after loading with no worker`, outcome, next);
  }
}

/* 11. the session journal: what a reload keeps, and the cap that bounds it */
{
  const sheet = { journal: [] };
  api.journalAdd(sheet, 'rest', '  Long rest: HP restored to 20  ', 1000);
  eq('a rest is journaled with its time and kind',
    `${sheet.journal[0].at}/${sheet.journal[0].kind}/${sheet.journal[0].text}`, '1000/rest/Long rest: HP restored to 20');
  eq('a blank line is not journaled', api.journalAdd(sheet, 'roll', '   ', 2000).length, 1);
  eq('a sheet with no journal yet starts one', api.journalAdd({}, 'hp', 'Took 4 damage').length, 1);

  // A long session: the cap drops the oldest entries, never the newest ones,
  // and the whole journal stays a small part of a browser's store.
  const long = { journal: [] };
  for (let i = 1; i <= 400; i += 1) api.journalAdd(long, 'roll', `Roll ${i}: 1d20 = ${i} — ${'x'.repeat(120)}`, i);
  eq('the journal is capped', long.journal.length, api.JOURNAL_LIMIT);
  ok('the oldest entries are the ones dropped', long.journal[0].text.startsWith('Roll 101:'), long.journal[0].text);
  ok('the newest entry is the last one', long.journal[long.journal.length - 1].text.startsWith('Roll 400:'));
  const bytes = JSON.stringify(long.journal).length;
  ok('a full journal is a small part of a browser store', bytes < 128 * 1024, `${bytes} bytes for ${long.journal.length} entries`);

  const dirty = api.defaultState();
  dirty.journal = [
    { at: 5000, kind: 'rest', text: ' Short rest ' },
    { at: 'later', kind: 'nonsense', text: '  ' },
    { kind: 'cast', text: 'Fireball' },
    'plain line',
  ];
  const clean = api.normalize(dirty);
  eq('normalize keeps known kinds and drops empty lines', clean.journal.map((entry) => entry.kind).join(','), 'rest,cast,note');
  eq('normalize trims the text', clean.journal[0].text, 'Short rest');
  eq('normalize gives a line with no time the epoch', clean.journal[1].at, 0);
  eq('normalize caps a hand-edited journal',
    api.normalize({ ...dirty, journal: Array.from({ length: 400 }, (_, i) => ({ at: i, kind: 'roll', text: `r${i}` })) }).journal.length,
    api.JOURNAL_LIMIT);

  const now = new Date(2026, 4, 3, 18, 30).getTime();
  eq('a same-day entry shows only its time', api.journalWhen(new Date(2026, 4, 3, 14, 5).getTime(), now), '14:05');
  eq('an older entry carries its day', api.journalWhen(new Date(2026, 4, 1, 9, 7).getTime(), now), 'May 1, 09:07');
  eq('a last-year entry carries the year', api.journalWhen(new Date(2025, 11, 31, 23, 59).getTime(), now), 'Dec 31, 2025, 23:59');

  const session = [
    { at: 1000, kind: 'session', text: 'New session' },
    { at: 2000, kind: 'roll', text: 'a' },
    { at: 3000, kind: 'rest', text: 'b' },
    { at: 4000, kind: 'session', text: 'New session' },
    { at: 5000, kind: 'roll', text: 'c' },
    { at: 6000, kind: 'cast', text: 'd' },
    { at: 7000, kind: 'slot', text: 'Level 1 slot spent' },
    { at: 7100, kind: 'slot', text: 'Pact slot spent' },
    { at: 7200, kind: 'slot', text: 'Level 1 slot handed back' },
    { at: 7300, kind: 'condition', text: 'Condition: prone' },
    { at: 7400, kind: 'condition', text: 'Exhaustion 1' },
    { at: 7500, kind: 'condition', text: 'Condition ended: prone' },
    { at: 7600, kind: 'condition', text: 'Inspiration gained' },
    { at: 7650, kind: 'condition', text: 'Heroic Inspiration spent' },
    { at: 7700, kind: 'item', text: 'Used one Arrow' },
    { at: 7800, kind: 'item', text: 'Handed back one Arrow' },
  ];
  eq('a session starts after its last marker', api.journalSession(session).map((entry) => entry.kind).join(','),
    'roll,cast,slot,slot,slot,condition,condition,condition,condition,condition,item,item');
  eq('a journal with no marker is one session', api.journalSession(session.slice(1, 3)).length, 2);
  const recap = api.journalRecap(api.journalSession(session));
  eq('the recap counts what happened',
    [recap.rolls, recap.casts, recap.rests, recap.hp, recap.levels].join(','), '1,1,0,0,0');
  eq('the recap counts spent slots, condition changes and used items',
    [recap.slots, recap.conditions, recap.items].join(','), '2,3,1');
  eq('a slot handed back or an item put away is not a spend', recap.items, 1);
  eq('the recap line leaves the empty counts out', api.journalRecapText(recap),
    '1 roll · 1 cast · 2 slots spent · 3 condition changes · 1 item used');
  eq('one of each reads as one on the line',
    api.journalRecapText({ slots: 1, conditions: 1, items: 1 }), '1 slot spent · 1 condition change · 1 item used');
  eq('a recap with no spends keeps its old line', api.journalRecapText({ rolls: 2 }), '2 rolls');
  eq('an empty session has no recap', api.journalRecap([]), null);

  // The journal card's own filter is a view over the kept entries: it narrows
  // the list and the printed journal, and leaves the entries (and the recap,
  // which is counted from the unfiltered session) alone.
  const filteredEntries = [
    { at: 1000, kind: 'rest', text: 'Short rest: 4 HP' },
    { at: 2000, kind: 'roll', text: 'Perception: d20 12 + 3 = 15' },
    { at: 3000, kind: 'roll', text: 'Manticore attack: d20 9 + 5 = 14' },
    { at: 4000, kind: 'cast', text: 'Fireball' },
    { at: 5000, kind: 'roll', text: 'Manticore claw damage: 2d6 + 3 = 11' },
  ];
  eq('an empty filter shows every entry, newest first',
    api.journalVisibleEntries(filteredEntries, { query: '', kind: 'all' }).map((entry) => entry.at).join(','),
    '5000,4000,3000,2000,1000');
  eq('the query matches the line and ignores case',
    api.journalVisibleEntries(filteredEntries, { query: 'MANTICORE', kind: 'all' }).map((entry) => entry.at).join(','),
    '5000,3000');
  eq('every word in the query has to appear',
    api.journalVisibleEntries(filteredEntries, { query: 'manticore claw', kind: 'all' }).map((entry) => entry.at).join(','),
    '5000');
  eq('the kind filter keeps only that kind',
    api.journalVisibleEntries(filteredEntries, { query: '', kind: 'roll' }).length, 3);
  eq('the query and the kind narrow together',
    api.journalVisibleEntries(filteredEntries, { query: 'manticore', kind: 'roll' }).length, 2);
  eq('a filter that matches nothing is empty, not everything',
    api.journalVisibleEntries(filteredEntries, { query: 'dragon', kind: 'all' }).length, 0);
  eq('filtering leaves the journal itself alone', filteredEntries.length, 5);
  eq('whitespace alone is not a filter', api.journalFilterActive({ query: '  ', kind: 'all' }), false);
  eq('a query makes the filter active', api.journalFilterActive({ query: ' manticore ', kind: 'all' }), true);
  eq('a kind makes the filter active', api.journalFilterActive({ query: '', kind: 'roll' }), true);
  eq('every journal kind has a name in the picker',
    api.JOURNAL_KINDS.filter((kind) => !api.JOURNAL_FILTER_KINDS.some(([value]) => value === kind)).join(','), '');
  eq('the filter reads back in words', api.journalFilterSummary({ query: 'manticore', kind: 'roll' }),
    'rolls matching “manticore”');
  eq('a kind alone reads as its name', api.journalFilterSummary({ query: '', kind: 'rest' }), 'rests');
  eq('an empty filter has no words', api.journalFilterSummary({ query: '', kind: 'all' }), '');
  eq('a stamp carries the day', api.journalDate(new Date(2026, 11, 7, 9, 5).getTime()), '2026-12-07 09:05');
  const markdown = api.journalMarkdown([{ at: new Date(2026, 11, 7, 9, 5).getTime(), text: 'Long rest' }], 'Card Probe');
  ok('markdown names the character and stamps the line',
    markdown.startsWith('# Card Probe') && markdown.includes('- 2026-12-07 09:05 — Long rest'), markdown);
  eq('normalize keeps a session marker',
    api.normalize({ ...api.defaultState(), journal: [{ at: 1, kind: 'session', text: 'New session' }] }).journal[0].kind,
    'session');

  const point = api.restoreSnapshot({ meta: { name: 'Card Probe' }, journal: [{ at: 1, kind: 'roll', text: 'x' }] });
  eq('a restore point keeps the character', point.meta.name, 'Card Probe');
  ok('a restore point drops the journal', !Object.prototype.hasOwnProperty.call(point, 'journal'));
  const original = { journal: [{ at: 1, kind: 'roll', text: 'x' }] };
  api.restoreSnapshot(original);
  eq('making a restore point leaves the sheet alone', original.journal.length, 1);

  const payloadBytes = Uint8Array.from([0, 1, 2, 250, 251, 252, 253, 254, 255]);
  const encoded = api.toBase64Url(payloadBytes);
  ok('a share payload is URL-safe', /^[A-Za-z0-9_-]+$/.test(encoded), encoded);
  eq('a share payload round-trips', Array.from(api.fromBase64Url(encoded)).join(','), Array.from(payloadBytes).join(','));
  eq('an empty payload round-trips', api.fromBase64Url(api.toBase64Url(new Uint8Array(0))).length, 0);
  eq('a link under the cap is decoded', api.shareLinkBytes(encoded).length, payloadBytes.length);
  let refusal = '';
  try {
    api.shareLinkBytes('A'.repeat(api.SHARE_LINK_MAX + 1));
  } catch (error) {
    refusal = error.message;
  }
  eq('a share link over the cap is refused before it is decoded', refusal, 'too large');
  let blankRefusal = '';
  try {
    api.shareLinkBytes('');
  } catch (error) {
    blankRefusal = error.message;
  }
  eq('an empty share payload is refused', blankRefusal, 'empty');

  // Undo must not reach across a replaced sheet: a new character, an import,
  // a restore or a shared link leaves nothing on the stack to bring back.
  api.setUndoStack([{ label: 'rename', sheet: { a: 1 } }, { label: 'rest', sheet: { b: 2 } }]);
  eq('actions are remembered for undo', api.getUndoDepth(), 2);
  api.clearUndo();
  eq('replacing the sheet clears the undo stack', api.getUndoDepth(), 0);
  ok('undo never reaches into History',
    !/restoreHistory\(/.test(api.undoLast.toString()), api.undoLast.toString());

  /* A pip row speaks as one group: the label carries what it counts and how
     many are spent, and each pip carries only its own state. These read the
     rendered templates in app.js, so a row cannot lose its name unnoticed. */
  const markup = (needle, label) => ok(label, source.includes(needle), `app.js is missing ${needle}`);
  markup('aria-label="Level ${index + 1} spell slots: ${used} of ${total} spent"',
    'a spell-slot pip row is a group labelled with its count');
  markup('aria-label="Slot ${pipIndex + 1}, ${pipIndex < used ? \'spent\' : \'available\'}"',
    'a spell-slot pip gives its own state');
  markup('aria-label="Pact Magic slots: ${pact.used} of ${pact.total} spent"',
    'a Pact Magic pip row is a group labelled with its count');
  markup('aria-label="Pact slot ${pipIndex + 1}, ${pipIndex < pact.used ? \'spent\' : \'available\'}"',
    'a Pact Magic pip gives its own state');
  markup('aria-label="${title}: ${count} of 3 marked"',
    'a death-save pip row is a group labelled with its count');
  markup('aria-label="${one} ${index + 1}, ${index < count ? \'marked\' : \'not marked\'}"',
    'a death-save pip says whether it is marked');
  markup('aria-label="${esc(resource.name)}: ${unlimited ? \'unlimited\' : `${used} of ${max} spent`}"',
    'a class-resource pip row is a group labelled with its count');
  markup('aria-label="Use ${pipIndex + 1}, ${pipIndex < used ? \'spent\' : \'available\'}"',
    'a class-resource pip gives its own state');
  ok('every pip is a button with an accessible name',
    !/<button[^>]*class="pip[^"]*"(?![^>]*aria-label)/.test(source));

  /* The five stops a turn reaches for, each one an anchor onto a real id. */
  for (const [href, id] of [['#combat-hp', 'combat-hp'], ['#saving-throws', 'saving-throws'],
    ['#spell-slots', 'spell-slots'], ['#spell-list', 'spell-list'], ['#journal', 'journal']]) {
    ok(`the ${href} jump link has a target`, source.includes(`href="${href}"`) && source.includes(`id="${id}"`));
  }
  ok('a jump target takes focus so the reader lands on it', source.includes('id="spell-slots" role="group" aria-label="Spell slots" tabindex="-1"'));

  /* The D&D Beyond import result names every field it could not map, and an
     imported spell outside the SRD shows its own description. */
  markup('<h3>Fields not mapped${unmapped.length ? ` (${unmapped.length})` : \'\'}</h3>',
    'the import result panel heads the list of fields not mapped');
  markup('<h3>Modifiers not carried${modifiers.length ? ` (${report.modifiersNotAppliedTotal || modifiers.length})` : \'\'}</h3>',
    'the import result panel heads the list of modifiers not carried');
  markup('${item.label ? ` — ${esc(item.label)}` : \'\'}',
    'an unmapped field shows its label beside the path');
  markup('${entry.notes ? `<details class="item-detail spell-note"><summary>Description</summary><p>${esc(entry.notes)}</p></details>` : \'\'}',
    'a spell with notes shows its description');
  markup('${entry.notes ? `<span class="print-pack-note">${esc(entry.notes)}</span>` : \'\'}',
    'a spell with notes prints its description');
  markup('data-import-result-action="close"',
    'the import result panel has a close control');
  markup('auditOverlay, importResultOverlay]',
    'the import result panel blocks sheet shortcuts while open');
  markup('if (ddbCharacterData(parsed)) {',
    'the import handler recognises a D&D Beyond character file');
  markup('A JSON backup, a saved D&D Beyond character (v5), or a CSV from this sheet.',
    'the start screen mentions the D&D Beyond import');
}

if (failures.length) {
  console.error(`FAIL — ${failures.length} of ${checks} checks failed\n`);
  for (const failure of failures.slice(0, 40)) console.error(`  - ${failure}`);
  if (failures.length > 40) console.error(`  ... and ${failures.length - 40} more`);
  process.exit(1);
}

console.log(`PASS — ${checks.toLocaleString('en-US')} checks`);
console.log(`  grid: ${(api.SKILLS.length * 20 * 30 * 3).toLocaleString('en-US')} skill/level/score/rank combinations vs an independent oracle`);
console.log(`  ${api.SKILLS.length} skills mapped to the right ability, proficiency bands 1-20, passive Perception`);
console.log('  2024 exhaustion −2 per level, 2014 exhaustion disadvantage by check/save, advantage keeps the right die');
console.log('  hit-die averages and per-level hit points, hit dice reconciled with level');
console.log('  class features filtered by class and level, catch-up gaps collapsed by option group');
console.log('  point-buy costs and budget, standard-array validity, builder drafts and prefills');
console.log('  magic weapon bonuses in attacks and damage, builder HP, AC and weapon maths');
console.log('  drafted attacks rebuilt from the class, level and scores they were built with');
console.log('  normalize() clamps levels 1-20, scores 1-30, ranks 0-2 and is idempotent');
console.log('  conditions by key in both printings, the rules that differ, caveats that ride with a roll');
console.log('  the exhaustion line under each edition, and concentration save DCs of 10 or half the damage taken');
console.log('  attacks per action: one d20 each, a 1-8 clamp, and one attack unless the row says more');
console.log('  d20 tests from a fixed roll (advantage, crit notes, exhaustion) and timed-effect rounds');
console.log('  weapon properties, spell stat lines, and spending a consumable one at a time');
console.log('  priced spell components: spent when consumed, named when held, named as missing with their price');
  console.log('  class resources: Rage, Ki/Focus, Channel Divinity, Wild Shape, Second Wind, Action Surge, Indomitable,');
  console.log('  Bardic Inspiration, Sorcery points, Arcane Recovery and Stroke of Luck at every level of both SRDs');
  console.log('  level up: ASI +2/+1 choices, cap at 20, and the prepared/known preview across a level');
console.log('  restore points merge across tabs by id, newest first, capped at 20, and a consumed point stays gone');
console.log('  a sheet save is refused when another tab wrote first, and claimed only by Keep this tab or Load other version');
console.log('  the session journal: kinds, timestamps, a 300-entry cap that drops the oldest and its size on disk');
console.log('  spells known and prepared: all eight casters at 1st, 5th, 10th, 15th and 20th of both SRDs, with');
  console.log('  the 2014 ability-modifier formulas, cantrip allowances and how a spell list is counted');
