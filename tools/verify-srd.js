#!/usr/bin/env node
/*
 * Checks the bundled SRD datasets in srd-2014.js and srd-2024.js.
 *
 *   node tools/verify-srd.js
 *
 * Exits 0 when the data is clean, 1 with a list of problems otherwise. No
 * dependencies; it parses the JSON payload directly so a syntax error in a
 * data file is reported instead of crashing the browser later.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const EDITIONS = ['2014', '2024'];
const SPELL_LEVELS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const ARMOR_CATEGORIES = ['Light', 'Medium', 'Heavy', 'Shield'];
const CLASSES = [
  'Barbarian', 'Bard', 'Cleric', 'Druid', 'Fighter', 'Monk',
  'Paladin', 'Ranger', 'Rogue', 'Sorcerer', 'Warlock', 'Wizard',
];

// Ability Score Improvement levels per class, by edition (SRD 5.1 / 5.2.1).
const ASI_LEVELS = {
  2014: {
    Barbarian: [4, 8, 12, 16, 19], Bard: [4, 8, 12, 16, 19], Cleric: [4, 8, 12, 16, 19],
    Druid: [4, 8, 12, 16, 19], Fighter: [4, 6, 8, 12, 14, 16, 19], Monk: [4, 8, 12, 16, 19],
    Paladin: [4, 8, 12, 16, 19], Ranger: [4, 8, 12, 16, 19], Rogue: [4, 8, 10, 12, 16, 19],
    Sorcerer: [4, 8, 12, 16, 19], Warlock: [4, 8, 12, 16, 19], Wizard: [4, 8, 12, 16, 19],
  },
  2024: {
    Barbarian: [4, 8, 12, 16], Bard: [4, 8, 12, 16], Cleric: [4, 8, 12, 16],
    Druid: [4, 8, 12, 16], Fighter: [4, 6, 8, 12, 14, 16], Monk: [4, 8, 12, 16],
    Paladin: [4, 8, 12, 16], Ranger: [4, 8, 12, 16], Rogue: [4, 8, 10, 12, 16],
    Sorcerer: [4, 8, 12, 16], Warlock: [4, 8, 12, 16], Wizard: [4, 8, 12, 16],
  },
};

const problems = [];
const fail = (where, message) => problems.push(`${where}: ${message}`);

function load(edition) {
  const file = `srd-${edition}.js`;
  const raw = fs.readFileSync(path.join(root, file), 'utf8');
  const marker = raw.indexOf('window.SRD[');
  const assign = raw.indexOf(' = ', marker);
  if (marker === -1 || assign === -1) {
    fail(file, 'no window.SRD[...] = assignment found');
    return null;
  }
  try {
    return JSON.parse(raw.slice(assign + 3).replace(/;\s*$/, ''));
  } catch (error) {
    fail(file, `payload is not valid JSON (${error.message})`);
    return null;
  }
}

const isText = (value) => typeof value === 'string' && value.trim().length > 0;
const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);
const isCost = (cost) => cost && isNumber(cost.quantity) && /^(cp|sp|ep|gp|pp)$/.test(cost.unit);

/* Text scraped out of a PDF picks up line-break artefacts. These catch the
   two that reached the data before: "10foot" and "lev- els". */
function checkText(where, value) {
  if (typeof value !== 'string') return;
  if (/[A-Za-z]-\s+[A-Za-z]/.test(value)) fail(where, `hyphen split by a space: "${value.slice(0, 60)}"`);
  if (/\d(foot|feet)\b/.test(value)) fail(where, `missing hyphen before foot/feet: "${value.slice(0, 60)}"`);
  if (/Component:|Range:|Duration:|Casting Time:/.test(value)) fail(where, `field label merged into text: "${value.slice(0, 60)}"`);
  if (/\s{2,}/.test(value)) fail(where, 'repeated spaces');
  if (value !== value.trim()) fail(where, 'leading or trailing space');
}

function checkSpells(edition, spells) {
  const names = new Set();
  spells.forEach((spell, index) => {
    const where = `${edition} spells[${index}] ${spell.name || '(unnamed)'}`;
    if (!isText(spell.name)) fail(where, 'missing name');
    if (names.has(spell.name)) fail(where, 'duplicate name');
    names.add(spell.name);
    if (!SPELL_LEVELS.includes(spell.level)) fail(where, `bad level ${JSON.stringify(spell.level)}`);
    for (const field of ['school', 'time', 'range', 'comp', 'duration', 'desc']) {
      if (!isText(spell[field])) fail(where, `missing ${field}`);
    }
    if (!Array.isArray(spell.classes) || !spell.classes.length) fail(where, 'missing classes');
    if (typeof spell.concentration !== 'boolean') fail(where, 'concentration must be boolean');
    if (typeof spell.ritual !== 'boolean') fail(where, 'ritual must be boolean');
    for (const field of ['name', 'school', 'time', 'range', 'comp', 'duration', 'desc']) checkText(where, spell[field]);
    // `dice` is usually NdM+mod, but a few spells (Guardian of Faith) deal flat damage.
    if (spell.dice !== undefined && !/^(\d+d\d+|\d+)/.test(String(spell.dice))) fail(where, `unreadable dice ${JSON.stringify(spell.dice)}`);
  });
}

function checkWeapons(edition, weapons) {
  const names = new Set();
  weapons.forEach((weapon, index) => {
    const where = `${edition} weapons[${index}] ${weapon.name || '(unnamed)'}`;
    if (!isText(weapon.name)) fail(where, 'missing name');
    if (names.has(weapon.name)) fail(where, 'duplicate name');
    names.add(weapon.name);
    if (!['Melee', 'Ranged'].includes(weapon.range)) fail(where, `bad range ${JSON.stringify(weapon.range)}`);
    if (!isText(weapon.category)) fail(where, 'missing category');
    if (!Array.isArray(weapon.props)) fail(where, 'props must be an array');
    if (!isCost(weapon.cost)) fail(where, 'cost must be {quantity, unit}');
    if (!isNumber(weapon.weight)) fail(where, 'weight must be a number');
    const noDamage = (weapon.props || []).includes('Special');
    if (!noDamage) {
      if (!isText(weapon.dmg)) fail(where, 'missing damage dice');
      if (!isText(weapon.dtype)) fail(where, 'missing damage type');
    }
    if (weapon.range === 'Melee' && !isNumber(weapon.rangeNormal)) fail(where, 'melee weapon needs rangeNormal');
    if (props(weapon).includes('Versatile') && !isText(weapon.versatile)) fail(where, 'versatile property without a die');
    if (props(weapon).includes('Thrown') && !isText(weapon.throw)) fail(where, 'thrown property without a range');
    checkText(where, weapon.name);
  });
}

const props = (weapon) => (Array.isArray(weapon.props) ? weapon.props : []);

function checkArmor(edition, armor) {
  const names = new Set();
  armor.forEach((item, index) => {
    const where = `${edition} armor[${index}] ${item.name || '(unnamed)'}`;
    if (!isText(item.name)) fail(where, 'missing name');
    if (names.has(item.name)) fail(where, 'duplicate name');
    names.add(item.name);
    if (!ARMOR_CATEGORIES.includes(item.category)) fail(where, `bad category ${JSON.stringify(item.category)}`);
    if (!isText(item.ac)) fail(where, 'missing ac');
    if (!isCost(item.cost)) fail(where, 'cost must be {quantity, unit}');
    if (!isNumber(item.weight)) fail(where, 'weight must be a number');
    if (typeof item.stealth !== 'boolean') fail(where, 'stealth must be boolean');
    if (!isNumber(item.strMin)) fail(where, 'strMin must be a number');
  });
}

function checkGear(edition, gear) {
  const names = new Set();
  gear.forEach((item, index) => {
    const where = `${edition} gear[${index}] ${item.name || '(unnamed)'}`;
    if (!isText(item.name)) fail(where, 'missing name');
    if (names.has(item.name)) fail(where, 'duplicate name');
    names.add(item.name);
    if (!isText(item.category)) fail(where, 'missing category');
    if (!isCost(item.cost)) fail(where, 'cost must be {quantity, unit}');
    if (!isNumber(item.weight)) fail(where, 'weight must be a number');
    checkText(where, item.name);
  });
}

function checkFeatures(edition, features) {
  const seen = new Set();
  features.forEach((feature, index) => {
    const where = `${edition} features[${index}] ${feature.name || '(unnamed)'}`;
    if (!isText(feature.name)) fail(where, 'missing name');
    if (!CLASSES.includes(feature.className)) fail(where, `unknown class ${JSON.stringify(feature.className)}`);
    if (!Number.isInteger(feature.level) || feature.level < 1 || feature.level > 20) fail(where, `bad level ${feature.level}`);
    if (!isText(feature.desc)) fail(where, 'missing description');
    const key = `${feature.className}|${feature.name}|${feature.level}`;
    if (seen.has(key)) fail(where, 'duplicate class/name/level');
    seen.add(key);
    checkText(where, feature.desc);
  });

  for (const [className, levels] of Object.entries(ASI_LEVELS[edition])) {
    for (const level of levels) {
      const hit = features.some((f) => f.className === className && f.name === 'Ability Score Improvement' && f.level === level);
      if (!hit) fail(`${edition} features`, `missing ${className} Ability Score Improvement at level ${level}`);
    }
  }
}

function checkEdition(edition) {
  const data = load(edition);
  if (!data) return;

  for (const key of ['spells', 'weapons', 'armor', 'gear', 'features']) {
    if (!Array.isArray(data[key])) {
      fail(edition, `missing ${key} array`);
      return;
    }
  }
  checkSpells(edition, data.spells);
  checkWeapons(edition, data.weapons);
  checkArmor(edition, data.armor);
  checkGear(edition, data.gear);
  checkFeatures(edition, data.features);

  console.log(
    `srd-${edition}.js  ${data.spells.length} spells · ${data.weapons.length} weapons · `
    + `${data.armor.length} armor · ${data.gear.length} gear · ${data.features.length} features`,
  );
}

EDITIONS.forEach(checkEdition);

if (problems.length) {
  console.error(`\n${problems.length} problem${problems.length === 1 ? '' : 's'} found:\n`);
  problems.forEach((problem) => console.error(`  - ${problem}`));
  process.exit(1);
}
console.log('\nSRD data OK.');
