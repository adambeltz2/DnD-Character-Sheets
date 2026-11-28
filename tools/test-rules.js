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

const constants = ['num', 'clamp', 'uid', 'isObject', 'ABILITIES', 'SKILLS', 'RULESETS', 'abilityMod', 'profBonus'];
const functions = ['skillBonus', 'normalize'];

const code = [
  ...constants.map((name) => declaration(`const ${name} =`)),
  ...functions.map((name) => functionDeclaration(name)),
  'let state = { abilities: {}, skillProfs: {}, meta: { level: 1 } };',
  'const api = {',
  '  num, clamp, uid, isObject, ABILITIES, SKILLS, RULESETS, abilityMod, profBonus, skillBonus, normalize,',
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
/* 5. normalize() keeps out-of-range values inside the rules          */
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
/* Report                                                            */
/* ---------------------------------------------------------------- */

if (failures.length) {
  console.error(`FAIL — ${failures.length} of ${checks} checks failed\n`);
  for (const failure of failures.slice(0, 40)) console.error(`  - ${failure}`);
  if (failures.length > 40) console.error(`  ... and ${failures.length - 40} more`);
  process.exit(1);
}

console.log(`PASS — ${checks.toLocaleString('en-US')} checks`);
console.log(`  grid: ${(api.SKILLS.length * 20 * 30 * 3).toLocaleString('en-US')} skill/level/score/rank combinations vs an independent oracle`);
console.log(`  ${api.SKILLS.length} skills mapped to the right ability, proficiency bands 1-20, passive Perception`);
console.log('  normalize() clamps levels 1-20, scores 1-30, ranks 0-2 and is idempotent');
