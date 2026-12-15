'use strict';

/* =========================================================
   Adventurer's Ledger — a single-page solo D&D character sheet.
   Vanilla JS, no build step, persists to localStorage.
   ========================================================= */

const STORAGE_KEY = 'solo-dnd-sheet-v1';
const LAST_EXPORT_KEY = 'solo-dnd-sheet-last-export';
const BACKUP_DAYS = 14;
let backupDismissed = false;
let externalChange = false;
let saveFailed = false;
/* A save was refused because another tab wrote the sheet first. */
let saveBlocked = false;
const HISTORY_KEY = 'solo-dnd-sheet-history-v1';
const HISTORY_LIMIT = 20;
/* The session journal: what the sheet keeps for a recap, and how many of those
   entries the card shows at once. Older entries stay in the sheet and export. */
const JOURNAL_LIMIT = 300;
const JOURNAL_SHOWN = 40;
const JOURNAL_KINDS = ['rest', 'level', 'cast', 'hp', 'roll', 'condition', 'save', 'slot', 'item', 'resource', 'session'];
const CHECKPOINT_IDLE = 20000;
const CHECKPOINT_INTERVAL = 60000;
const SAVE_DELAY = 220;
const UPDATE_CHECK_INTERVAL = 5 * 60 * 1000;
const APP_VERSION = '1.68.0';
const HOMEBREW_KEY = 'solo-dnd-homebrew-v1';
const HOMEBREW_BACKUP_KEY = 'solo-dnd-homebrew-backup-v1';
const HOMEBREW_LIMIT = 500;
/* Most attacks one Attack action can give a single row: Extra Attack tops out
   at four, and a light weapon's bonus-action swing adds one more. */
const ATTACKS_PER_ACTION_MAX = 8;
/* Most dice the pinned roll draws. A row of four attacks with advantage rolls
   eight, and every one would otherwise add another row of dice to the card. */
const ROLL_DICE_MAX = 4;
/* Timed effects count rounds, and a round is six seconds: a minute is ten
   rounds, which is also where a new effect starts. */
const EFFECT_ROUNDS_DEFAULT = 10;
const EFFECT_ROUNDS_MAX = 999;
const EFFECTS_LIMIT = 20;
/* The creatures that fight beside the character. Each row is a small stat block,
   and the list is bounded so a hand-edited save cannot fill the card. */
const COMPANIONS_LIMIT = 12;
/* The most a stored class-resource spend can hold before it is clamped. */
const RESOURCE_USES_MAX = 99;

const ABILITIES = [
  { key: 'str', label: 'Strength', short: 'STR' },
  { key: 'dex', label: 'Dexterity', short: 'DEX' },
  { key: 'con', label: 'Constitution', short: 'CON' },
  { key: 'int', label: 'Intelligence', short: 'INT' },
  { key: 'wis', label: 'Wisdom', short: 'WIS' },
  { key: 'cha', label: 'Charisma', short: 'CHA' },
];

const SKILLS = [
  { key: 'acrobatics', label: 'Acrobatics', ability: 'dex' },
  { key: 'animal-handling', label: 'Animal Handling', ability: 'wis' },
  { key: 'arcana', label: 'Arcana', ability: 'int' },
  { key: 'athletics', label: 'Athletics', ability: 'str' },
  { key: 'deception', label: 'Deception', ability: 'cha' },
  { key: 'history', label: 'History', ability: 'int' },
  { key: 'insight', label: 'Insight', ability: 'wis' },
  { key: 'intimidation', label: 'Intimidation', ability: 'cha' },
  { key: 'investigation', label: 'Investigation', ability: 'int' },
  { key: 'medicine', label: 'Medicine', ability: 'wis' },
  { key: 'nature', label: 'Nature', ability: 'int' },
  { key: 'perception', label: 'Perception', ability: 'wis' },
  { key: 'performance', label: 'Performance', ability: 'cha' },
  { key: 'persuasion', label: 'Persuasion', ability: 'cha' },
  { key: 'religion', label: 'Religion', ability: 'int' },
  { key: 'sleight-of-hand', label: 'Sleight of Hand', ability: 'dex' },
  { key: 'stealth', label: 'Stealth', ability: 'dex' },
  { key: 'survival', label: 'Survival', ability: 'wis' },
];

const HIT_DICE = ['d6', 'd8', 'd10', 'd12'];
const COINS = ['cp', 'sp', 'ep', 'gp', 'pp'];

/*
 * The conditions both SRD printings share, in the order they list them, with
 * the rule each one carries in each edition. Exhaustion is not here: it has its
 * own stepper.
 *
 * `incapacitating` marks the conditions that also end concentration. `rolls`
 * holds what the sheet can apply to the d20 tests the player rolls. `caveats`
 * holds a rule that depends on a target the sheet cannot see, so it travels
 * with the roll instead of changing the die.
 *
 * The two printings differ in more than wording. In 2014 a grappled creature
 * only loses speed, while in 2024 it also has disadvantage on attacks against
 * anyone but the grappler. 2024 Incapacitated adds bonus actions, speech and
 * initiative disadvantage; 2024 Invisible adds initiative advantage; 2024
 * Stunned no longer stops movement. Both printings give the prone creature
 * disadvantage on its own attacks as well as changing attacks against it.
 */
const CONDITIONS = [
  {
    key: 'blinded',
    label: 'Blinded',
    effect: {
      2014: "Can't see and fails checks that need sight; its attacks have disadvantage and attacks against it have advantage.",
      2024: "Can't see and fails checks that need sight; its attacks have disadvantage and attacks against it have advantage.",
    },
    rolls: { attacks: true },
  },
  {
    key: 'charmed',
    label: 'Charmed',
    effect: {
      2014: "Can't attack the charmer or target them with harmful effects; the charmer has advantage on social checks with it.",
      2024: "Can't attack the charmer or target them with damaging effects; the charmer has advantage on social checks with it.",
    },
    caveats: {
      2014: { attacks: "Can't attack the charmer" },
      2024: { attacks: "Can't attack the charmer" },
    },
  },
  {
    key: 'deafened',
    label: 'Deafened',
    effect: {
      2014: "Can't hear and fails checks that need hearing.",
      2024: "Can't hear and fails checks that need hearing.",
    },
  },
  {
    key: 'frightened',
    label: 'Frightened',
    effect: {
      2014: "Disadvantage on checks and attacks while the source of fear is in sight; can't move closer to it.",
      2024: "Disadvantage on checks and attacks while the source of fear is in sight; can't move closer to it.",
    },
    rolls: { checks: true, attacks: true },
  },
  {
    key: 'grappled',
    label: 'Grappled',
    effect: {
      2014: 'Speed 0, with no bonus to speed; ends if the grappler is incapacitated or it is moved out of reach.',
      2024: "Speed 0 and can't increase; disadvantage on attacks against anyone but the grappler; the grappler can drag or carry it.",
    },
    caveats: {
      2024: { attacks: 'Disadvantage on attacks against anyone but the grappler' },
    },
  },
  {
    key: 'incapacitated',
    label: 'Incapacitated',
    effect: {
      2014: "Can't take actions or reactions. Concentration ends.",
      2024: "Can't take actions, bonus actions or reactions, and can't speak; concentration ends; disadvantage on initiative.",
    },
    incapacitating: true,
  },
  {
    key: 'invisible',
    label: 'Invisible',
    effect: {
      2014: 'Attacks against it have disadvantage, and its own attacks have advantage.',
      2024: 'Advantage on initiative; attacks against it have disadvantage and its own attacks have advantage.',
    },
    rolls: { attacksAdvantage: true, initiativeAdvantage: true },
  },
  {
    key: 'paralyzed',
    label: 'Paralyzed',
    effect: {
      2014: "Incapacitated, can't move or speak; STR and DEX saves fail; attacks against it have advantage and hits within 5 ft are critical.",
      2024: "Incapacitated, speed 0; STR and DEX saves fail; attacks against it have advantage and hits within 5 ft are critical.",
    },
    incapacitating: true,
    rolls: { autoFailSaves: ['str', 'dex'] },
  },
  {
    key: 'petrified',
    label: 'Petrified',
    effect: {
      2014: "Incapacitated, can't move or speak, unaware, turned to stone; attacks against it have advantage; STR and DEX saves fail; resistance to all damage, immune to poison and disease.",
      2024: 'Incapacitated, speed 0 and unaware, turned to stone; attacks against it have advantage; STR and DEX saves fail; resistance to all damage and immunity to the Poisoned condition.',
    },
    incapacitating: true,
    rolls: { autoFailSaves: ['str', 'dex'] },
  },
  {
    key: 'poisoned',
    label: 'Poisoned',
    effect: {
      2014: 'Disadvantage on attack rolls and ability checks.',
      2024: 'Disadvantage on attack rolls and ability checks.',
    },
    rolls: { checks: true, attacks: true },
  },
  {
    key: 'prone',
    label: 'Prone',
    effect: {
      2014: 'Can only crawl, or stand up by spending half its speed; its attacks have disadvantage, and attacks against it have advantage within 5 ft and disadvantage from further away.',
      2024: 'Can only crawl, or spend half its speed to right itself; its attacks have disadvantage, and attacks against it have advantage within 5 ft and disadvantage from further away.',
    },
    rolls: { attacks: true },
  },
  {
    key: 'restrained',
    label: 'Restrained',
    effect: {
      2014: 'Speed 0; attacks against it have advantage, and its attacks and DEX saves have disadvantage.',
      2024: 'Speed 0; attacks against it have advantage, and its attacks and DEX saves have disadvantage.',
    },
    rolls: { attacks: true, saves: ['dex'] },
  },
  {
    key: 'stunned',
    label: 'Stunned',
    effect: {
      2014: "Incapacitated, can't move and can speak only falteringly; STR and DEX saves fail; attacks against it have advantage.",
      2024: "Incapacitated; STR and DEX saves fail; attacks against it have advantage.",
    },
    incapacitating: true,
    rolls: { autoFailSaves: ['str', 'dex'] },
  },
  {
    key: 'unconscious',
    label: 'Unconscious',
    effect: {
      2014: "Incapacitated and prone, can't move or speak, unaware, and drops what it holds; attacks against it have advantage; STR and DEX saves fail; hits within 5 ft are critical.",
      2024: "Incapacitated, prone, speed 0 and unaware, and drops what it holds; attacks against it have advantage; STR and DEX saves fail; hits within 5 ft are critical.",
    },
    incapacitating: true,
    rolls: { autoFailSaves: ['str', 'dex'] },
  },
];

/* The experience needed for each level, the same table in both printings. */
const XP_THRESHOLDS = [
  0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000,
  85000, 100000, 120000, 140000, 165000, 195000, 225000, 265000, 305000, 355000,
];

/** How far the sheet's XP has climbed inside its level, and what comes next. */
function xpProgress(level, xp) {
  const lvl = clamp(Math.round(num(level, 1)), 1, 20);
  const points = Math.max(0, Math.round(num(xp)));
  if (lvl >= 20) {
    return { base: XP_THRESHOLDS[19], next: null, into: 0, need: 0, pct: 100, atMax: true, enough: false };
  }
  const base = XP_THRESHOLDS[lvl - 1];
  const next = XP_THRESHOLDS[lvl];
  const span = next - base;
  const into = clamp(points - base, 0, span);
  return {
    base, next, into, need: span,
    pct: span > 0 ? Math.round((into / span) * 100) : 0,
    atMax: false,
    enough: points >= next,
  };
}

function inspirationLabel() {
  return rulesetKey() === '2024' ? 'Heroic Inspiration' : 'Inspiration';
}

const RULESETS = {
  '2014': {
    label: '5e (2014)',
    short: '5e',
    file: 'srd-2014.js',
    note: 'Exhaustion is six cumulative levels, and a long rest restores half your Hit Dice.',
  },
  '2024': {
    label: '5.5e (2024)',
    short: '5.5e',
    file: 'srd-2024.js',
    note: 'Exhaustion is −2 per level to d20 tests and −5 ft speed, and a long rest restores all Hit Dice.',
  },
};

/* ------------------------------------------------------------------ */
/* Class resources                                                    */
/* ------------------------------------------------------------------ */

/*
 * The counters a class hands out by level, exactly as the two SRDs print them:
 * Rage uses, Ki (Focus) points, Channel Divinity, Second Wind, Action Surge,
 * Indomitable, Bardic Inspiration, Wild Shape, Sorcery points, Arcane Recovery,
 * Divine Sense and Stroke of Luck.
 *
 * `max` is null where the class stops counting (Rage and Wild Shape are
 * unlimited at 20th in 2014). `shortGain` is what a short rest gives back:
 * 'all' where the SRD says every expended use returns, or the number where 5.5e
 * returns only one. `die` and `note` are printed beside the counter.
 *
 * Only what the SRDs define is here. Neither printing carries a Battle Master —
 * the only fighter subclass in both is the Champion — so superiority dice are
 * not a class resource this sheet may invent a maximum for; a feature row with
 * a counter tracks them instead.
 *
 * 5.1: Rages 2/3/4/5/6 at 1/3/6/12/17; ki points equal monk level from 2nd;
 * Action Surge 1 then 2 at 17; Indomitable 1/2/3 at 9/13/17 (long rest only);
 * Second Wind always 1; Cleric Channel Divinity 1/2/3 at 2/6/18; Paladin
 * Channel Divinity 1 from 3rd and Divine Sense 1 + CHA; Wild Shape twice from
 * 2nd and unlimited at 20th; sorcery points equal sorcerer level from 2nd;
 * Bardic Inspiration CHA (minimum 1, short rest from 5th); Stroke of Luck at
 * 20th.
 *
 * 5.2.1: Rage never becomes unlimited (6 at 17th) and a short rest returns one;
 * Second Wind 2/3/4 at 1/4/10 with one back on a short rest; Channel Divinity
 * 2/3/4 for clerics at 2/6/18 and 2/3 for paladins at 3/11, one back on a short
 * rest; Wild Shape 2/3/4 at 2/6/17 with one back; Focus points equal monk
 * level; sorcery points equal sorcerer level.
 */

/** The value a banded table gives at `level`: the last step at or below it. */
function levelStep(level, steps) {
  let value = steps[0][1];
  for (const [from, stepValue] of steps) {
    if (level >= from) value = stepValue;
  }
  return value;
}

/** Rage Damage: +2 to 8th, +3 to 15th, +4 from 16th, in both printings. */
function rageDamage(level) {
  return levelStep(level, [[1, 2], [9, 3], [16, 4]]);
}

const CLASS_RESOURCES = {
  2014: {
    Barbarian: (level) => [{
      key: 'barbarian-rage',
      name: 'Rage',
      max: level >= 20 ? null : levelStep(level, [[1, 2], [3, 3], [6, 4], [12, 5], [17, 6]]),
      recharge: 'long',
      shortGain: 'all',
      note: `+${rageDamage(level)} damage`,
    }],
    Bard: (level, mods) => [{
      key: 'bard-bardic-inspiration',
      name: 'Bardic Inspiration',
      max: Math.max(1, mods.cha),
      recharge: level >= 5 ? 'short' : 'long',
      shortGain: 'all',
      die: levelStep(level, [[1, 'd6'], [5, 'd8'], [10, 'd10'], [15, 'd12']]),
    }],
    Cleric: (level) => (level < 2 ? [] : [{
      key: 'cleric-channel-divinity',
      name: 'Channel Divinity',
      max: levelStep(level, [[2, 1], [6, 2], [18, 3]]),
      recharge: 'short',
      shortGain: 'all',
    }]),
    Druid: (level) => (level < 2 ? [] : [{
      key: 'druid-wild-shape',
      name: 'Wild Shape',
      max: level >= 20 ? null : 2,
      recharge: 'short',
      shortGain: 'all',
    }]),
    Fighter: (level) => [
      { key: 'fighter-second-wind', name: 'Second Wind', max: 1, recharge: 'short', shortGain: 'all' },
      ...(level < 2 ? [] : [{
        key: 'fighter-action-surge',
        name: 'Action Surge',
        max: levelStep(level, [[2, 1], [17, 2]]),
        recharge: 'short',
        shortGain: 'all',
      }]),
      ...(level < 9 ? [] : [{
        key: 'fighter-indomitable',
        name: 'Indomitable',
        max: levelStep(level, [[9, 1], [13, 2], [17, 3]]),
        recharge: 'long',
        shortGain: 'all',
      }]),
    ],
    Monk: (level) => (level < 2 ? [] : [{
      key: 'monk-ki',
      name: 'Ki points',
      max: level,
      recharge: 'short',
      shortGain: 'all',
    }]),
    Paladin: (level, mods) => [
      {
        key: 'paladin-divine-sense',
        name: 'Divine Sense',
        // 1 + CHA with no minimum: a paladin whose CHA is 8 has none to spend.
        max: Math.max(0, 1 + mods.cha),
        recharge: 'long',
        shortGain: 'all',
        note: '1 + CHA',
      },
      // Channel Divinity from the Sacred Oath is one use between rests in 5.1,
      // with no column of its own to scale from.
      ...(level < 3 ? [] : [{
        key: 'paladin-channel-divinity',
        name: 'Channel Divinity',
        max: 1,
        recharge: 'short',
        shortGain: 'all',
      }]),
    ],
    Ranger: () => [],
    Rogue: (level) => (level < 20 ? [] : [{
      key: 'rogue-stroke-of-luck',
      name: 'Stroke of Luck',
      max: 1,
      recharge: 'short',
      shortGain: 'all',
    }]),
    Sorcerer: (level) => (level < 2 ? [] : [{
      key: 'sorcerer-sorcery-points',
      name: 'Sorcery points',
      max: level,
      recharge: 'long',
      shortGain: 'all',
    }]),
    Warlock: () => [],
    Wizard: (level) => [{
      key: 'wizard-arcane-recovery',
      name: 'Arcane Recovery',
      max: 1,
      recharge: 'long',
      shortGain: 'all',
      note: `${Math.ceil(level / 2)} slot level${Math.ceil(level / 2) === 1 ? '' : 's'}`,
    }],
  },
  2024: {
    Barbarian: (level) => [{
      key: 'barbarian-rage',
      name: 'Rage',
      // 5.5e never stops counting: 6 uses from 17th, and one comes back on a short rest.
      max: levelStep(level, [[1, 2], [3, 3], [6, 4], [12, 5], [17, 6]]),
      recharge: 'short',
      shortGain: 1,
      note: `+${rageDamage(level)} damage`,
    }],
    Bard: (level, mods) => [{
      key: 'bard-bardic-inspiration',
      name: 'Bardic Inspiration',
      max: Math.max(1, mods.cha),
      recharge: level >= 5 ? 'short' : 'long',
      shortGain: 'all',
      die: levelStep(level, [[1, 'd6'], [5, 'd8'], [10, 'd10'], [15, 'd12']]),
    }],
    Cleric: (level) => (level < 2 ? [] : [{
      key: 'cleric-channel-divinity',
      name: 'Channel Divinity',
      max: levelStep(level, [[2, 2], [6, 3], [18, 4]]),
      recharge: 'short',
      shortGain: 1,
    }]),
    Druid: (level) => (level < 2 ? [] : [{
      key: 'druid-wild-shape',
      name: 'Wild Shape',
      max: levelStep(level, [[2, 2], [6, 3], [17, 4]]),
      recharge: 'short',
      shortGain: 1,
    }]),
    Fighter: (level) => [
      {
        key: 'fighter-second-wind',
        name: 'Second Wind',
        max: levelStep(level, [[1, 2], [4, 3], [10, 4]]),
        recharge: 'short',
        shortGain: 1,
      },
      ...(level < 2 ? [] : [{
        key: 'fighter-action-surge',
        name: 'Action Surge',
        max: levelStep(level, [[2, 1], [17, 2]]),
        recharge: 'short',
        shortGain: 'all',
      }]),
      ...(level < 9 ? [] : [{
        key: 'fighter-indomitable',
        name: 'Indomitable',
        max: levelStep(level, [[9, 1], [13, 2], [17, 3]]),
        recharge: 'long',
        shortGain: 'all',
      }]),
    ],
    Monk: (level) => (level < 2 ? [] : [{
      key: 'monk-focus',
      name: 'Focus points',
      max: level,
      recharge: 'short',
      shortGain: 'all',
    }]),
    Paladin: (level) => (level < 3 ? [] : [{
      key: 'paladin-channel-divinity',
      name: 'Channel Divinity',
      max: levelStep(level, [[3, 2], [11, 3]]),
      recharge: 'short',
      shortGain: 1,
    }]),
    Ranger: () => [],
    Rogue: (level) => (level < 20 ? [] : [{
      key: 'rogue-stroke-of-luck',
      name: 'Stroke of Luck',
      max: 1,
      recharge: 'short',
      shortGain: 'all',
    }]),
    Sorcerer: (level) => (level < 2 ? [] : [{
      key: 'sorcerer-sorcery-points',
      name: 'Sorcery points',
      max: level,
      recharge: 'long',
      shortGain: 'all',
    }]),
    Warlock: () => [],
    Wizard: (level) => [{
      key: 'wizard-arcane-recovery',
      name: 'Arcane Recovery',
      max: 1,
      recharge: 'long',
      shortGain: 'all',
      note: `${Math.ceil(level / 2)} slot level${Math.ceil(level / 2) === 1 ? '' : 's'}`,
    }],
  },
};

const SRD_TABS = [
  { key: 'spells', label: 'Spells' },
  { key: 'weapons', label: 'Weapons' },
  { key: 'armor', label: 'Armor' },
  { key: 'gear', label: 'Gear' },
  { key: 'items', label: 'Magic items' },
  { key: 'features', label: 'Features' },
  { key: 'feats', label: 'Feats' },
  { key: 'species', label: 'Species' },
  { key: 'subclasses', label: 'Subclasses' },
];

const SRD_LIMIT = 60;

/* ------------------------------------------------------------------ */
/* Utilities                                                          */
/* ------------------------------------------------------------------ */

const uid = () => Math.random().toString(36).slice(2, 9);

const num = (value, fallback = 0) => {
  if (value === '' || value === null || value === undefined) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const fmt = (value) => (value >= 0 ? `+${value}` : `${value}`);

const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[char]));

const abilityMod = (score) => Math.floor((num(score, 10) - 10) / 2);

const profBonus = (level) => 2 + Math.floor((clamp(num(level, 1), 1, 20) - 1) / 4);

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/* ------------------------------------------------------------------ */
/* State                                                              */
/* ------------------------------------------------------------------ */

function emptySlots() {
  return Array.from({ length: 9 }, () => ({ total: 0, used: 0 }));
}

function defaultState() {
  return {
    meta: {
      name: 'New Adventurer',
      className: 'Fighter',
      level: 1,
      race: 'Human',
      speciesChoice: '',
      subclass: '',
      skillGrants: { species: [], subclass: [], background: [] },
      toolGrants: { species: [], subclass: [], background: [] },
      languageGrants: { species: [], subclass: [], background: [] },
      // No background until one is chosen: the list differs by edition,
      // so a fresh sheet grants nothing rather than naming a background the
      // chosen rules do not carry.
      background: '',
      alignment: 'Neutral Good',
      xp: 0,
      player: '',
      campaign: '',
      ruleset: '2014',
    },
    abilities: { str: 15, dex: 13, con: 14, int: 10, wis: 12, cha: 8 },
    saveProfs: { str: true, dex: false, con: true, int: false, wis: false, cha: false },
    skillProfs: {
      acrobatics: 0,
      'animal-handling': 0,
      arcana: 0,
      athletics: 1,
      deception: 0,
      history: 0,
      insight: 0,
      intimidation: 1,
      investigation: 0,
      medicine: 0,
      nature: 0,
      perception: 0,
      performance: 0,
      persuasion: 0,
      religion: 0,
      'sleight-of-hand': 0,
      stealth: 0,
      survival: 0,
    },
    combat: {
      ac: 16,
      speed: 30,
      maxHp: 12,
      curHp: 12,
      tempHp: 0,
      hitDie: 'd10',
      hitDiceTotal: 1,
      hitDiceUsed: 0,
      conditions: '',
      exhaustion: 0,
      // Only meaningful while the character is at 0 HP.
      deathSaves: { successes: 0, failures: 0 },
    },
    attacks: [
      { id: uid(), name: 'Longsword', bonus: '+4', damage: '1d8+2 slashing' },
    ],
    spellcasting: {
      ability: 'int',
      slots: emptySlots(),
      // Pact Magic is its own pool because a short rest refills it.
      pact: { total: 0, used: 0 },
      spells: [],
    },
    inventory: [
      { id: uid(), name: 'Chain mail', qty: 1, weight: 55 },
      { id: uid(), name: 'Longsword', qty: 1, weight: 3 },
      { id: uid(), name: 'Explorer’s pack', qty: 1, weight: 59 },
    ],
    currency: { cp: 0, sp: 0, ep: 0, gp: 15, pp: 0 },
    defenses: { resistances: '', immunities: '', vulnerabilities: '', conditions: '', senses: '' },
    features: [
      {
        id: uid(),
        name: 'Second Wind',
        // Its uses are a class resource now, so the row carries the rule and
        // the counter in the features card does the counting.
        notes: 'Bonus action: regain 1d10 + fighter level hit points. Once per short or long rest.',
      },
    ],
    tools: [],
    languages: [],
    // Class resources are derived from class and level; only the spend is stored.
    resources: {},
    companions: [],
    effects: [],
    journal: [],
    notes: '',
  };
}

/**
 * A sheet with nothing on it: no class, species, equipment or features, and a
 * flat 10 in every ability. The guided build is the faster way to a playable
 * character; this is the path for a homebrew class, or for someone who already
 * has the character on paper and only wants a sheet to fill in.
 */
function blankState() {
  const sheet = defaultState();
  sheet.meta.name = '';
  sheet.meta.className = '';
  sheet.meta.race = '';
  sheet.meta.subclass = '';
  sheet.meta.background = '';
  sheet.meta.alignment = '';
  sheet.meta.player = '';
  sheet.meta.campaign = '';
  sheet.meta.xp = 0;
  sheet.abilities = { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 };
  ABILITIES.forEach((ability) => {
    sheet.saveProfs[ability.key] = false;
  });
  SKILLS.forEach((skill) => {
    sheet.skillProfs[skill.key] = 0;
  });
  sheet.combat.ac = 10;
  sheet.combat.maxHp = 10;
  sheet.combat.curHp = 10;
  sheet.combat.hitDie = 'd8';
  sheet.combat.hitDiceTotal = 1;
  sheet.combat.hitDiceUsed = 0;
  sheet.attacks = [];
  sheet.inventory = [];
  sheet.currency = { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 };
  sheet.features = [];
  sheet.spellcasting.spells = [];
  return sheet;
}

/** Deep-fills missing keys from the defaults so older/partial saves still work. */
function mergeDefaults(base, incoming) {
  if (Array.isArray(base)) return Array.isArray(incoming) ? incoming : base;
  if (isObject(base)) {
    const merged = { ...base };
    if (isObject(incoming)) {
      for (const key of Object.keys(incoming)) {
        merged[key] = mergeDefaults(base[key], incoming[key]);
      }
    }
    return merged;
  }
  return incoming === undefined ? base : incoming;
}

/** An import is only accepted when it carries one of the sheet's core sections. */
function looksLikeSheet(value) {
  if (!isObject(value)) return false;
  return ['meta', 'abilities', 'combat'].some((key) => isObject(value[key]));
}

function normalize(sheet) {
  if (!isObject(sheet.meta)) sheet.meta = {};
  if (!isObject(sheet.abilities)) sheet.abilities = {};
  if (!isObject(sheet.skillProfs)) sheet.skillProfs = {};
  if (!isObject(sheet.combat)) sheet.combat = {};
  if (!isObject(sheet.spellcasting)) sheet.spellcasting = {};
  sheet.meta.ruleset = RULESETS[sheet.meta.ruleset] ? sheet.meta.ruleset : '2014';
  // An import or hand-edited storage can hold values the rules never produce,
  // so clamp them here: every derived number (skills, saves, passive scores)
  // is then legal no matter where the sheet came from.
  sheet.meta.level = clamp(Math.round(num(sheet.meta.level, 1)), 1, 20);
  sheet.meta.subclass = String(sheet.meta.subclass || '');
  sheet.meta.xp = Math.max(0, Math.round(num(sheet.meta.xp)));
  // Inspiration is one flag: held or not. Every older sheet reads as not held.
  sheet.meta.inspiration = sheet.meta.inspiration === true;
  // Only known skills are kept, so a hand-edited save cannot point a grant at
  // a key that would never render.
  const skillGrantList = (value) => (Array.isArray(value) ? value : [])
    .map((key) => String(key || '').trim())
    .filter((key) => SKILLS.some((skill) => skill.key === key))
    .filter((key, index, all) => all.indexOf(key) === index);
  const grants = isObject(sheet.meta.skillGrants) ? sheet.meta.skillGrants : {};
  sheet.meta.skillGrants = {
    background: skillGrantList(grants.background),
    species: skillGrantList(grants.species),
    subclass: skillGrantList(grants.subclass),
  };
  // Tools and languages are open lists, so a grant is matched by name: case and
  // surrounding space are ignored, and only names the sheet still holds count.
  const nameGrantMap = (value) => {
    const source = isObject(value) ? value : {};
    const list = (items) => (Array.isArray(items) ? items : [])
      .map((name) => String(name || '').trim().slice(0, 60))
      .filter(Boolean)
      .filter((name, index, all) => all.findIndex((other) => other.toLowerCase() === name.toLowerCase()) === index);
    return { background: list(source.background), species: list(source.species), subclass: list(source.subclass) };
  };
  sheet.meta.toolGrants = nameGrantMap(sheet.meta.toolGrants);
  sheet.meta.languageGrants = nameGrantMap(sheet.meta.languageGrants);
  const nameRows = (value) => {
    const seen = [];
    return (Array.isArray(value) ? value : []).map((row) => {
      const name = String((isObject(row) ? row.name : row) || '').trim().slice(0, 60);
      if (!name) return null;
      const key = name.toLowerCase();
      if (seen.includes(key)) return null;
      seen.push(key);
      return { id: row && row.id ? String(row.id) : uid(), name };
    }).filter(Boolean).slice(0, 50);
  };
  sheet.tools = nameRows(sheet.tools);
  sheet.languages = nameRows(sheet.languages);
  // A companion is the small stat block a familiar or a summon needs: a name,
  // its armour class, its hit points and the lines beside them. The name is
  // trimmed and the numbers clamped, so nothing here can show hit points the
  // creature could never have. An emptied name drops the row.
  sheet.companions = (Array.isArray(sheet.companions) ? sheet.companions : [])
    .map((companion) => {
      const row = isObject(companion) ? companion : { name: companion };
      const name = String(row.name || '').trim().slice(0, 60);
      if (!name) return null;
      const hpMax = companionHpMax(row.hpMax);
      return {
        id: row.id ? String(row.id) : uid(),
        name,
        ac: clamp(Math.round(num(row.ac, 10)), 0, 40),
        hpMax,
        hpCur: clamp(Math.round(num(row.hpCur, hpMax)), 0, hpMax),
        attack: String(row.attack || '').trim().slice(0, 80),
        notes: String(row.notes || '').trim().slice(0, 400),
      };
    })
    .filter(Boolean)
    .slice(0, COMPANIONS_LIMIT);
  // A timed effect is a name and the rounds it has left. An emptied name is
  // dropped and the count is clamped, so a hand-edited save cannot start a
  // countdown from a number the sheet could never write.
  sheet.effects = (Array.isArray(sheet.effects) ? sheet.effects : [])
    .map((effect) => {
      const row = isObject(effect) ? effect : { name: effect };
      const name = String(row.name || '').trim().slice(0, 60);
      if (!name) return null;
      return { id: row.id ? String(row.id) : uid(), name, rounds: effectRounds(row.rounds) };
    })
    .filter(Boolean)
    .slice(0, EFFECTS_LIMIT);
  // The journal is a plain log of what happened, so only rows this sheet could
  // write are kept: a known kind, a real time and a line of text. The oldest
  // fall off past the cap, which is what keeps a long campaign from filling
  // the store.
  sheet.journal = (Array.isArray(sheet.journal) ? sheet.journal : [])
    .map((entry) => {
      const row = isObject(entry) ? entry : { text: entry };
      const text = String(row.text || '').trim().slice(0, 240);
      if (!text) return null;
      return {
        id: row.id ? String(row.id) : uid(),
        at: Math.max(0, Math.round(num(row.at))),
        kind: JOURNAL_KINDS.includes(row.kind) ? row.kind : 'note',
        text,
      };
    })
    .filter(Boolean)
    .slice(-JOURNAL_LIMIT);
  // Only whole spends on keys the sheet could itself write are kept. A spend
  // above the maximum of a resource is left for render to clamp, so levelling down
  // and back up does not silently forget what was used.
  const storedResources = isObject(sheet.resources) ? sheet.resources : {};
  sheet.resources = {};
  Object.keys(storedResources).forEach((key) => {
    if (!/^[a-z]+-[a-z-]{3,40}$/.test(key)) return;
    const row = storedResources[key];
    const used = Math.round(num(isObject(row) ? row.used : row));
    sheet.resources[key] = { used: clamp(Number.isFinite(used) ? used : 0, 0, RESOURCE_USES_MAX) };
  });
  ABILITIES.forEach((ability) => {
    sheet.abilities[ability.key] = clamp(Math.round(num(sheet.abilities[ability.key], 10)), 1, 30);
  });
  SKILLS.forEach((skill) => {
    // Truncate rather than round: a fractional rank must never become expertise.
    sheet.skillProfs[skill.key] = clamp(Math.trunc(num(sheet.skillProfs[skill.key])), 0, 2);
  });
  sheet.combat.exhaustion = clamp(num(sheet.combat.exhaustion), 0, 6);
  // Three of each is the most a death-save count can hold.
  const deathSaves = isObject(sheet.combat.deathSaves) ? sheet.combat.deathSaves : {};
  sheet.combat.deathSaves = {
    successes: clamp(Math.round(num(deathSaves.successes)), 0, 3),
    failures: clamp(Math.round(num(deathSaves.failures)), 0, 3),
  };
  // The AC breakdown is opt-in: a sheet without one keeps its AC and shows an
  // empty row rather than parts the reader never set.
  if (isObject(sheet.combat.acParts)) {
    const stored = sheet.combat.acParts;
    const part = (value) => {
      if (value === '' || value === null || value === undefined) return '';
      const number = Math.round(num(value));
      return Number.isFinite(number) ? clamp(number, -20, 30) : '';
    };
    sheet.combat.acParts = {
      armor: part(stored.armor),
      shield: part(stored.shield),
      dex: part(stored.dex),
      other: part(stored.other),
    };
  } else {
    delete sheet.combat.acParts;
  }
  // Conditions are stored as keys, so a chip and a hand-edited save agree.
  // An emptied list is dropped rather than saved, keeping sheets clean.
  if (Array.isArray(sheet.combat.conditionList)) {
    const keys = conditionKeys(sheet.combat.conditionList);
    if (keys.length) sheet.combat.conditionList = keys;
    else delete sheet.combat.conditionList;
  } else {
    delete sheet.combat.conditionList;
  }
  // One spell at a time: the record is the name, or nothing at all.
  const concentration = isObject(sheet.combat.concentration) ? sheet.combat.concentration : null;
  const spell = concentration ? String(concentration.spell || '').trim().slice(0, 80) : '';
  if (spell) sheet.combat.concentration = { spell };
  else delete sheet.combat.concentration;
  if (!Array.isArray(sheet.attacks)) sheet.attacks = [];
  // Magic bonuses are a homebrew hook: a +1 sword is magic 1 on the attack row.
  sheet.attacks.forEach((attack) => {
    if (!attack || typeof attack !== 'object') return;
    attack.magic = clamp(Math.round(num(attack.magic)), 0, 10);
    // A row makes one attack unless it says otherwise, so the default is not
    // stored and every sheet written before this reads as a single attack.
    const count = attackCount(attack);
    if (count > 1) attack.count = count;
    else delete attack.count;
    // A row is proficient unless it says otherwise, so only a real false is
    // worth storing; the flag is absent on every sheet written before it.
    if (attack.proficient !== false) delete attack.proficient;
  });
  if (!Array.isArray(sheet.inventory)) sheet.inventory = [];
  // Attunement is a flag, so only a real true is stored; every older item and
  // every other value reads as not attuned.
  sheet.inventory.forEach((item) => {
    if (!item || typeof item !== 'object') return;
    if (item.attuned !== true) delete item.attuned;
    if (typeof item.notes === 'string' && item.notes.trim()) item.notes = item.notes.slice(0, 3000);
    else delete item.notes;
  });
  if (!Array.isArray(sheet.features)) sheet.features = [];
  // Uses are opt-in: a feature with no counter stays exactly the row it was.
  sheet.features.forEach((feature) => {
    if (!feature || typeof feature !== 'object') return;
    if (!isObject(feature.uses)) {
      delete feature.uses;
      return;
    }
    const max = clamp(Math.round(num(feature.uses.max)), 0, 99);
    if (!max) {
      delete feature.uses;
      return;
    }
    const recharge = ['short', 'long', 'none'].includes(feature.uses.recharge)
      ? feature.uses.recharge
      : 'long';
    feature.uses = { max, used: clamp(Math.round(num(feature.uses.used)), 0, max), recharge };
  });
  if (!Array.isArray(sheet.spellcasting.spells)) sheet.spellcasting.spells = [];
  if (!Array.isArray(sheet.spellcasting.slots)) sheet.spellcasting.slots = [];
  sheet.spellcasting.slots = Array.from({ length: 9 }, (_, index) => {
    const slot = sheet.spellcasting.slots[index] || {};
    return { total: Math.max(0, num(slot.total)), used: Math.max(0, num(slot.used)) };
  });
  const pact = isObject(sheet.spellcasting.pact) ? sheet.spellcasting.pact : {};
  const pactTotal = clamp(Math.round(num(pact.total)), 0, 12);
  sheet.spellcasting.pact = {
    total: pactTotal,
    used: clamp(Math.round(num(pact.used)), 0, pactTotal),
  };
  // What the class table last wrote, kept so a level-up can tell an untouched
  // total from one the reader has edited.
  const proposed = isObject(sheet.spellcasting.proposed) ? sheet.spellcasting.proposed : null;
  if (proposed) {
    const rows = Array.isArray(proposed.slots) ? proposed.slots : [];
    sheet.spellcasting.proposed = {
      className: String(proposed.className || ''),
      level: clamp(Math.round(num(proposed.level, 1)), 1, 20),
      ruleset: String(proposed.ruleset || ''),
      slots: Array.from({ length: 9 }, (_, index) => Math.max(0, num(rows[index]))),
      pact: Math.max(0, num(proposed.pact)),
    };
  } else {
    delete sheet.spellcasting.proposed;
  }
  sheet.spellcasting.spells = sheet.spellcasting.spells.map((spell) => {
    const next = { ...spell, level: clamp(num(spell.level), 0, 9) };
    const notes = typeof spell.notes === 'string' ? spell.notes.trim().slice(0, 3000) : '';
    if (notes) next.notes = notes;
    else delete next.notes;
    return next;
  });
  const ensureIds = (list) => {
    list.forEach((item) => {
      if (!item.id) item.id = uid();
    });
  };
  ensureIds(sheet.attacks);
  ensureIds(sheet.inventory);
  ensureIds(sheet.features);
  ensureIds(sheet.spellcasting.spells);
  return sheet;
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    return normalize(mergeDefaults(defaultState(), JSON.parse(raw)));
  } catch (error) {
    console.warn('Could not load saved sheet:', error);
    return defaultState();
  }
}

/* ------------------------------------------------------------------ */
/* Dice                                                               */
/* ------------------------------------------------------------------ */

function parseDice(expression) {
  const cleaned = String(expression || '').trim().toLowerCase().replace(/\s+/g, '');
  if (!cleaned) return null;

  // A dice term is `4d6`, optionally followed by a keep or drop count: `kh3`
  // keeps the three highest, `kl1` the lowest, `dh2` drops the two highest and
  // `dl1` the lowest. That is 4d6-drop-lowest and 2d20 advantage typed by hand.
  const pattern = /([+-]?)(?:(\d*)d(\d+)(?:k([hl])(\d+)|d([hl])(\d+))?|(\d+))/g;
  let match;
  let total = 0;
  let cursor = 0;
  let matched = false;
  const parts = [];

  while ((match = pattern.exec(cleaned)) !== null) {
    if (match.index !== cursor) return null;
    cursor = pattern.lastIndex;

    const sign = match[1] === '-' ? -1 : 1;

    if (match[3]) {
      const count = clamp(match[2] === '' ? 1 : num(match[2]), 1, 100);
      const faces = num(match[3]);
      if (faces < 2) return null;
      const keep = Boolean(match[4]);
      const mode = match[4] || match[6];
      const amount = num(match[4] ? match[5] : match[7]);
      const modifier = mode ? `${keep ? 'k' : 'd'}${mode}${match[4] ? match[5] : match[7]}` : '';
      const rolls = Array.from({ length: count }, () => 1 + Math.floor(Math.random() * faces));
      // The dice the modifier names, counted from the end it names. A count
      // past the dice thrown takes every die, so a typo still adds up instead
      // of refusing the roll.
      let kept = rolls.map(() => true);
      if (mode) {
        const high = mode === 'h';
        const order = rolls.map((value, at) => at)
          .sort((a, b) => (high ? rolls[b] - rolls[a] : rolls[a] - rolls[b]) || a - b);
        const affected = Math.min(Math.max(0, Math.round(amount)), count);
        kept = rolls.map(() => !keep);
        order.slice(0, affected).forEach((at) => { kept[at] = keep; });
      }
      const sum = rolls.reduce((acc, roll, at) => acc + (kept[at] ? roll : 0), 0);
      total += sign * sum;
      // A die the total left out is bracketed, the way the advantage card
      // writes the one it threw away.
      const shown = rolls.map((roll, at) => (kept[at] ? `${roll}` : `(${roll})`)).join(', ');
      parts.push(`${sign < 0 ? '−' : ''}${count}d${faces}${modifier} [${shown}]`);
      matched = true;
    } else {
      const value = num(match[8]);
      total += sign * value;
      parts.push(`${sign < 0 ? '−' : '+'} ${value}`);
      matched = true;
    }
  }

  if (!matched || cursor !== cleaned.length) return null;
  return { total, parts };
}

/* ------------------------------------------------------------------ */
/* App setup                                                          */
/* ------------------------------------------------------------------ */

const app = document.getElementById('app');

let state = loadState();

function sheetRaw() {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch (error) {
    return null;
  }
}

/**
 * The sheet text this tab last read or wrote. Anything else in storage means
 * another tab has written since, so this tab's copy is behind.
 */
let seenSheetRaw = sheetRaw();

/**
 * Whether another tab has written the sheet since this tab last read or wrote
 * it. Saving over that would discard work this tab never saw, so the save is
 * refused until the reader chooses which version to keep.
 */
function sheetWriteConflict() {
  const raw = sheetRaw();
  if (raw === null) return false;
  return raw !== seenSheetRaw;
}

/** This tab's version wins: its next save may overwrite what is stored. */
function claimSheet() {
  seenSheetRaw = sheetRaw();
}

/**
 * Whether this browser holds a character. A first visit has no save, so it
 * opens on the start screen instead of on a character nobody created.
 */
function hasSavedSheet() {
  try {
    return Boolean(localStorage.getItem(STORAGE_KEY));
  } catch (error) {
    return false;
  }
}
let hasCharacter = hasSavedSheet();
/* "New character" pressed on a sheet: the start screen is showing, but nothing
   has been replaced until a starting point is chosen. */
let startPrompt = false;
/* A sheet another tab saved while this one sat on the start screen. */
let otherTabSheet = false;

/**
 * A second tab can create the character while this one is still on the start
 * screen. A save this tab has not seen is adopted before anything replaces it,
 * so starting a new character asks first and keeps that one under History
 * instead of quietly overwriting it. Returns true when a save was adopted.
 */
function adoptSavedCharacter() {
  if (hasCharacter || !hasSavedSheet()) return false;
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
  } catch (error) {
    return false;
  }
  state = normalize(mergeDefaults(defaultState(), saved));
  clearUndo();
  hasCharacter = true;
  // The other tab has been writing here, so take its sheet and restore points.
  restorePoints = readRestorePoints();
  claimSheet();
  return true;
}

let restorePoints = readRestorePoints();
let lastEditAt = Date.now();
let lastCheckpointAt = 0;
let diceExpr = '1d20';
let rolls = [];
/* The last skill or save roll, kept on screen until the reader dismisses it. */
let lastRoll = null;
/* True for the render that follows a roll, so the die tumbles when it lands and
   not on every later keystroke that redraws the card. */
let rollAnimates = false;
/* Advantage applies to the next skill/save roll; the buttons re-render. */
let rollMode = 'normal';
/* The DC the next skill or save is read against. Typed at the table, not saved:
   it is a target for this roll, not part of the character. */
let rollDC = 0;
let saveTimer = null;
let toastTimer = null;
let pendingFocus = null;
/* The inline short-rest form: whether it is open, and how many dice it will spend. */
let shortRestOpen = false;
let shortRestDice = 0;
// Typed, not saved: the damage a concentration save is rolled against is a
// moment at the table, not part of the character.
let concentrationDamage = '';
// The slot each spell's last cast spent, so its damage can be rolled at the
// level the table actually paid for. A moment at the table, not sheet state.
const spellCastLevels = {};

const toastEl = document.createElement('div');
toastEl.className = 'toast';
toastEl.hidden = true;
toastEl.setAttribute('role', 'status');
toastEl.setAttribute('aria-live', 'polite');
document.body.append(toastEl);

let saveStatus = { text: 'Ready', saving: false };

/* A release installed itself under this tab. The worker takes over as soon as
   it activates, but the page keeps running the files it loaded until someone
   reloads, so a tab left open can sit on a build that no longer exists. */
let updateReady = false;
/* One action back. Every action remembers the sheet as it was first; the
   History panel is still the long memory. */
const UNDO_LIMIT = 30;
/* Actions that only look or navigate, so they are not worth an undo step. */
const UNDO_SKIP = new Set(['undo', 'history', 'print', 'export', 'export-csv', 'export-journal', 'import',
  'share-link', 'new-character', 'audit', 'open-srd', 'level-up', 'build-abilities', 'dismiss-roll',
  'clear-journal-filter']);
let undoStack = [];
/* A replaced sheet starts with an empty stack: undoing past a new character,
   an import, a restore or a shared link must never put a different character
   back on the sheet. Text fields keep the browser's own undo either way. */
function clearUndo() {
  undoStack = [];
}
/* Whether this page has a worker in control. It starts as whether one was
   already there at load, and turns true at the first handover, because a page
   that loaded before any worker existed is controlled from then on. */
let hadController = Boolean(navigator.serviceWorker && navigator.serviceWorker.controller);

function toast(title, detail = '') {
  toastEl.innerHTML = `<strong>${esc(title)}</strong>${detail ? `<span>${esc(detail)}</span>` : ''}`;
  toastEl.hidden = false;
  // Force a frame so the transition runs when re-showing quickly.
  requestAnimationFrame(() => toastEl.classList.add('show'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.remove('show');
    setTimeout(() => {
      if (!toastEl.classList.contains('show')) toastEl.hidden = true;
    }, 220);
  }, 3400);
}

function setSaveBadge(text, saving) {
  saveStatus = { text, saving: Boolean(saving) };
  const badge = document.getElementById('save-state');
  if (!badge) return;
  badge.textContent = text;
  badge.classList.toggle('is-saving', Boolean(saving));
}

/**
 * Writes the sheet, unless another tab has written it since this tab last read
 * or wrote it: then this save would silently discard that tab's work.
 * Returns 'saved', 'blocked' or 'failed'.
 */
function storeSheet() {
  if (sheetWriteConflict()) return 'blocked';
  try {
    checkpointBeforeWrite();
    const raw = JSON.stringify(state);
    localStorage.setItem(STORAGE_KEY, raw);
    seenSheetRaw = raw;
    return 'saved';
  } catch (error) {
    console.warn('Could not save sheet:', error);
    return 'failed';
  }
}

/**
 * A save this tab cannot make without overwriting the other tab. The banner's
 * "Load other version" and "Keep this tab" are how the two copies are settled.
 */
function refuseSheetSave() {
  const first = !saveBlocked;
  saveBlocked = true;
  externalChange = true;
  setSaveBadge('Not saved', false);
  render();
  if (first) {
    toast('Not saved: another tab wrote this sheet', 'Load the other version below, or keep this tab and save over it.');
  }
}

function saveNow() {
  const result = storeSheet();
  if (result === 'blocked') {
    refuseSheetSave();
    return;
  }
  saveBlocked = false;
  if (result === 'failed') {
    saveFailed = true;
    setSaveBadge('Save failed', false);
    toast('Could not save', 'Browser storage is full. Export JSON before closing this tab.');
    return;
  }
  saveFailed = false;
  setSaveBadge('Saved', false);
}

function scheduleSave() {
  setSaveBadge('Saving…', true);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveNow();
  }, SAVE_DELAY);
}

function commit() {
  scheduleSave();
  render();
}

/* ------------------------------------------------------------------ */
/* Restore points                                                     */
/* ------------------------------------------------------------------ */

const clone = (value) => JSON.parse(JSON.stringify(value));

function readRestorePoints() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    const list = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) return [];
    return list
      .filter((entry) => isObject(entry) && isObject(entry.sheet) && typeof entry.id === 'string')
      .map((entry) => ({
        id: entry.id,
        at: num(entry.at),
        reason: String(entry.reason || 'Autosave'),
        sheet: entry.sheet,
      }));
  } catch (error) {
    console.warn('Could not read save history:', error);
    return [];
  }
}

/**
 * Newest first, with the ids this tab already holds winning out and the ids a
 * restore consumed dropped. Two tabs writing history at once each keep the
 * other's points instead of replacing the list with the copy they read.
 */
function mergeRestorePoints(mine, theirs, removed = []) {
  const held = new Set(mine.map((entry) => entry.id));
  const gone = new Set(removed);
  const merged = [...mine];
  for (const entry of theirs) {
    if (held.has(entry.id) || gone.has(entry.id)) continue;
    merged.push(entry);
  }
  return merged.sort((a, b) => b.at - a.at);
}

function persistRestorePoints(list) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list));
    restorePoints = list;
  } catch (error) {
    // Over quota: drop the oldest restore point and try again.
    if (list.length > 1) {
      persistRestorePoints(list.slice(0, -1));
      return;
    }
    console.warn('Could not save history:', error);
  }
}

function writeRestorePoints(list, removed = []) {
  persistRestorePoints(mergeRestorePoints(list, readRestorePoints(), removed).slice(0, HISTORY_LIMIT));
}

/**
 * A restore point is a snapshot of the character, not of the session log. The
 * journal lives in the sheet and grows, so twenty copies of it would multiply
 * the store for no undo value.
 */
function restoreSnapshot(sheet) {
  const copy = clone(isObject(sheet) ? sheet : {});
  delete copy.journal;
  return copy;
}

function pushRestorePoint(reason, sheet) {
  writeRestorePoints([{ id: uid(), at: Date.now(), reason, sheet: restoreSnapshot(sheet) }, ...restorePoints]);
}

/**
 * Snapshots the sheet as it was before the current edits. A restore point is
 * taken on the first save of a session, after a pause of CHECKPOINT_IDLE, and
 * every CHECKPOINT_INTERVAL during long stretches of continuous editing.
 */
function checkpointBeforeWrite() {
  const now = Date.now();
  const startsNewBurst = now - lastEditAt >= CHECKPOINT_IDLE;
  const due = now - lastCheckpointAt >= CHECKPOINT_INTERVAL;
  lastEditAt = now;
  if (!startsNewBurst && !due) return;
  lastCheckpointAt = now;
  snapshotSheetRaw('Autosave');
}

/**
 * Keeps the sheet currently in storage under History, once, so a version this
 * tab is about to overwrite can be walked back to.
 */
function snapshotSheetRaw(reason) {
  let raw;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch (error) {
    return;
  }
  if (!raw) return;
  if (restorePoints[0] && JSON.stringify(restorePoints[0].sheet) === raw) return;

  try {
    pushRestorePoint(reason, JSON.parse(raw));
  } catch (error) {
    console.warn('Could not create a restore point:', error);
  }
}

function timeAgo(at) {
  const seconds = Math.max(0, Math.round((Date.now() - at) / 1000));
  if (seconds < 45) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(at).toLocaleDateString();
}

function sheetSummary(sheet) {
  const name = String(sheet.meta?.name || '').trim() || 'Unnamed adventurer';
  const level = num(sheet.meta?.level, 1);
  const className = String(sheet.meta?.className || '').trim();
  return `${name} · level ${level}${className ? ` ${className}` : ''}`;
}

const auditOverlay = document.createElement('div');
auditOverlay.className = 'history-overlay';
auditOverlay.hidden = true;
document.body.append(auditOverlay);

/** The audit for the sheet on screen: the sheet, its weapons and its missing class features. */
function currentAudit() {
  const data = srdData();
  const known = (Array.isArray(state.features) ? state.features : []).map((feature) => feature.name);
  return sheetAudit(state, {
    ruleset: rulesetKey(),
    weapons: sheetWeapons(),
    missingFeatures: data
      ? missingClassFeatures(data.features || [], state.meta.className, state.meta.level, known, state.meta.subclass)
      : [],
  });
}

function renderAuditPanel() {
  const findings = currentAudit();
  auditOverlay.innerHTML = `
    <div class="history-panel audit-panel" role="dialog" aria-modal="true" aria-labelledby="audit-title">
      <div class="history-head">
        <div>
          <h2 id="audit-title">Sheet audit</h2>
          <p class="hint">${findings.length
            ? `${findings.length} thing${findings.length === 1 ? '' : 's'} to look at. Nothing here is changed for you.`
            : 'Nothing to flag: the sheet agrees with itself and the SRD tables.'}</p>
        </div>
        <button type="button" class="icon-btn" data-audit-action="close" aria-label="Close sheet audit">×</button>
      </div>
      ${findings.length
        ? `<ul class="audit-list">${findings.map((item) => `
            <li class="audit-item is-${item.severity}">
              <div class="audit-meta">
                <strong>${esc(item.label)}</strong>
                <span>${esc(item.detail)}</span>
              </div>
              <button type="button" class="btn small" data-audit-action="go" data-card="${esc(item.card)}"
                aria-label="Go to the ${esc(item.card)} card">${esc(item.card)}</button>
            </li>`).join('')}</ul>`
        : '<p class="empty">No warnings.</p>'}
    </div>`;
}

/**
 * Opening the audit loads the class data first, because the features a class
 * gains are what the catch-up part of the audit is made of.
 */
async function openAudit() {
  if (state.meta.className && !srdData()) {
    try {
      await loadSrdData(rulesetKey());
    } catch (error) {
      /* Audit what can be audited without the library. */
    }
  }
  renderAuditPanel();
  auditOverlay.hidden = false;
  document.body.style.overflow = 'hidden';
  auditOverlay.querySelector('[data-audit-action="close"]').focus();
}

function hideAudit() {
  if (auditOverlay.hidden) return;
  auditOverlay.hidden = true;
  document.body.style.overflow = '';
}

function closeAudit() {
  hideAudit();
  const trigger = document.querySelector('[data-action="audit"]');
  if (trigger) trigger.focus();
}

/** Scroll the named card into view and ring it, so the finding has a place. */
function jumpToCard(label) {
  const card = Array.from(document.querySelectorAll('#app section.card'))
    .find((section) => section.getAttribute('aria-label') === label);
  if (!card) return;
  card.scrollIntoView({ block: 'center' });
  card.setAttribute('tabindex', '-1');
  card.focus({ preventScroll: true });
  card.classList.add('is-pointed');
  setTimeout(() => card.classList.remove('is-pointed'), 1800);
}

auditOverlay.addEventListener('click', (event) => {
  const action = event.target.closest('[data-audit-action]');
  if (action) {
    if (action.dataset.auditAction === 'close') closeAudit();
    else if (action.dataset.auditAction === 'go') {
      const card = action.dataset.card;
      hideAudit();
      jumpToCard(card);
    }
    return;
  }
  if (event.target === auditOverlay) closeAudit();
});

const historyOverlay = document.createElement('div');
historyOverlay.className = 'history-overlay';
historyOverlay.hidden = true;
document.body.append(historyOverlay);

function renderHistoryPanel() {
  historyOverlay.innerHTML = `
    <div class="history-panel" role="dialog" aria-modal="true" aria-labelledby="history-title">
      <div class="history-head">
        <div>
          <h2 id="history-title">Save history</h2>
          <p class="hint">Restore points stay in this browser. Restoring keeps your current sheet as a new restore point.</p>
        </div>
        <button type="button" class="icon-btn" data-history-action="close" aria-label="Close save history">×</button>
      </div>
      ${restorePoints.length
        ? `<ul class="history-list">${restorePoints.map((entry) => `
            <li>
              <div class="history-meta">
                <strong>${esc(entry.reason)}</strong>
                <span>${esc(sheetSummary(entry.sheet))} · ${esc(timeAgo(entry.at))}</span>
              </div>
              <button type="button" class="btn small" data-history-action="restore" data-id="${esc(entry.id)}">Restore</button>
            </li>`).join('')}</ul>`
        : '<p class="empty">No restore points yet. One is saved as you edit, and before New sheet or an import.</p>'}
    </div>`;
}

function openHistory() {
  renderHistoryPanel();
  historyOverlay.hidden = false;
  document.body.style.overflow = 'hidden';
  historyOverlay.querySelector('[data-history-action="close"]').focus();
}

function hideHistory() {
  if (historyOverlay.hidden) return;
  historyOverlay.hidden = true;
  document.body.style.overflow = '';
}

function closeHistory() {
  hideHistory();
  const trigger = document.querySelector('[data-action="history"]');
  if (trigger) trigger.focus();
}

function restoreHistory(id) {
  const entry = restorePoints.find((item) => item.id === id);
  if (!entry) return;

  // Keep the sheet being replaced, so a restore is itself reversible, and make
  // sure the merged list does not bring the restored point back.
  writeRestorePoints([
    { id: uid(), at: Date.now(), reason: 'Before restore', sheet: clone(state) },
    ...restorePoints.filter((item) => item.id !== id),
  ], [id]);

  // Restore points carry no journal, so the session log this tab holds stays.
  const keepJournal = Array.isArray(state.journal) ? clone(state.journal) : [];
  clearTimeout(saveTimer);
  saveTimer = null;
  state = normalize(mergeDefaults(defaultState(), clone(entry.sheet)));
  clearUndo();
  if (!state.journal.length) state.journal = keepJournal;
  pendingFocus = null;
  lastEditAt = Date.now();
  hideHistory();
  render();
  saveNow();
  toast('Sheet restored', `${entry.reason} · ${timeAgo(entry.at)}`);
}

/** The sheet as it was before an action, for the stack's cap. */
function rememberUndo(label) {
  if (!hasCharacter || startPrompt) return;
  undoStack.push({ label: String(label || 'change'), sheet: clone(state) });
  if (undoStack.length > UNDO_LIMIT) undoStack = undoStack.slice(-UNDO_LIMIT);
}

function undoLast() {
  const entry = undoStack.pop();
  if (entry) {
    state = normalize(mergeDefaults(defaultState(), entry.sheet));
    hasCharacter = true;
    startPrompt = false;
    lastEditAt = Date.now();
    commit();
    toast('Undid one action', String(entry.label).replace(/-/g, ' '));
    return;
  }
  // History is a separate, deliberate restore: an undo never reaches into it,
  // where a checkpoint could hold a character that is no longer on the sheet.
  toast('Nothing to undo yet', 'Undo covers this sheet’s last 30 actions; History keeps earlier checkpoints.');
}

historyOverlay.addEventListener('click', (event) => {
  const action = event.target.closest('[data-history-action]');
  if (action) {
    if (action.dataset.historyAction === 'close') closeHistory();
    else if (action.dataset.historyAction === 'restore') restoreHistory(action.dataset.id);
    return;
  }
  if (event.target === historyOverlay) closeHistory();
});

/* ------------------------------------------------------------------ */
/* SRD library                                                        */
/* ------------------------------------------------------------------ */

const srdOverlay = document.createElement('div');
srdOverlay.className = 'srd-overlay';
srdOverlay.hidden = true;
document.body.append(srdOverlay);

const srdLoads = {};
let srdTab = 'spells';
let srdTriggerTab = 'spells';
let srdQuery = '';
let srdFailed = false;
let srdVisible = [];
/* Spell filters are a view, not sheet state, so they are not saved or exported. */
const spellFilter = { query: '', level: 'all', ritual: false, concentration: false };
/* The journal's filter is a view too: it narrows the card and the printed
   journal, never the entries themselves, and is not saved with the sheet. */
const journalFilter = { query: '', kind: 'all' };
/* Every kind the journal picker offers, in the order it offers them. */
const JOURNAL_FILTER_KINDS = [
  ['all', 'All entries'],
  ['rest', 'Rests'],
  ['level', 'Levels'],
  ['cast', 'Casts'],
  ['hp', 'HP changes'],
  ['roll', 'Rolls'],
  ['condition', 'Conditions'],
  ['save', 'Death saves'],
  ['slot', 'Spell slots'],
  ['item', 'Items'],
  ['resource', 'Class resources'],
  ['session', 'Session markers'],
];
// Tracked while the bundled weapons are fetched for the attack rows, so a
// failed fetch does not retry on every render.
let srdWeaponsLoading = false;
const srdWeaponsFailed = new Set();

function srdData() {
  return (window.SRD && window.SRD[rulesetKey()]) || null;
}

/** Magic items are their own file, fetched only when that library tab opens. */
function itemsData() {
  return (window.SRD_ITEMS && window.SRD_ITEMS[rulesetKey()]) || null;
}

const itemsLoads = {};
function loadItemsData(edition = rulesetKey()) {
  if (window.SRD_ITEMS && window.SRD_ITEMS[edition]) return Promise.resolve(true);
  if (!itemsLoads[edition]) {
    itemsLoads[edition] = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'srd-items.js';
      script.onload = () => resolve(true);
      script.onerror = () => reject(new Error('Could not load srd-items.js'));
      document.head.append(script);
    }).catch((error) => {
      delete itemsLoads[edition];
      throw error;
    });
  }
  return itemsLoads[edition];
}

/**
 * The SRD spell a row was added from, so its statistics can sit under the name.
 * Only a row still carrying its SRD tag gets them: once a row is edited it is
 * the character's own spell, and the sheet must not put words in its mouth.
 */
function spellForRow(entry) {
  const data = srdData();
  if (!data || !Array.isArray(data.spells) || !entry || !entry.srd) return null;
  const name = String(entry.srd).trim().toLowerCase();
  return data.spells.find((spell) => String(spell.name || '').trim().toLowerCase() === name) || null;
}

/*
 * The spell rows' attack and damage buttons are built from the formula in the
 * bundled data, which is fetched on demand. A sheet holding SRD spells asks for
 * its edition's file once, then re-renders so the buttons can appear.
 */
const spellDataLoads = new Set();
function ensureSpellData() {
  const edition = rulesetKey();
  if (srdData() || spellDataLoads.has(edition)) return;
  const spells = state.spellcasting && Array.isArray(state.spellcasting.spells) ? state.spellcasting.spells : [];
  if (!spells.some((entry) => entry && entry.srd)) return;
  spellDataLoads.add(edition);
  loadSrdData(edition).then(() => render()).catch(() => {});
}

/** The bundled data files are only fetched the first time the library opens. */
function loadSrdData(edition = rulesetKey()) {
  if (window.SRD && window.SRD[edition]) return Promise.resolve(true);
  if (!srdLoads[edition]) {
    srdLoads[edition] = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = RULESETS[edition].file;
      script.onload = () => resolve(true);
      script.onerror = () => reject(new Error(`Could not load ${RULESETS[edition].file}`));
      document.head.append(script);
    }).catch((error) => {
      delete srdLoads[edition];
      throw error;
    });
  }
  return srdLoads[edition];
}

function srdTabLabel() {
  const tab = SRD_TABS.find((entry) => entry.key === srdTab);
  return tab ? tab.label.toLowerCase() : 'entries';
}

function renderSrdPanel() {
  srdOverlay.innerHTML = `
    <div class="srd-panel" role="dialog" aria-modal="true" aria-labelledby="srd-title">
      <div class="srd-head">
        <div>
          <h2 id="srd-title">SRD library</h2>
          <p class="hint">Add a standard entry, or a homebrew one. Species and subclasses fill the identity pickers; feats are copied to Features with their prerequisite and text.</p>
        </div>
        <div class="srd-head-actions">
          <button type="button" class="btn small" data-srd-action="homebrew"
            title="Import homebrew spells, weapons, armour, items, features, species and subclasses">Homebrew…</button>
          <button type="button" class="icon-btn" data-srd-action="close" aria-label="Close SRD library">×</button>
        </div>
      </div>
      <div class="srd-controls">
        <input type="search" id="srd-search" value="${esc(srdQuery)}" placeholder="Search ${esc(srdTabLabel())}…"
          aria-label="Search the SRD library" autocomplete="off" spellcheck="false">
        <div class="srd-tabs" role="tablist" aria-label="SRD categories">
          ${SRD_TABS.map((tab) => `<button type="button" class="srd-tab ${tab.key === srdTab ? 'active' : ''}"
            role="tab" aria-selected="${tab.key === srdTab}" data-srd-tab="${tab.key}">${tab.label}</button>`).join('')}
        </div>
        <div class="srd-status">
          <span class="srd-edition" role="group" aria-label="Rules edition">
            ${Object.entries(RULESETS).map(([value, ruleset]) => `<button type="button"
              class="srd-edition-btn ${rulesetKey() === value ? 'active' : ''}" data-srd-edition="${value}"
              aria-pressed="${rulesetKey() === value}">${ruleset.short}</button>`).join('')}
          </span>
          <span class="hint" id="srd-count"></span>
        </div>
      </div>
      <ul class="srd-list" id="srd-list"></ul>
      <div class="srd-foot">
        Spells, equipment and features from SRD 5.1 (2014) and SRD 5.2 (2024), © Wizards of the Coast, licensed CC BY 4.0.
        Added spells, gear and features are copies — edit them on the sheet and your homebrew wins. Species and subclasses are chosen rather than copied.
      </div>
    </div>`;
}

function srdMatches(item) {
  const terms = srdQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return true;
  const haystack = [
    item.name, item.desc, item.category, item.prerequisite, item.className, item.school, item.dtype,
    item.mastery, item.time, item.range, item.duration, item.contents,
    item.rarity, item.type, item.attunement ? 'requires attunement' : '',
    (item.classes || []).join(' '), (item.props || []).join(' '),
  ].join(' ').toLowerCase();
  return terms.every((term) => haystack.includes(term));
}

/** "Origin · Prerequisite: Level 4+" for a feat row. */
function featMetaLine(feat) {
  if (!feat) return '';
  return [feat.category, feat.prerequisite ? `Prerequisite: ${feat.prerequisite}` : '']
    .filter(Boolean).join(' · ') || 'Feat';
}

/** The note a copied feat carries: its category, prerequisite and printed text. */
function featNotes(feat) {
  if (!feat) return '';
  return [feat.category, feat.prerequisite ? `Prerequisite: ${feat.prerequisite}` : '', feat.desc]
    .filter(Boolean).join(' · ');
}

function srdRow(item, index) {
  const addButton = (mode, label, className = 'btn small') =>
    `<button type="button" class="${className}" data-srd-add="${mode}" data-index="${index}">${label}</button>`;
  const badge = item.homebrew ? ' <span class="srd-badge">Homebrew</span>' : '';
  let meta = '';
  let extra = '';
  let description = item.desc || '';
  let actions = '';

  if (srdTab === 'spells') {
    meta = `${item.level === 0 ? 'Cantrip' : `Level ${item.level}`} · ${item.school} · ${item.time} · ${item.range}`;
    extra = [item.dice, item.duration, item.concentration ? 'concentration' : '', item.ritual ? 'ritual' : '', item.comp]
      .filter(Boolean).join(' · ');
    if (item.classes && item.classes.length) extra += ` · ${item.classes.join(', ')}`;
    actions = addButton('spell', 'Add spell');
  } else if (srdTab === 'weapons') {
    const damage = `${item.dmg} ${String(item.dtype || '').toLowerCase()}`.trim()
      + (item.versatile ? ` (${item.versatile} versatile)` : '');
    meta = [item.category, damage, formatCost(item.cost), item.weight ? `${item.weight} lb` : ''].filter(Boolean).join(' · ');
    extra = [
      ...(item.props || []),
      item.mastery ? `${item.mastery} mastery` : '',
      item.range === 'Ranged' && item.rangeNormal ? `${item.rangeNormal}${item.rangeLong ? `/${item.rangeLong}` : ''} ft` : '',
      item.range !== 'Ranged' && item.throw ? `thrown ${item.throw} ft` : '',
    ].filter(Boolean).join(' · ');
    actions = `${addButton('attack', 'Add attack')}${addButton('pack', 'To pack', 'mini-btn')}`;
  } else if (srdTab === 'armor') {
    const kind = item.category === 'Shield' ? 'Shield' : item.category && `${item.category} armor`;
    meta = [kind, `AC ${item.ac}`, formatCost(item.cost), item.weight ? `${item.weight} lb` : '']
      .filter(Boolean).join(' · ');
    extra = [item.strMin ? `Str ${item.strMin} required` : '', item.stealth ? 'Disadvantage on Stealth' : '']
      .filter(Boolean).join(' · ');
    actions = addButton('pack', 'Add to pack');
  } else if (srdTab === 'gear') {
    meta = [item.category, formatCost(item.cost), item.weight ? `${item.weight} lb` : ''].filter(Boolean).join(' · ');
    extra = item.contents ? `Contains ${item.contents}` : '';
    actions = addButton('pack', 'Add to pack');
  } else if (srdTab === 'items') {
    meta = [item.type, item.rarity, item.attunement ? 'requires attunement' : 'no attunement']
      .filter(Boolean).join(' · ');
    actions = addButton('magic', 'Add to pack');
  } else if (srdTab === 'feats') {
    meta = featMetaLine(item);
    actions = addButton('feat', 'Add feat');
  } else if (srdTab === 'species') {
    meta = 'Species';
    const skills = entrySkillLabels(item);
    extra = skills.length ? `Skills: ${skills.join(', ')}` : '';
    actions = addButton('species', 'Use species');
  } else if (srdTab === 'subclasses') {
    meta = [item.className && `${item.className} subclass`, item.level ? `Level ${num(item.level)}` : '']
      .filter(Boolean).join(' · ') || 'Subclass';
    const skills = entrySkillLabels(item);
    extra = skills.length ? `Skills: ${skills.join(', ')}` : '';
    actions = addButton('subclass', 'Use subclass');
  } else {
    meta = [item.className && `${item.className}${item.level ? ` ${item.level}` : ''}`, item.subclass || 'Class feature']
      .filter(Boolean).join(' · ');
    actions = addButton('feature', 'Add feature');
  }

  return `
    <li class="srd-item">
      <div class="srd-item-body">
        <h3>${esc(item.name)}${badge}</h3>
        <span class="srd-item-meta">${esc(meta)}</span>
        ${extra ? `<span class="srd-item-extra">${esc(extra)}</span>` : ''}
        ${description ? `<p class="srd-item-desc">${esc(description)}</p>` : ''}
      </div>
      <div class="srd-item-actions">${actions}</div>
    </li>`;
}

function renderSrdList() {
  const list = document.getElementById('srd-list');
  if (!list) return;
  const count = document.getElementById('srd-count');
  const data = srdTab === 'items' ? itemsData() : srdData();
  // Species and subclasses are homebrew-only tabs, so they still list even if
  // the edition's data file has not loaded (or could not).
  const localBrew = homebrewTabEntries(srdTab);

  if (!data && !localBrew.length) {
    srdVisible = [];
    const file = srdTab === 'items' ? 'srd-items.js' : RULESETS[rulesetKey()].file;
    list.innerHTML = srdFailed
      ? `<li class="srd-empty">Could not load ${esc(file)}. Check that it sits next to index.html, then reopen this panel.</li>`
      : '<li class="srd-empty">Loading the SRD library…</li>';
    if (count) count.textContent = '';
    return;
  }

  const all = libraryEntries(srdTab);
  const matches = all.filter(srdMatches);
  const brewCount = matches.filter((entry) => entry.homebrew).length;
  srdVisible = matches.slice(0, SRD_LIMIT);
  if (count) {
    count.textContent = matches.length === all.length
      ? `${all.length} ${srdTabLabel()}`
      : `${matches.length} match${matches.length === 1 ? '' : 'es'}`;
    if (matches.length > SRD_LIMIT) count.textContent += ` · first ${SRD_LIMIT}`;
    if (brewCount) count.textContent += ` · ${brewCount} homebrew`;
  }
  list.innerHTML = srdVisible.length
    ? srdVisible.map(srdRow).join('')
    : srdQuery.trim()
      ? '<li class="srd-empty">Nothing matches that search.</li>'
      : ['species', 'subclasses'].includes(srdTab)
        ? `<li class="srd-empty">No homebrew ${esc(srdTabLabel())} yet. Import a pack with the Homebrew… button.</li>`
        : '<li class="srd-empty">Nothing matches that search.</li>';
}

function startSrdLoad() {
  const edition = rulesetKey();
  srdFailed = false;
  renderSrdList();
  const loaded = srdTab === 'items' ? itemsData() : srdData();
  if (loaded) return;
  const load = srdTab === 'items' ? loadItemsData(edition) : loadSrdData(edition);
  load
    .then(() => {
      if (edition === rulesetKey()) renderSrdList();
    })
    .catch(() => {
      if (edition !== rulesetKey()) return;
      srdFailed = true;
      renderSrdList();
    });
}

function showSrdPanel() {
  renderSrdPanel();
  srdOverlay.hidden = false;
  document.body.style.overflow = 'hidden';
  const search = document.getElementById('srd-search');
  if (search) search.focus();
  startSrdLoad();
}

function openSrd(tab) {
  srdTab = SRD_TABS.some((entry) => entry.key === tab) ? tab : 'spells';
  srdTriggerTab = srdTab;
  srdQuery = '';
  srdFailed = false;
  showSrdPanel();
}

function closeSrd() {
  if (srdOverlay.hidden) return;
  srdOverlay.hidden = true;
  document.body.style.overflow = homebrewOverlay.hidden ? '' : 'hidden';
  const trigger = document.querySelector(`[data-action="open-srd"][data-tab="${srdTriggerTab}"]`);
  if (trigger) trigger.focus();
}

/** The sheet row a library entry is copied to; the copy remembers its source name. */
function srdCopyRow(mode, item) {
  if (mode === 'spell') {
    return { id: uid(), name: item.name, level: num(item.level), prepared: true, srd: item.name };
  }
  if (mode === 'attack') {
    const bonus = weaponMod(item) + profBonus(state.meta.level);
    return { id: uid(), name: item.name, bonus: fmt(bonus), magic: 0, damage: weaponDamageText(item), srd: item.name };
  }
  if (mode === 'pack') {
    return { id: uid(), name: item.name, qty: num(item.qty, 1) || 1, weight: num(item.weight), srd: item.name };
  }
  if (mode === 'magic') {
    // Magic items usually weigh nothing, so the description matters more than
    // a weight; it travels with the copy and opens under the row.
    return {
      id: uid(), name: item.name, qty: 1, weight: 0, attuned: false,
      notes: item.desc || '', srd: item.name,
    };
  }
  if (mode === 'feature') {
    const notes = [item.className && `${item.className} ${item.level}`.trim(), item.desc].filter(Boolean).join(' · ');
    return { id: uid(), name: item.name, notes, srd: item.name };
  }
  if (mode === 'feat') {
    return { id: uid(), name: item.name, notes: featNotes(item), srd: item.name };
  }
  return null;
}

function addFromSrd(mode, item) {
  if (!item) return;
  // Species and subclasses are identity choices rather than sheet rows, so they
  // set the picker instead of being copied into a list.
  if (mode === 'species') {
    const entry = chooseIdentity('species', item.name, item);
    const skills = entrySkillLabels(entry);
    commit();
    toast(`${item.name} chosen`, ['Species is set on the identity card.',
      skills.length ? `${skills.join(', ')} marked proficient.` : ''].filter(Boolean).join(' '));
    return;
  }
  if (mode === 'subclass') {
    const timing = subclassTiming(state.meta.className, state.meta.level, rulesetKey());
    if (!timing.ready && !window.confirm(`${item.name}: ${timing.note}\n\nChoose it anyway?`)) return;
    const entry = chooseIdentity('subclass', item.name, item);
    const skills = entrySkillLabels(entry);
    const mismatch = item.className
      && String(item.className).toLowerCase() !== String(state.meta.className || '').toLowerCase();
    commit();
    toast(`${item.name} chosen`, [mismatch
      ? `It is a ${item.className} subclass — set Class to ${item.className} to match.`
      : 'Subclass is set on the identity card.',
    skills.length ? `${skills.join(', ')} marked proficient.` : ''].filter(Boolean).join(' '));
    return;
  }
  if (mode === 'spell') {
    const warning = spellLevelWarning(state.meta.className, state.meta.level, rulesetKey(), item.level);
    if (warning && !window.confirm(`${item.name}: ${warning}\n\nAdd it anyway?`)) return;
  }
  const row = srdCopyRow(mode, item);
  if (!row) return;
  if (mode === 'spell') state.spellcasting.spells.push(row);
  else if (mode === 'attack') state.attacks.push(row);
  else if (mode === 'pack' || mode === 'magic') state.inventory.push(row);
  else if (mode === 'feature' || mode === 'feat') state.features.push(row);
  commit();
  toast(`${item.name} added`, 'It is a copy — edit it on the sheet and your homebrew wins.');
  // The feat's whole benefit is the score increase, so take it now; the row is
  // also left with an Apply button for a reader who closes this dialog.
  if (mode === 'feat' && isAsiFeature(item)) openAsiDialog(item.name);
}

srdOverlay.addEventListener('input', (event) => {
  if (event.target.id !== 'srd-search') return;
  srdQuery = event.target.value;
  renderSrdList();
});

srdOverlay.addEventListener('click', (event) => {
  const add = event.target.closest('[data-srd-add]');
  if (add) {
    addFromSrd(add.dataset.srdAdd, srdVisible[Number(add.dataset.index)]);
    return;
  }
  const tab = event.target.closest('[data-srd-tab]');
  if (tab) {
    srdTab = tab.dataset.srdTab;
    srdOverlay.querySelectorAll('[data-srd-tab]').forEach((button) => {
      const active = button.dataset.srdTab === srdTab;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
    });
    renderSrdList();
    return;
  }
  const edition = event.target.closest('[data-srd-edition]');
  if (edition) {
    const value = edition.dataset.srdEdition;
    if (RULESETS[value] && value !== rulesetKey()) {
      state.meta.ruleset = value;
      commit();
      showSrdPanel();
    }
    return;
  }
  if (event.target.closest('[data-srd-action="homebrew"]')) {
    openHomebrew();
    return;
  }
  if (event.target.closest('[data-srd-action="close"]')) {
    closeSrd();
    return;
  }
  if (event.target === srdOverlay) closeSrd();
});

/** True while a dialog or the SRD library is covering the sheet. */
function sheetOverlayOpen() {
  return [asiOverlay, builderOverlay, buildOverlay, levelOverlay, homebrewOverlay, srdOverlay, historyOverlay, auditOverlay, importResultOverlay]
    .some((overlay) => overlay && !overlay.hidden);
}

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    if (!importResultOverlay.hidden) closeImportResult();
    else if (!asiOverlay.hidden) closeAsiDialog();
    else if (!builderOverlay.hidden) closeBuilder();
    else if (!buildOverlay.hidden) closeBuild();
    else if (!levelOverlay.hidden) closeLevelUp();
    else if (!homebrewOverlay.hidden) closeHomebrew();
    else if (!srdOverlay.hidden) closeSrd();
    else if (!historyOverlay.hidden) closeHistory();
    else if (!auditOverlay.hidden) closeAudit();
    return;
  }
  if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 'z') {
    const field = event.target;
    // A field keeps its own undo, so a mistyped number is not a lost character.
    if (field && (['INPUT', 'TEXTAREA'].includes(field.tagName) || field.isContentEditable)) return;
    if (sheetOverlayOpen() || !hasCharacter || startPrompt) return;
    event.preventDefault();
    undoLast();
    return;
  }
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  const target = event.target;
  // Arrow keys walk the skill list: eighteen rows is the one list too long to
  // tab through at the table.
  const skill = target && target.closest ? target.closest('[data-action="roll-skill"]') : null;
  if (skill && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
    const list = Array.from(document.querySelectorAll('[data-action="roll-skill"]'));
    const at = list.indexOf(skill);
    const to = list[clamp(at + (event.key === 'ArrowDown' ? 1 : -1), 0, list.length - 1)];
    if (to && to !== skill) {
      event.preventDefault();
      to.focus();
    }
    return;
  }
  // Never take a key from a field being typed in, from a dialog, or from the
  // start screen, where the sheet does not exist yet.
  if (!target || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable) return;
  if (sheetOverlayOpen() || !hasCharacter || startPrompt) return;
  if (event.key === '/') {
    const input = document.getElementById('dice-input');
    if (!input) return;
    event.preventDefault();
    input.focus();
    input.select();
    return;
  }
  if (event.key === 'i' || event.key === 'I') {
    event.preventDefault();
    rollInitiative();
    return;
  }
  if (event.key === '?') {
    event.preventDefault();
    toast('Keyboard shortcuts', '/ dice formula · i initiative · Ctrl/Cmd+Z undo one action · ↑ ↓ move through skills · Shift-click advantage');
  }
});

/* ------------------------------------------------------------------ */
/* Homebrew library                                                   */
/* ------------------------------------------------------------------ */

/*
 * A homebrew pack is a plain file the table can keep in a spreadsheet: a JSON
 * object (or a bare array) of typed entries, or the same rows as CSV. Imports
 * merge by type + name, so re-importing an edited file updates those entries
 * instead of duplicating them, and nothing else in the library is removed.
 */

const HOMEBREW_CSV_COLUMNS = [
  'Type', 'Name', 'Qty', 'Level', 'School', 'Cast Time', 'Range', 'Components', 'Duration',
  'Concentration', 'Ritual', 'Class', 'Skills', 'Tools', 'Languages', 'Category', 'AC', 'Strength', 'Stealth',
  'Damage', 'Damage Type', 'Properties', 'Weight (lb)', 'Cost', 'Description',
];

/** Canonical types, the SRD tab each lands in and how a copy reaches the sheet. */
const HOMEBREW_TYPES = {
  spell: { tab: 'spells', label: 'Spell', plural: 'spells', copy: 'spell' },
  weapon: { tab: 'weapons', label: 'Weapon', plural: 'weapons', copy: 'attack' },
  armor: { tab: 'armor', label: 'Armor', plural: 'armor', copy: 'pack' },
  gear: { tab: 'gear', label: 'Item', plural: 'items', copy: 'pack' },
  feature: { tab: 'features', label: 'Feature', plural: 'features', copy: 'feature' },
  species: { tab: 'species', label: 'Species', plural: 'species', copy: 'species' },
  subclass: { tab: 'subclasses', label: 'Subclass', plural: 'subclasses', copy: 'subclass' },
};

const HOMEBREW_TYPE_ALIASES = {
  spell: 'spell', spells: 'spell',
  weapon: 'weapon', weapons: 'weapon',
  armor: 'armor', armour: 'armor', armors: 'armor', armours: 'armor',
  gear: 'gear', item: 'gear', items: 'gear', equipment: 'gear',
  feature: 'feature', features: 'feature',
  species: 'species', specie: 'species', race: 'species', races: 'species', ancestry: 'species', lineage: 'species',
  subclass: 'subclass', subclasses: 'subclass', archetype: 'subclass', archetypes: 'subclass', path: 'subclass',
};

/** The spreadsheet's header names, mapped to the keys a pack entry uses. */
const HOMEBREW_CSV_KEYS = {
  type: 'type',
  name: 'name',
  qty: 'qty',
  quantity: 'qty',
  level: 'level',
  school: 'school',
  'cast time': 'time',
  time: 'time',
  range: 'range',
  components: 'comp',
  comp: 'comp',
  duration: 'duration',
  concentration: 'concentration',
  ritual: 'ritual',
  class: 'className',
  skills: 'skills',
  proficiencies: 'skills',
  'skill proficiencies': 'skills',
  tools: 'tools',
  'tool proficiencies': 'tools',
  languages: 'languages',
  'language proficiencies': 'languages',
  category: 'category',
  ac: 'ac',
  strength: 'strMin',
  'str required': 'strMin',
  stealth: 'stealth',
  damage: 'dmg',
  'damage type': 'dtype',
  properties: 'props',
  'weight (lb)': 'weight',
  weight: 'weight',
  cost: 'cost',
  description: 'desc',
  desc: 'desc',
};

function homebrewType(value) {
  return HOMEBREW_TYPE_ALIASES[String(value || '').trim().toLowerCase()] || '';
}

function homebrewBool(value) {
  if (typeof value === 'boolean') return value;
  return /^(yes|true|1|y|x)$/i.test(String(value === undefined || value === null ? '' : value).trim());
}

/** A Properties cell or JSON array, as a clean list. */
function splitHomebrewList(value) {
  if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean);
  return String(value === undefined || value === null ? '' : value)
    .split(/[;,]/).map((item) => item.trim()).filter(Boolean);
}

/** A canonical sheet skill key from a label, a key, or loose spreadsheet text. */
function skillKey(value) {
  const wanted = String(value === undefined || value === null ? '' : value)
    .trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!wanted) return '';
  const skill = SKILLS.find((entry) => entry.key.replace(/-/g, '') === wanted
    || entry.label.toLowerCase().replace(/[^a-z0-9]/g, '') === wanted);
  return skill ? skill.key : '';
}

/** Known skill keys plus any names a pack got wrong, for the import summary. */
function normalizeSkillList(value) {
  const keys = [];
  const unknown = [];
  splitHomebrewList(value).forEach((name) => {
    const key = skillKey(name);
    if (!key) {
      unknown.push(name);
      return;
    }
    if (!keys.includes(key)) keys.push(key);
  });
  return { keys, unknown };
}

/** Tool or language names a pack grants, trimmed and de-duplicated. */
function normalizeNameList(value) {
  const list = splitHomebrewList(value)
    .map((name) => String(name).trim().slice(0, 60))
    .filter(Boolean);
  return list.filter((name, index) => list.findIndex((other) => other.toLowerCase() === name.toLowerCase()) === index);
}

/** The canonical skills an entry grants, ready for skillProfs. */
function entrySkillKeys(entry) {
  const list = entry && Array.isArray(entry.skills) ? entry.skills : [];
  return list.map((value) => skillKey(value)).filter((key, index, all) => key && all.indexOf(key) === index);
}

function skillLabel(key) {
  const skill = SKILLS.find((entry) => entry.key === key);
  return skill ? skill.label : String(key || '');
}

function entrySkillLabels(entry) {
  return entrySkillKeys(entry).map(skillLabel);
}

/** "15 gp" (or a {quantity, unit} object) as the cost shape the sheet uses. */
function parseCostText(value) {
  if (isObject(value)) {
    const quantity = Math.max(0, num(value.quantity));
    const unit = COINS.includes(String(value.unit)) ? String(value.unit) : 'gp';
    return quantity ? { quantity, unit } : null;
  }
  const match = String(value === undefined || value === null ? '' : value).trim()
    .match(/^(\d+(?:\.\d+)?)\s*([a-z]{2})?$/i);
  if (!match) return null;
  const quantity = Number(match[1]);
  const unit = match[2] ? match[2].toLowerCase() : 'gp';
  if (!quantity || !COINS.includes(unit)) return null;
  return { quantity, unit };
}

/**
 * One imported record, in the shape the SRD library renders. Accepts the keys
 * a JSON pack uses and the canonical keys the CSV reader produces. Returns
 * `{ entry }` or `{ problem }` with a reason fit for the import summary.
 */
function normalizeHomebrewEntry(raw) {
  if (!isObject(raw)) return { problem: 'not an object' };
  const type = homebrewType(raw.type);
  if (!type) return { problem: `unknown type "${String(raw.type || '').trim()}"` };
  const name = String(raw.name || '').trim().slice(0, 120);
  if (!name) return { problem: 'missing Name' };

  const text = (value) => String(value === undefined || value === null ? '' : value).trim();
  const numberProblem = (value, label) => (value !== '' && value !== undefined && value !== null
    && !Number.isFinite(Number(value)) ? `${label} must be a number` : '');

  const weightRaw = raw.weight;
  const weightProblem = numberProblem(weightRaw, 'Weight');
  if (weightProblem) return { problem: weightProblem };
  const cost = parseCostText(raw.cost);
  const traits = Array.isArray(raw.traits) ? raw.traits.join(' · ') : raw.traits;
  const desc = text(raw.desc ?? raw.description ?? raw.notes ?? (type === 'species' ? traits : ''));

  if (type === 'spell') {
    const levelProblem = numberProblem(raw.level, 'Level');
    if (levelProblem) return { problem: levelProblem };
    return {
      entry: {
        type,
        name,
        level: clamp(Math.round(num(raw.level, 0)), 0, 9),
        school: text(raw.school),
        time: text(raw.time),
        range: text(raw.range),
        comp: text(raw.comp),
        duration: text(raw.duration),
        concentration: homebrewBool(raw.concentration),
        ritual: homebrewBool(raw.ritual),
        classes: splitHomebrewList(raw.classes ?? raw.className ?? raw.class),
        desc,
      },
    };
  }

  if (type === 'weapon') {
    const dmg = text(raw.dmg ?? raw.damage);
    if (dmg && !/^\d+d\d+(?:\s*[+-]\s*\d+)?$/i.test(dmg)) return { problem: 'Damage must look like 1d8' };
    const category = text(raw.category);
    const ranged = /ranged/i.test(text(raw.range)) || /ranged/i.test(category);
    return {
      entry: {
        type,
        name,
        category,
        range: ranged ? 'Ranged' : 'Melee',
        dmg: dmg.toLowerCase(),
        dtype: text(raw.dtype ?? raw.damageType),
        props: splitHomebrewList(raw.props ?? raw.properties),
        weight: Math.max(0, num(weightRaw)),
        cost: cost || undefined,
        versatile: text(raw.versatile) || undefined,
        mastery: text(raw.mastery) || undefined,
        desc,
      },
    };
  }

  if (type === 'armor') {
    if (raw.ac === '' || raw.ac === undefined || raw.ac === null) return { problem: 'missing AC' };
    const acProblem = numberProblem(raw.ac, 'AC');
    if (acProblem) return { problem: acProblem };
    const strengthProblem = numberProblem(raw.strMin, 'Strength');
    if (strengthProblem) return { problem: strengthProblem };
    return {
      entry: {
        type,
        name,
        category: text(raw.category) || 'Light',
        ac: clamp(Math.round(num(raw.ac, 10)), 0, 30),
        strMin: clamp(Math.round(num(raw.strMin)), 0, 30) || undefined,
        stealth: homebrewBool(raw.stealth),
        weight: Math.max(0, num(weightRaw)),
        cost: cost || undefined,
        desc,
      },
    };
  }

  if (type === 'gear') {
    return {
      entry: {
        type,
        name,
        category: text(raw.category),
        qty: Math.max(1, Math.round(num(raw.qty, 1))),
        weight: Math.max(0, num(weightRaw)),
        cost: cost || undefined,
        contents: text(raw.contents) || undefined,
        desc,
      },
    };
  }

  if (type === 'species') {
    const skills = normalizeSkillList(raw.skills ?? raw.proficiencies ?? raw.skillProficiencies);
    if (skills.unknown.length) return { problem: `unknown skill "${skills.unknown[0]}"` };
    return {
      entry: {
        type,
        name,
        skills: skills.keys,
        tools: normalizeNameList(raw.tools),
        languages: normalizeNameList(raw.languages),
        desc,
      },
    };
  }

  if (type === 'subclass') {
    const className = text(raw.className ?? raw.class);
    if (!className) return { problem: 'missing Class' };
    const levelProblem = numberProblem(raw.level, 'Level');
    if (levelProblem) return { problem: levelProblem };
    const skills = normalizeSkillList(raw.skills ?? raw.proficiencies ?? raw.skillProficiencies);
    if (skills.unknown.length) return { problem: `unknown skill "${skills.unknown[0]}"` };
    return {
      entry: {
        type,
        name,
        className,
        level: clamp(Math.round(num(raw.level, 3)), 1, 20),
        skills: skills.keys,
        tools: normalizeNameList(raw.tools),
        languages: normalizeNameList(raw.languages),
        desc,
      },
    };
  }

  const levelProblem = numberProblem(raw.level, 'Level');
  if (levelProblem) return { problem: levelProblem };
  return {
    entry: {
      type,
      name,
      className: text(raw.className ?? raw.class),
      level: clamp(Math.round(num(raw.level, 1)), 1, 20),
      desc,
    },
  };
}

/** Validates a batch, keeping the usable entries and a reason for each skip. */
function collectHomebrew(list, label = 'entry', startAt = 1) {
  const entries = [];
  const problems = [];
  if (list.length > HOMEBREW_LIMIT) problems.push(`only the first ${HOMEBREW_LIMIT} entries were read`);
  list.slice(0, HOMEBREW_LIMIT).forEach((raw, index) => {
    const result = normalizeHomebrewEntry(raw);
    if (result.problem) problems.push(`${label} ${index + startAt}: ${result.problem}`);
    else entries.push({ id: uid(), ...result.entry });
  });
  return { entries, problems };
}

function parseHomebrewJson(text) {
  let parsed;
  try {
    parsed = JSON.parse(String(text).replace(/^\uFEFF/, ''));
  } catch (error) {
    return { entries: [], problems: ['That file is not valid JSON.'] };
  }
  if (Array.isArray(parsed)) return collectHomebrew(parsed, 'entry', 1);
  if (isObject(parsed) && Array.isArray(parsed.entries)) return collectHomebrew(parsed.entries, 'entry', 1);
  const groups = ['spells', 'weapons', 'armor', 'gear', 'items', 'features', 'species', 'subclasses', 'races'];
  if (isObject(parsed) && groups.some((key) => Array.isArray(parsed[key]))) {
    const list = [];
    groups.forEach((key) => {
      (parsed[key] || []).forEach((item) => {
        if (isObject(item)) list.push({ ...item, type: homebrewType(key) });
      });
    });
    return collectHomebrew(list, 'entry', 1);
  }
  return { entries: [], problems: ['No entries found — expected {"entries": [...]}, a bare array, or {"spells": [...]} etc.'] };
}

function homebrewCsvColumns(header) {
  const columns = {};
  (header || []).forEach((cell, index) => {
    const key = String(cell || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const field = HOMEBREW_CSV_KEYS[key];
    if (field && columns[field] === undefined) columns[field] = index;
  });
  return columns;
}

function parseHomebrewCsv(text) {
  const rows = parseCsv(text);
  if (rows.length < 2) return { entries: [], problems: ['That CSV has no data rows.'] };
  const columns = homebrewCsvColumns(rows[0]);
  if (columns.type === undefined || columns.name === undefined) {
    return { entries: [], problems: ['The CSV needs Type and Name columns.'] };
  }
  const list = rows.slice(1).map((row) => {
    const entry = {};
    Object.keys(columns).forEach((field) => {
      entry[field] = csvValue(row[columns[field]]);
    });
    return entry;
  });
  return collectHomebrew(list, 'row', 2);
}

function homebrewCsvRows(entries) {
  const rows = [HOMEBREW_CSV_COLUMNS];
  (entries || []).forEach((entry) => {
    const type = homebrewType(entry.type);
    const cost = entry.cost && entry.cost.quantity ? `${entry.cost.quantity} ${entry.cost.unit}` : '';
    const spell = type === 'spell';
    const weapon = type === 'weapon';
    const armor = type === 'armor';
    const gear = type === 'gear';
    const subclass = type === 'subclass';
    const row = {
      Type: HOMEBREW_TYPES[type] ? HOMEBREW_TYPES[type].label : '',
      Name: entry.name,
      Qty: gear ? num(entry.qty, 1) : '',
      Level: spell || type === 'feature' || subclass ? num(entry.level) : '',
      School: spell ? entry.school || '' : '',
      'Cast Time': spell ? entry.time || '' : '',
      Range: spell ? entry.range || '' : weapon ? entry.range || '' : '',
      Components: spell ? entry.comp || '' : '',
      Duration: spell ? entry.duration || '' : '',
      Concentration: spell && entry.concentration ? 'Yes' : '',
      Ritual: spell && entry.ritual ? 'Yes' : '',
      Class: spell ? (entry.classes || []).join('; ') : type === 'feature' || subclass ? entry.className || '' : '',
      Skills: type === 'species' || subclass ? entrySkillLabels(entry).join('; ') : '',
      Tools: type === 'species' || subclass ? (entry.tools || []).join('; ') : '',
      Languages: type === 'species' || subclass ? (entry.languages || []).join('; ') : '',
      Category: weapon || armor || gear ? entry.category || '' : '',
      AC: armor ? num(entry.ac) : '',
      Strength: armor && entry.strMin ? num(entry.strMin) : '',
      Stealth: armor && entry.stealth ? 'Yes' : '',
      Damage: weapon ? entry.dmg || '' : '',
      'Damage Type': weapon ? entry.dtype || '' : '',
      Properties: weapon ? (entry.props || []).join('; ') : '',
      'Weight (lb)': spell || type === 'feature' || subclass || type === 'species' ? '' : num(entry.weight) || '',
      Cost: weapon || armor || gear ? cost : '',
      Description: entry.desc || '',
    };
    rows.push(HOMEBREW_CSV_COLUMNS.map((name) => row[name] ?? ''));
  });
  return rows;
}

function homebrewSummary(entries) {
  const parts = Object.keys(HOMEBREW_TYPES)
    .map((type) => {
      const count = (entries || []).filter((entry) => entry.type === type).length;
      if (!count) return '';
      return `${count} ${count === 1 ? HOMEBREW_TYPES[type].label.toLowerCase() : HOMEBREW_TYPES[type].plural}`;
    })
    .filter(Boolean);
  return parts.length ? parts.join(' · ') : 'No homebrew entries';
}

/** Adds or replaces by type + name; reports what changed. */
function mergeHomebrewEntries(existing, incoming) {
  const next = (existing || []).slice();
  let added = 0;
  let updated = 0;
  (incoming || []).forEach((entry) => {
    const key = `${entry.type}:${String(entry.name).trim().toLowerCase()}`;
    const at = next.findIndex((item) => `${item.type}:${String(item.name).trim().toLowerCase()}` === key);
    if (at === -1) {
      next.push({ ...entry, id: entry.id || uid() });
      added += 1;
    } else {
      next[at] = { ...entry, id: next[at].id || entry.id || uid() };
      updated += 1;
    }
  });
  return { entries: next, added, updated };
}

/* ---------------------------- storage ---------------------------- */

const homebrewOverlay = document.createElement('div');
homebrewOverlay.className = 'srd-overlay homebrew-overlay';
homebrewOverlay.hidden = true;
document.body.append(homebrewOverlay);

let homebrew = loadHomebrew();
let homebrewMessage = '';

function loadHomebrew() {
  try {
    const raw = localStorage.getItem(HOMEBREW_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    const entries = [];
    if (isObject(parsed) && Array.isArray(parsed.entries)) {
      parsed.entries.forEach((stored) => {
        const result = normalizeHomebrewEntry(stored);
        if (result.entry) entries.push({ ...result.entry, id: String(stored.id || uid()) });
      });
    }
    return { name: isObject(parsed) && typeof parsed.name === 'string' ? parsed.name : 'Homebrew', entries };
  } catch (error) {
    console.warn('Could not read the homebrew library:', error);
    return { name: 'Homebrew', entries: [] };
  }
}

function writeHomebrewStore(value) {
  try {
    localStorage.setItem(HOMEBREW_KEY, JSON.stringify(value));
    return true;
  } catch (error) {
    console.warn('Could not save the homebrew library:', error);
    return false;
  }
}

/** Replaces the pack, optionally keeping the old one as a one-step restore point. */
function setHomebrewPack(next, { backup = false } = {}) {
  if (backup && homebrew.entries.length) {
    try {
      localStorage.setItem(HOMEBREW_BACKUP_KEY, JSON.stringify(homebrew));
    } catch (error) {
      console.warn('Could not back up the homebrew library:', error);
    }
  }
  homebrew = next;
  if (!writeHomebrewStore(next)) {
    toast('Homebrew not saved', 'Browser storage is full. Export the library to keep a copy.');
  }
  renderSrdList();
  // Species, subclass and feature pickers on the sheet read the library, so
  // refresh them too — an import should be visible as soon as it is closed.
  render();
}

function readHomebrewBackup() {
  try {
    const raw = localStorage.getItem(HOMEBREW_BACKUP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!isObject(parsed) || !Array.isArray(parsed.entries)) return null;
    const entries = [];
    parsed.entries.forEach((stored) => {
      const result = normalizeHomebrewEntry(stored);
      if (result.entry) entries.push({ ...result.entry, id: String(stored.id || uid()) });
    });
    return { name: String(parsed.name || 'Homebrew'), entries };
  } catch (error) {
    return null;
  }
}

/** The edition's entries for one tab, homebrew first and shadowing the SRD by name. */
function homebrewTabEntries(tab) {
  return homebrew.entries
    .filter((entry) => HOMEBREW_TYPES[entry.type] && HOMEBREW_TYPES[entry.type].tab === tab)
    .map((entry) => ({ ...entry, homebrew: true }));
}

function libraryEntries(tab) {
  const srd = tab === 'items' ? (itemsData() || []) : ((srdData() && srdData()[tab]) || []);
  const brew = homebrewTabEntries(tab);
  if (!brew.length) return srd;
  const names = new Set(brew.map((entry) => String(entry.name || '').trim().toLowerCase()));
  return [...brew, ...srd.filter((entry) => !names.has(String(entry.name || '').trim().toLowerCase()))]
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
}

/** Homebrew class features join the SRD's, so level-up can offer them. */
function featureLibrary(srdFeatures) {
  return [...(srdFeatures || []), ...homebrew.entries.filter((entry) => entry.type === 'feature')];
}

/* ------------------------------ UI ------------------------------ */

function homebrewEntryDetail(entry) {
  if (entry.type === 'spell') {
    return [entry.level === 0 ? 'Cantrip' : `Level ${num(entry.level)}`, entry.school, entry.time, entry.range]
      .filter(Boolean).join(' · ');
  }
  if (entry.type === 'weapon') {
    return [entry.category, `${entry.dmg || ''} ${String(entry.dtype || '').toLowerCase()}`.trim(),
      entry.weight ? `${num(entry.weight)} lb` : ''].filter(Boolean).join(' · ');
  }
  if (entry.type === 'species') {
    const skills = entrySkillLabels(entry);
    const tools = Array.isArray(entry.tools) ? entry.tools : [];
    return [skills.length ? `Skills: ${skills.join(', ')}` : '', tools.length ? `Tools: ${tools.join(', ')}` : '']
      .filter(Boolean).join(' · ');
  }
  if (entry.type === 'subclass') {
    const skills = entrySkillLabels(entry);
    const tools = Array.isArray(entry.tools) ? entry.tools : [];
    return [entry.className && `${entry.className} subclass`, entry.level ? `Level ${num(entry.level)}` : '',
      skills.length ? `Skills: ${skills.join(', ')}` : '', tools.length ? `Tools: ${tools.join(', ')}` : '']
      .filter(Boolean).join(' · ');
  }
  if (entry.type === 'armor') {
    return [entry.category, `AC ${num(entry.ac)}`, entry.weight ? `${num(entry.weight)} lb` : '']
      .filter(Boolean).join(' · ');
  }
  if (entry.type === 'gear') {
    return [entry.category, num(entry.qty, 1) > 1 ? `× ${num(entry.qty)}` : '',
      entry.weight ? `${num(entry.weight)} lb` : ''].filter(Boolean).join(' · ');
  }
  return [entry.className, entry.level ? `Level ${num(entry.level)}` : ''].filter(Boolean).join(' · ');
}

function homebrewRow(entry) {
  const meta = HOMEBREW_TYPES[entry.type] ? HOMEBREW_TYPES[entry.type].label : 'Homebrew';
  const detail = homebrewEntryDetail(entry);
  return `
    <li class="srd-item homebrew-item">
      <div class="srd-item-body">
        <h3>${esc(entry.name)} <span class="srd-badge">${esc(meta)}</span></h3>
        ${detail ? `<span class="srd-item-meta">${esc(detail)}</span>` : ''}
        ${entry.desc ? `<p class="srd-item-desc">${esc(entry.desc)}</p>` : ''}
      </div>
      <div class="srd-item-actions">
        <button type="button" class="mini-btn" data-brew-add="${esc(entry.id)}">Add to sheet</button>
        <button type="button" class="mini-btn" data-brew-remove="${esc(entry.id)}"
          aria-label="Remove ${esc(entry.name)}">Remove</button>
      </div>
    </li>`;
}

function renderHomebrewPanel() {
  const backup = readHomebrewBackup();
  homebrewOverlay.innerHTML = `
    <div class="srd-panel homebrew-panel" role="dialog" aria-modal="true" aria-labelledby="homebrew-title">
      <div class="srd-head">
        <div>
          <h2 id="homebrew-title">Homebrew library</h2>
          <p class="hint">Spells, weapons, armour, items, class features, species and subclasses of your own. They appear in the SRD library on every sheet, homebrew features are offered by level-up, and species and subclasses fill the identity pickers.</p>
        </div>
        <button type="button" class="icon-btn" data-brew-action="close" aria-label="Close homebrew library">×</button>
      </div>
      <div class="homebrew-controls">
        <div class="homebrew-actions">
          <button type="button" class="btn primary small" data-brew-action="import">Import file…</button>
          <button type="button" class="btn small" data-brew-action="sample"
            title="Import the sample pack that ships in samples/homebrew-sample.json">Load sample</button>
          <button type="button" class="btn small" data-brew-action="export-json">Export JSON</button>
          <button type="button" class="btn small" data-brew-action="export-csv"
            title="Export every entry as a spreadsheet; an empty library exports just the header, ready to fill in">Export CSV</button>
          <button type="button" class="btn small" data-brew-action="restore" ${backup ? '' : 'disabled'}>Restore previous</button>
        </div>
        <input type="file" id="homebrew-file" accept="application/json,.json,text/csv,.csv" hidden>
        <p class="hint homebrew-count">${esc(homebrewSummary(homebrew.entries))}</p>
        ${homebrewMessage ? `<p class="hint homebrew-message">${esc(homebrewMessage)}</p>` : ''}
      </div>
      <ul class="srd-list">
        ${homebrew.entries.length
    ? homebrew.entries.map(homebrewRow).join('')
    : '<li class="srd-empty">No homebrew yet. Import a JSON pack or a CSV — the format is in the README.</li>'}
      </ul>
      <div class="srd-foot homebrew-foot">
        <span>Homebrew lives in this browser, like the sheet. Export it to keep a copy or move it to another browser.</span>
        ${homebrew.entries.length
    ? '<button type="button" class="mini-btn" data-brew-action="add-all">Add all to this sheet</button>'
    : ''}
      </div>
    </div>`;
}

function openHomebrew() {
  homebrewMessage = '';
  renderHomebrewPanel();
  homebrewOverlay.hidden = false;
  document.body.style.overflow = 'hidden';
  const importButton = homebrewOverlay.querySelector('[data-brew-action="import"]');
  if (importButton) importButton.focus();
}

function closeHomebrew() {
  if (homebrewOverlay.hidden) return;
  homebrewOverlay.hidden = true;
  document.body.style.overflow = srdOverlay.hidden ? '' : 'hidden';
  const trigger = document.querySelector('[data-action="homebrew"]');
  if (trigger) trigger.focus();
}

function homebrewExportName() {
  return `homebrew-library-${dateStamp()}`;
}

function exportHomebrewJson() {
  const pack = {
    format: 'adventurers-ledger-homebrew',
    version: 1,
    name: homebrew.name,
    entries: homebrew.entries.map(({ id, ...entry }) => entry),
  };
  const blob = new Blob([JSON.stringify(pack, null, 2)], { type: 'application/json' });
  const filename = downloadBlob(`${homebrewExportName()}.json`, blob);
  toast(homebrew.entries.length ? 'Homebrew exported' : 'Empty pack exported', filename);
}

function exportHomebrewCsv() {
  const rows = homebrewCsvRows(homebrew.entries);
  const body = rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
  const blob = new Blob(['\uFEFF', body, '\r\n'], { type: 'text/csv;charset=utf-8' });
  const filename = downloadBlob(`${homebrewExportName()}.csv`, blob);
  toast(homebrew.entries.length ? 'Homebrew CSV exported' : 'CSV template exported',
    `${rows.length - 1} row${rows.length === 1 ? '' : 's'} · ${filename}`);
}

/**
 * The worked example that ships with the app. Fetching keeps one copy of the
 * data in samples/ instead of embedding it here; a page opened straight from
 * disk cannot fetch it, so the failure points at the file to import by hand.
 */
function loadHomebrewSample() {
  if (typeof fetch !== 'function') {
    homebrewMessage = 'Open the site over http:// or import samples/homebrew-sample.json directly.';
    renderHomebrewPanel();
    toast('Could not load the sample', 'Import samples/homebrew-sample.json instead.');
    return;
  }
  fetch('samples/homebrew-sample.json', { cache: 'no-cache' })
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.text();
    })
    .then((text) => applyHomebrewImport(parseHomebrewJson(text), 'homebrew-sample.json'))
    .catch(() => {
      homebrewMessage = 'The sample sits beside index.html — import samples/homebrew-sample.json directly.';
      renderHomebrewPanel();
      toast('Could not load the sample', 'Import samples/homebrew-sample.json instead.');
    });
}

function importHomebrewFile(file) {
  const reader = new FileReader();
  reader.onload = () => {
    const text = String(reader.result || '');
    const looksCsv = /\.csv$/i.test(file.name) || !/^\s*[{[]/.test(text.replace(/^\uFEFF/, ''));
    applyHomebrewImport(looksCsv ? parseHomebrewCsv(text) : parseHomebrewJson(text), file.name);
  };
  reader.onerror = () => toast('Import failed', 'The file could not be read.');
  reader.readAsText(file);
}

function applyHomebrewImport(result, filename) {
  const entries = (result && result.entries) || [];
  const problems = (result && result.problems) || [];
  if (!entries.length) {
    homebrewMessage = problems[0] || 'No usable entries in that file.';
    renderHomebrewPanel();
    toast('Nothing imported', homebrewMessage);
    return;
  }

  const lines = [
    `Import ${entries.length} homebrew entr${entries.length === 1 ? 'y' : 'ies'} from ${filename}?`,
    '',
    homebrewSummary(entries),
  ];
  if (problems.length) {
    lines.push(`${problems.length} row${problems.length === 1 ? '' : 's'} skipped:`);
    problems.slice(0, 5).forEach((problem) => lines.push(`· ${problem}`));
    if (problems.length > 5) lines.push(`· and ${problems.length - 5} more`);
  }
  lines.push('', 'Entries with the same type and name are updated. Nothing is removed.');
  if (!window.confirm(lines.join('\n'))) return;

  const merged = mergeHomebrewEntries(homebrew.entries, entries);
  setHomebrewPack({ ...homebrew, entries: merged.entries }, { backup: true });
  homebrewMessage = '';
  renderHomebrewPanel();
  toast('Homebrew imported', `${merged.added} added · ${merged.updated} updated${problems.length ? ` · ${problems.length} skipped` : ''}`);
}

function addHomebrewToSheet(entries) {
  if (!entries.length) return;
  // One restore point for the whole batch, so Undo walks a bulk add back in one step.
  pushRestorePoint('Before homebrew import', state);
  lastEditAt = Date.now();
  entries.forEach((entry) => {
    const meta = HOMEBREW_TYPES[entry.type];
    if (!meta) return;
    if (meta.copy === 'species' || meta.copy === 'subclass') {
      chooseIdentity(meta.copy, entry.name, entry);
      return;
    }
    const row = srdCopyRow(meta.copy, entry);
    if (!row) return;
    if (meta.copy === 'spell') state.spellcasting.spells.push(row);
    else if (meta.copy === 'attack') state.attacks.push(row);
    else if (meta.copy === 'feature') state.features.push(row);
    else state.inventory.push(row);
  });
  commit();
}

/** Whether the sheet already records a copy of this entry, tagged or renamed. */
function sheetHasHomebrew(entry) {
  const meta = HOMEBREW_TYPES[entry.type];
  if (!meta) return false;
  const name = String(entry.name || '').trim().toLowerCase();
  if (meta.copy === 'species') return String((state.meta || {}).race || '').trim().toLowerCase() === name;
  if (meta.copy === 'subclass') return String((state.meta || {}).subclass || '').trim().toLowerCase() === name;
  const list = meta.copy === 'spell' ? state.spellcasting.spells
    : meta.copy === 'attack' ? state.attacks
      : meta.copy === 'feature' ? state.features
        : state.inventory;
  return list.some((row) => String(row.srd || '').trim().toLowerCase() === name
    || String(row.name || '').trim().toLowerCase() === name);
}

/** The homebrew species or subclass of this name, if the library has one. */
function homebrewIdentityEntry(type, name) {
  const key = String(name || '').trim().toLowerCase();
  if (!key) return null;
  return homebrew.entries.find((entry) => entry.type === type
    && String(entry.name || '').trim().toLowerCase() === key) || null;
}

const GRANT_SOURCES = ['background', 'species', 'subclass'];

/** A fresh ownership map for skills, tools or languages. */
function emptyGrantMap() {
  return { background: [], species: [], subclass: [] };
}

/** A skill the player changed by hand is no longer owned by any identity. */
function clearSkillGrant(key) {
  if (!isObject(state.meta.skillGrants)) return;
  GRANT_SOURCES.forEach((source) => {
    const list = Array.isArray(state.meta.skillGrants[source]) ? state.meta.skillGrants[source] : [];
    state.meta.skillGrants[source] = list.filter((item) => item !== key);
  });
}

/** Which identity currently owns a granted proficiency, for its tooltip. */
function skillGrantSource(key) {
  if (!isObject(state.meta.skillGrants)) return '';
  const grants = state.meta.skillGrants;
  if ((grants.background || []).includes(key)) return state.meta.background ? `${state.meta.background} background` : 'background';
  if ((grants.species || []).includes(key)) return state.meta.race ? `${state.meta.race} species` : 'species';
  if ((grants.subclass || []).includes(key)) return state.meta.subclass ? `${state.meta.subclass} subclass` : 'subclass';
  return '';
}

function grantNameKey(name) {
  return String(name || '').trim().toLowerCase();
}

/** A tool or language the player edited or removed is no longer owned by an identity. */
function clearNameGrant(kind, name) {
  const key = grantNameKey(name);
  if (!key || !isObject(state.meta[kind])) return;
  GRANT_SOURCES.forEach((source) => {
    const list = Array.isArray(state.meta[kind][source]) ? state.meta[kind][source] : [];
    state.meta[kind][source] = list.filter((item) => grantNameKey(item) !== key);
  });
}

function listHasName(list, name) {
  const key = grantNameKey(name);
  return (list || []).some((item) => grantNameKey(isObject(item) ? item.name : item) === key);
}

function addNameRow(list, name) {
  const value = String(name || '').trim().slice(0, 60);
  if (!value || listHasName(list, value)) return false;
  list.push({ id: uid(), name: value });
  return true;
}

function removeNameRow(list, name) {
  const key = grantNameKey(name);
  return (list || []).filter((item) => grantNameKey(isObject(item) ? item.name : item) !== key);
}

/**
 * Applies a species, subclass or background's skills. Only the ranks the entry
 * itself added are recorded, so leaving that identity later cannot remove a
 * proficiency the player picked by hand; a rank at expertise is never lowered.
 * `target` is the sheet, or a builder draft with the same shape.
 */
function applyIdentitySkills(source, entry, target = state) {
  if (!target || !isObject(target.meta)) return { added: [], removed: [] };
  if (!isObject(target.meta.skillGrants)) target.meta.skillGrants = emptyGrantMap();
  const previous = Array.isArray(target.meta.skillGrants[source]) ? target.meta.skillGrants[source] : [];
  const others = GRANT_SOURCES.filter((key) => key !== source)
    .flatMap((key) => (Array.isArray(target.meta.skillGrants[key]) ? target.meta.skillGrants[key] : []));
  const next = entrySkillKeys(entry);

  previous.forEach((key) => {
    if (next.includes(key) || others.includes(key)) return;
    if (num(target.skillProfs[key]) === 1) target.skillProfs[key] = 0;
  });

  const kept = [];
  next.forEach((key) => {
    const wasOff = num(target.skillProfs[key]) === 0;
    if (wasOff) target.skillProfs[key] = 1;
    // A skill another identity also grants stays co-owned, so removing one
    // source cannot clear a proficiency the other still provides.
    if (wasOff || previous.includes(key) || others.includes(key)) kept.push(key);
  });
  target.meta.skillGrants[source] = kept;
  return { added: next.filter((key) => !previous.includes(key)), removed: previous.filter((key) => !next.includes(key)) };
}

/** The same ownership rule for tools and languages, matched by name. */
function applyNameGrants(kind, source, names, target = state) {
  if (!target || !isObject(target.meta)) return;
  const grantMap = kind === 'toolGrants' ? 'toolGrants' : 'languageGrants';
  const listKey = grantMap === 'toolGrants' ? 'tools' : 'languages';
  if (!isObject(target.meta[grantMap])) target.meta[grantMap] = emptyGrantMap();
  const previous = Array.isArray(target.meta[grantMap][source]) ? target.meta[grantMap][source] : [];
  const others = GRANT_SOURCES.filter((key) => key !== source)
    .flatMap((key) => (Array.isArray(target.meta[grantMap][key]) ? target.meta[grantMap][key] : []));
  const next = (Array.isArray(names) ? names : [])
    .map((name) => String(name || '').trim().slice(0, 60))
    .filter(Boolean)
    .filter((name, index, all) => all.findIndex((other) => grantNameKey(other) === grantNameKey(name)) === index);
  if (!Array.isArray(target[listKey])) target[listKey] = [];

  previous.forEach((name) => {
    const key = grantNameKey(name);
    if (next.some((item) => grantNameKey(item) === key) || others.some((item) => grantNameKey(item) === key)) return;
    target[listKey] = removeNameRow(target[listKey], name);
  });

  const kept = [];
  next.forEach((name) => {
    const had = listHasName(target[listKey], name);
    addNameRow(target[listKey], name);
    if (!had || previous.some((item) => grantNameKey(item) === grantNameKey(name))
      || others.some((item) => grantNameKey(item) === grantNameKey(name))) kept.push(name);
  });
  target.meta[grantMap][source] = kept;
}

/** Applies every proficiency an identity grants — skills, tools and languages. */
function applyIdentityGrants(source, entry, target = state) {
  applyIdentitySkills(source, entry, target);
  applyNameGrants('toolGrants', source, entry && entry.tools, target);
  applyNameGrants('languageGrants', source, entry && entry.languages, target);
}

/** Sets the species or subclass and applies the skills its library entry grants. */
function chooseIdentity(source, name, entry = homebrewIdentityEntry(source, name)) {
  const value = String(name || '').trim();
  if (source === 'species') {
    state.meta.race = value;
    state.meta.speciesChoice = '';
  } else state.meta.subclass = value;
  applyIdentityGrants(source, entry);
  return entry;
}

function addAllHomebrewToSheet() {
  if (!homebrew.entries.length) return;
  // Species and subclasses set one picker each, so a bulk add would only keep
  // the last one; they are chosen individually from the library instead.
  const copyable = homebrew.entries.filter((entry) => {
    const meta = HOMEBREW_TYPES[entry.type];
    return meta && meta.copy !== 'species' && meta.copy !== 'subclass';
  });
  const pending = copyable.filter((entry) => !sheetHasHomebrew(entry));
  const skipped = copyable.length - pending.length;
  if (!pending.length) {
    toast('Nothing to add', copyable.length
      ? 'Every homebrew entry has been copied already.'
      : 'Species and subclasses are chosen with the pickers on the sheet.');
    return;
  }
  const confirmed = window.confirm(
    `Add ${pending.length} homebrew entr${pending.length === 1 ? 'y' : 'ies'} to ${state.meta.name || 'this sheet'}?\n\n`
    + (skipped ? `${skipped} already on the sheet will be skipped.\n\n` : '')
    + 'They are copies — edit them on the sheet as usual. A restore point is kept under History.',
  );
  if (!confirmed) return;
  addHomebrewToSheet(pending);
  toast('Homebrew added', `${pending.length} entr${pending.length === 1 ? 'y' : 'ies'} copied to the sheet.${skipped ? ` ${skipped} already there.` : ''}`);
}

function restoreHomebrewBackup() {
  const backup = readHomebrewBackup();
  if (!backup) {
    toast('No restore point', 'One is kept each time the library is imported, restored or trimmed.');
    return;
  }
  const confirmed = window.confirm(
    `Restore ${backup.entries.length} homebrew entries from before the last change?\n\n`
    + 'The current library becomes the restore point, so you can swap back.',
  );
  if (!confirmed) return;
  homebrewMessage = '';
  setHomebrewPack(backup, { backup: true });
  renderHomebrewPanel();
  toast('Homebrew restored', homebrewSummary(homebrew.entries));
}

homebrewOverlay.addEventListener('click', (event) => {
  const action = event.target.closest('[data-brew-action]');
  if (action) {
    switch (action.dataset.brewAction) {
      case 'close': closeHomebrew(); break;
      case 'import': {
        const input = document.getElementById('homebrew-file');
        if (input) input.click();
        break;
      }
      case 'sample': loadHomebrewSample(); break;
      case 'export-json': exportHomebrewJson(); break;
      case 'export-csv': exportHomebrewCsv(); break;
      case 'restore': restoreHomebrewBackup(); break;
      case 'add-all': addAllHomebrewToSheet(); break;
      default: break;
    }
    return;
  }
  const add = event.target.closest('[data-brew-add]');
  if (add) {
    const entry = homebrew.entries.find((item) => item.id === add.dataset.brewAdd);
    const meta = entry && HOMEBREW_TYPES[entry.type];
    if (entry && meta) addFromSrd(meta.copy, entry);
    return;
  }
  const remove = event.target.closest('[data-brew-remove]');
  if (remove) {
    const entry = homebrew.entries.find((item) => item.id === remove.dataset.brewRemove);
    if (!entry) return;
    if (!window.confirm(`Remove "${entry.name}" from the homebrew library? Entries already on a sheet are kept.`)) return;
    homebrewMessage = '';
    setHomebrewPack({ ...homebrew, entries: homebrew.entries.filter((item) => item.id !== entry.id) }, { backup: true });
    renderHomebrewPanel();
    toast('Homebrew entry removed', entry.name);
    return;
  }
  if (event.target === homebrewOverlay) closeHomebrew();
});

document.addEventListener('change', (event) => {
  const target = event.target;
  if (!target || target.id !== 'homebrew-file') return;
  const file = target.files && target.files[0];
  target.value = '';
  if (file) importHomebrewFile(file);
});

/* ------------------------------------------------------------------ */
/* State access helpers                                               */
/* ------------------------------------------------------------------ */

function getPath(object, path) {
  return path.split('.').reduce((cursor, key) => (isObject(cursor) ? cursor[key] : undefined), object);
}

function setPath(object, path, value) {
  const keys = path.split('.');
  let cursor = object;
  for (let index = 0; index < keys.length - 1; index += 1) {
    if (!isObject(cursor[keys[index]])) cursor[keys[index]] = {};
    cursor = cursor[keys[index]];
  }
  cursor[keys[keys.length - 1]] = value;
}

function resolveListItem(list, id) {
  if (list === 'slots') return state.spellcasting.slots[num(id)];
  if (list === 'spells') return state.spellcasting.spells.find((item) => item.id === id);
  if (list === 'attacks' || list === 'inventory' || list === 'features'
    || list === 'tools' || list === 'languages' || list === 'effects'
    || list === 'companions') {
    return state[list].find((item) => item.id === id);
  }
  return null;
}

function readValue(target) {
  if (target.type === 'checkbox') return target.checked;
  if (target.type === 'number') {
    const raw = target.value.trim();
    return raw === '' ? '' : Number(raw);
  }
  return target.value;
}

function handleField(target) {
  // While a decimal point or minus sign is being typed ("0.", "-"), number
  // inputs report an empty value. Ignore those keystrokes instead of wiping it.
  if (target.type === 'number' && target.validity && target.validity.badInput) return;

  const { path, list, id, field } = target.dataset;
  const item = path ? null : resolveListItem(list, id);
  if (!path && (!item || !field)) return;

  const value = readValue(target);
  const current = path ? getPath(state, path) : getPath(item, field);
  // Re-rendering the same value would erase in-progress input such as the
  // decimal point in "0.", which the browser reports as unchanged.
  if (current === value) return;

  // Ability scores and level feed every weapon row, so rows still carrying the
  // old numbers follow the change; hand-typed ones wait for the sync chip.
  const previousRolls = path && (path.startsWith('abilities.') || path === 'meta.level')
    ? { scores: { ...state.abilities }, level: state.meta.level }
    : null;
  if (path) {
    setPath(state, path, value);
    if (previousRolls) {
      state.attacks = syncedAttacks(state.attacks, previousRolls,
        { scores: state.abilities, level: state.meta.level }, sheetWeapons());
    }
    // The pips only mean anything at 0 HP, so coming back up clears them.
    if (path === 'combat.curHp' && num(value) > 0) clearDeathSaves(state);
    // Background grants differ between printings; re-read the chosen one.
    if (path === 'meta.ruleset') {
      applyIdentityGrants('background', srdBackground(state.meta.background, rulesetKey()));
      // A species' walking speed changed printing; follow it while Speed still
      // holds the old printing's number.
      if (!homebrewIdentityEntry('species', state.meta.race)) {
        applySpeciesSpeed(state.meta.race, state.meta.race,
          rulesetKey() === '2024' ? '2014' : '2024', rulesetKey());
      }
    }
  } else {
    // A hand-edited tool or language is no longer the identity's to remove.
    if (field === 'name' && (list === 'tools' || list === 'languages')) {
      clearNameGrant(list === 'tools' ? 'toolGrants' : 'languageGrants', item.name);
    }
    // Recording proficiency changes what a weapon row derives, so a row still
    // carrying the old numbers follows the tick; a row typed over waits for
    // the sync chip, like every other hand edit.
    const before = list === 'attacks' && field === 'proficient'
      ? attackDerivation(item, state.abilities, state.meta.level, sheetWeapons())
      : null;
    // Row fields take dotted paths too, so a counter can edit uses.max.
    setPath(item, field, value);
    // Attacks per action is a whole number from 1 to the maximum, so it is
    // clamped as it is typed rather than left for the next load to correct.
    if (list === 'attacks' && field === 'count') {
      const count = attackCount(item);
      if (count > 1) item.count = count;
      else delete item.count;
    }
    // Rounds left on an effect are whole, never negative and never fractional.
    if (list === 'effects' && field === 'rounds') item.rounds = effectRounds(item.rounds);
    // A companion's armour class and hit points are whole, and current HP is
    // never above the maximum: a maximum typed lower brings it down with it.
    if (list === 'companions' && (field === 'ac' || field === 'hpMax')) {
      item.hpMax = companionHpMax(item.hpMax);
      item.ac = clamp(Math.round(num(item.ac, 10)), 0, 40);
      item.hpCur = clamp(Math.round(num(item.hpCur, item.hpMax)), 0, item.hpMax);
    }
    if (list === 'companions' && field === 'hpCur') {
      item.hpCur = clamp(Math.round(num(item.hpCur, 0)), 0, companionHpMax(item.hpMax));
    }
    if (before && attackMatches(item, before)) {
      const after = attackDerivation(item, state.abilities, state.meta.level, sheetWeapons());
      if (after) {
        item.bonus = after.bonus;
        item.damage = after.damage;
      }
    }
    // Any edit turns an SRD copy into homebrew, so the accent is dropped —
    // except marking a use spent or a weapon's proficiency, neither of which
    // changes the feature or weapon itself.
    if (item.srd && field !== 'prepared' && field !== 'proficient' && field !== 'attuned'
      && field !== 'count' && !field.startsWith('uses.')) delete item.srd;
  }
  commit();
  if (path === 'meta.ruleset') {
    toast(`Rules: ${RULESETS[rulesetKey()].label}`, RULESETS[rulesetKey()].note);
  }
}

/* ------------------------------------------------------------------ */
/* Derived values                                                     */
/* ------------------------------------------------------------------ */

function skillBonus(skill) {
  const base = abilityMod(state.abilities[skill.ability]);
  const rank = num(state.skillProfs[skill.key]);
  return base + (rank > 0 ? profBonus(state.meta.level) * rank : 0);
}

function spellStats() {
  const ability = state.spellcasting.ability || 'int';
  const modifier = abilityMod(state.abilities[ability]);
  const pb = profBonus(state.meta.level);
  return { dc: 8 + pb + modifier, attack: pb + modifier };
}

function carriedWeight() {
  return state.inventory.reduce((sum, item) => sum + num(item.qty) * num(item.weight), 0);
}

/** Attunement is capped at three items, so the sheet counts the ticks. */
const ATTUNEMENT_LIMIT = 3;

function attunedCount(inventory) {
  return (inventory || []).filter((item) => item && item.attuned === true).length;
}

/** True when more items are ticked than attunement allows. */
function attunementOver(inventory) {
  return attunedCount(inventory) > ATTUNEMENT_LIMIT;
}

/**
 * How many attack rolls this row makes with one Attack action: 2 for a Fighter
 * with Extra Attack, or for a light weapon swung again with two-weapon
 * fighting. One is the default, and the count is clamped like every other
 * number an import can carry.
 */
function attackCount(attack) {
  return clamp(Math.round(num(attack && attack.count, 1)), 1, ATTACKS_PER_ACTION_MAX);
}

/**
 * Rounds left on a timed effect, clamped like every other number a save or an
 * import can carry. Zero means the effect has run out.
 */
function effectRounds(value) {
  return clamp(Math.round(num(value, EFFECT_ROUNDS_DEFAULT)), 0, EFFECT_ROUNDS_MAX);
}

/** True once an effect has spent its last round and is only waiting to be cleared. */
function effectExpired(effect) {
  return effectRounds(effect && effect.rounds) === 0;
}

/**
 * Spend one round: every effect still running loses a round and stops at zero.
 * A spent effect stays on the sheet, so the table can see what just ended
 * instead of watching the row disappear mid-fight.
 */
function tickEffects(effects) {
  return (effects || []).map((effect) => (
    isObject(effect) ? { ...effect, rounds: Math.max(0, effectRounds(effect.rounds) - 1) } : effect
  ));
}

/**
 * A companion's maximum hit points, clamped like every other number a save or
 * an import can carry. Zero is legal: a stat block may leave the number blank.
 */
function companionHpMax(value) {
  return clamp(Math.round(num(value, 1)), 0, 999);
}

/**
 * A companion's hit points after damage: temporary hit points are not part of
 * this model, so the number comes straight off and stops at zero. The row it was
 * handed is left alone; the caller writes the result back.
 */
function companionDamage(companion, amount) {
  if (!isObject(companion)) return { taken: 0, hpCur: 0, down: false };
  const max = companionHpMax(companion.hpMax);
  const cur = clamp(Math.round(num(companion && companion.hpCur, max)), 0, max);
  const total = Math.max(0, Math.round(num(amount)));
  const hpCur = Math.max(0, cur - total);
  return { taken: cur - hpCur, hpCur, down: hpCur === 0 };
}

/** Healing a companion stops at its maximum and never goes below zero. */
function companionHeal(companion, amount) {
  if (!isObject(companion)) return { healed: 0, hpCur: 0 };
  const max = companionHpMax(companion.hpMax);
  const cur = clamp(Math.round(num(companion && companion.hpCur, max)), 0, max);
  const total = Math.max(0, Math.round(num(amount)));
  const hpCur = Math.min(max, cur + total);
  return { healed: hpCur - cur, hpCur };
}

/**
 * The class resources this class, level and ruleset grant, in the order the
 * class hands them out. A homebrew or unset class grants none: the sheet will
 * not guess at a table it does not have.
 */
function classResourceList(className, level, abilities, ruleset) {
  const table = CLASS_RESOURCES[ruleset] || CLASS_RESOURCES[2014];
  const wanted = String(className || '').trim().toLowerCase();
  const name = Object.keys(table).find((key) => key.toLowerCase() === wanted);
  if (!name) return [];
  const mods = { cha: abilityMod(isObject(abilities) ? abilities.cha : 10) };
  return table[name](clamp(Math.round(num(level, 1)), 1, 20), mods);
}

/**
 * Uses spent on a resource, clamped to what the class grants. An unlimited
 * resource has no spend to track, and a level that dropped below the stored
 * spend only hides it: the count comes back if the level does.
 */
function resourceUsed(sheet, resource) {
  if (!isObject(resource)) return 0;
  const limit = resource.max === null ? 0 : Math.max(0, Math.round(num(resource.max)));
  const stored = isObject(sheet) && isObject(sheet.resources) && isObject(sheet.resources[resource.key])
    ? num(sheet.resources[resource.key].used)
    : 0;
  return clamp(Math.round(stored), 0, limit);
}

function setResourceUsed(sheet, key, used) {
  const target = isObject(sheet) ? sheet : state;
  if (!isObject(target.resources)) target.resources = {};
  const value = clamp(Math.round(num(used)), 0, RESOURCE_USES_MAX);
  if (!isObject(target.resources[key])) target.resources[key] = { used: value };
  else target.resources[key].used = value;
  return value;
}

/**
 * What a rest leaves spent. 'all' clears the count; a number returns only that
 * many uses, which is what 5.5e does for Rage, Second Wind, Channel Divinity
 * and Wild Shape on a short rest.
 */
function rechargedUses(used, max, gain) {
  const limit = Math.max(0, Math.round(num(max)));
  const spent = clamp(Math.round(num(used)), 0, limit);
  if (gain === 'all') return 0;
  return Math.max(0, spent - clamp(Math.round(num(gain)), 0, limit));
}

/** How the counter refills, in the words the sheet prints under it. */
function resourceRechargeLabel(resource) {
  if (!isObject(resource)) return '';
  if (resource.recharge === 'short') {
    return resource.shortGain === 'all' ? 'short rest' : '1 back on a short rest';
  }
  return 'long rest';
}

function attackBonusNumber(bonus) {
  const match = String(bonus || '').match(/[+-]?\d+/);
  return match ? Number(match[0]) : 0;
}

/** The bonus actually rolled: the typed bonus plus the item's magic bonus. */
function attackTotal(attack) {
  return attackBonusNumber(attack && attack.bonus) + num(attack && attack.magic);
}

/** Adds a flat number to a dice formula's modifier: '1d8+2' with +1 becomes '1d8+3'. */
function withFlatBonus(formula, flat) {
  const text = String(formula || '');
  const bonus = Math.round(num(flat));
  if (!bonus) return text;
  const dice = text.match(/^\s*(\d*d\d+)(?:\s*([+-])\s*(\d+))?/i);
  if (!dice) return text;
  const modifier = dice[2] ? (dice[2] === '-' ? -1 : 1) * Number(dice[3]) : 0;
  const next = modifier + bonus;
  return `${dice[1]}${next > 0 ? `+${next}` : next < 0 ? `${next}` : ''}`;
}

function extractDamageFormula(damage) {
  const match = String(damage || '').match(/\d*d\d+(?:\s*[+-]\s*\d+)?/i);
  return match ? match[0] : null;
}

/**
 * A critical hit doubles the dice and leaves the flat part alone: '2d6+3'
 * becomes '4d6+3', so a high ability score and a +1 sword's magic bonus are
 * added once, not twice. Text with no dice comes back unchanged.
 */
function critFormula(formula) {
  const text = String(formula || '');
  let found = false;
  const doubled = text.replace(/(\d*)d(\d+)/gi, (match, count, faces) => {
    found = true;
    return `${(count === '' ? 1 : Number(count)) * 2}d${faces}`;
  });
  return found ? doubled : text;
}

function rulesetKey() {
  return RULESETS[state.meta.ruleset] ? state.meta.ruleset : '2014';
}

const EXHAUSTION_2014 = [
  'ability check disadvantage',
  'speed halved',
  'attack and save disadvantage',
  'HP maximum halved',
  'speed 0',
  'death',
];

function exhaustionText() {
  const level = clamp(num(state.combat.exhaustion), 0, 6);
  if (!level) return 'No penalty';
  if (rulesetKey() === '2024') {
    if (level >= 6) return 'Death';
    const speed = Math.max(0, num(state.combat.speed) - level * 5);
    return `−${level * 2} to d20 tests · speed ${speed} ft`;
  }
  return EXHAUSTION_2014.slice(0, level).join(' · ');
}

/** SRD weapons hit with the better of Strength or Dexterity when finesse or ranged. */
function weaponMod(weapon) {
  const str = abilityMod(state.abilities.str);
  const dex = abilityMod(state.abilities.dex);
  if (weapon.range === 'Ranged') return dex;
  if ((weapon.props || []).includes('Finesse')) return Math.max(str, dex);
  return str;
}

function weaponDamageText(weapon) {
  const type = String(weapon.dtype || '').toLowerCase();
  const parts = [];
  if (weapon.dmg) {
    parts.push(`${weapon.dmg}${fmt(weaponMod(weapon))}${type ? ` ${type}` : ''}`);
  } else {
    // A few weapons (the net) deal no damage, so no ability modifier applies.
    parts.push('No damage');
  }
  if (weapon.versatile) parts.push(`${weapon.versatile} versatile`);
  if (weapon.mastery) parts.push(`${weapon.mastery} mastery`);
  if ((weapon.props || []).includes('Special')) parts.push('Special');
  return parts.join(' · ');
}

function formatCost(cost) {
  return cost && cost.quantity ? `${cost.quantity} ${cost.unit}` : '—';
}

/**
 * The rulebook's own shorthand for a weapon's properties: finesse, a thrown or
 * ammunition range, the versatile die, and its 2024 mastery. The dataset tags a
 * dagger with "Monk", which no printed stat block shows, so it is left out.
 */
function weaponPropertyLine(weapon) {
  if (!isObject(weapon)) return '';
  const parts = [];
  (Array.isArray(weapon.props) ? weapon.props : []).forEach((prop) => {
    const name = String(prop || '').trim();
    if (!name || name === 'Monk') return;
    if (name === 'Ammunition') {
      parts.push(weapon.rangeLong ? `Ammunition (${weapon.rangeNormal}/${weapon.rangeLong} ft)` : 'Ammunition');
    } else if (name === 'Thrown') {
      parts.push(weapon.throw ? `Thrown (${weapon.throw} ft)` : 'Thrown');
    } else if (name === 'Versatile') {
      parts.push(weapon.versatile ? `Versatile (${weapon.versatile})` : 'Versatile');
    } else {
      parts.push(name);
    }
  });
  if (weapon.mastery) parts.push(`${weapon.mastery} mastery`);
  return parts.join(' · ');
}

/**
 * One line of a spell's statistics as the SRD prints them, with concentration
 * and ritual called out because they are what a table forgets mid-fight.
 */
function spellStatLine(spell) {
  if (!isObject(spell)) return '';
  // Components print as initials, and a material component can carry its
  // description in brackets ("SM (a pinch of sand)"). Only the initials before
  // that description are components, or its letters would be read as more.
  const initials = String(spell.comp || '').toUpperCase().match(/^[VSM](?:[,\s]*[VSM])*/);
  const components = initials ? initials[0].replace(/[^VSM]/g, '').split('').join(', ') : '';
  const duration = String(spell.duration || '').trim();
  return [
    String(spell.school || '').trim(),
    String(spell.time || '').trim(),
    String(spell.range || '').trim(),
    components,
    duration ? `${duration}${spell.concentration ? ' (concentration)' : ''}` : '',
    spell.ritual ? 'ritual' : '',
  ].filter(Boolean).join(' · ');
}

/**
 * The damage formula the SRD prints for a spell, when it has one the sheet can
 * roll. A spell can print more than one term — 5.2.1 ice knife deals 1d10
 * piercing on a hit and 2d6 cold from the shard — and the dice roller adds
 * every term, so the whole line is kept. A spell with no `dice` (a utility
 * spell, or one whose formula is only in its text) returns nothing, so its row
 * keeps just `cast`.
 */
function spellDamageFormula(spell) {
  const dice = String((spell && spell.dice) || '').trim();
  return /^\d*d\d+(?:\s*[+-]\s*(?:\d*d\d+|\d+))*$/i.test(dice) ? dice.replace(/\s+/g, '') : '';
}

/**
 * Whether the printed text makes the spell an attack roll. The bundled data has
 * no attack flag, so the SRD's own words — "make a ranged spell attack" — are
 * the signal; a save spell such as fireball is not one.
 */
function spellIsAttack(spell) {
  return /\bspell attack\b/i.test(String((spell && spell.desc) || ''));
}

/**
 * A cantrip's damage at the character's level. The SRD prints the steps beside
 * the spell — "5th level (2d10)" in 5.1, "levels 5 (2d10)" in 5.2.1 — so the
 * highest step the character has reached is the die the table rolls. A cantrip
 * with no steps (eldritch blast adds beams instead) keeps its printed formula.
 */
function cantripDamage(spell, level) {
  const base = spellDamageFormula(spell);
  if (!base || num(spell && spell.level) !== 0) return base;
  const reach = clamp(Math.round(num(level, 1)), 1, 20);
  let best = '';
  let bestAt = 0;
  const pattern = /(\d+)(?:st|nd|rd|th)?\s*(?:levels?\s*)?\((\d+d\d+)\)/gi;
  let match;
  while ((match = pattern.exec(String((spell && spell.desc) || '')))) {
    const at = Number(match[1]);
    if (![5, 11, 17].includes(at) || at > reach || at <= bestAt) continue;
    bestAt = at;
    best = match[2];
  }
  return best || base;
}

/** The formula a spell row's `dmg` rolls: a cantrip's damage scales with level. */
function spellRollFormula(spell, level) {
  return num(spell && spell.level) === 0 ? cantripDamage(spell, level) : spellDamageFormula(spell);
}

/**
 * The printed sentence that raises a spell's damage or healing from a higher
 * slot. The SRD words it "the damage increases by 1d6 for each slot level above
 * 3rd", and a few spells name the part that grows ("the damage of an explosive
 * runes glyph", "both types of damage", "the damage the wall deals when it
 * appears") or count two slot levels per step ("for every two slot levels above
 * 2nd"). The words between "damage" and "increases" are read, never assumed, so
 * a spell that adds darts or beams instead still has no step.
 */
function upcastMatch(spell) {
  return String((spell && spell.desc) || '').match(
    /(?:damage|healing)[^.]{0,90}?\b(?:increases?|increase)\s+by\s+(\d+d\d+)[^.]*?\bfor (each|every)\s+(?:(\w+)\s+)?(?:spell\s+)?slot levels?\s+above\s+(\d+)/i);
}

/**
 * The printed step, if the text carries one. A spell with no step returns
 * nothing, so its damage is never scaled by a number the sheet made up.
 */
function upcastStep(spell) {
  const match = upcastMatch(spell);
  return match ? match[1] : '';
}

/**
 * How many slot levels one printed step is worth: one for "for each slot level",
 * two for flame blade and spiritual weapon's "for every two slot levels".
 */
function upcastInterval(spell) {
  const match = upcastMatch(spell);
  if (!match || match[2].toLowerCase() === 'each') return 1;
  return { one: 1, two: 2, three: 3 }[String(match[3] || '').toLowerCase()] || 1;
}

/**
 * The damage a spell rolls from a slot of this level: its printed formula plus
 * one printed step for every slot level above the spell's own. The step raises
 * the first term rolled on the same die. When the formula rolls no such die —
 * 5.2.1 ice knife prints 1d10 piercing and 2d6 cold against a 1d6 step — the
 * step's dice are added as their own term rather than dropped, so the higher
 * slot still rolls the die the sentence names. Without a step in the text
 * nothing is added.
 */
function upcastFormula(spell, slotLevel) {
  const base = spellDamageFormula(spell);
  if (!base) return base;
  const step = upcastStep(spell);
  const extra = clamp(Math.round(num(slotLevel)) - Math.round(num(spell && spell.level)), 0, 9);
  const steps = Math.floor(extra / upcastInterval(spell));
  if (!step || !steps) return base;
  const stepMatch = step.match(/^(\d+)d(\d+)$/i);
  if (!stepMatch) return base;
  const dice = Number(stepMatch[1]) * steps;
  const faces = stepMatch[2];
  const term = base.match(new RegExp(`(^|[+-])(\\d*)d${faces}(?!\\d)`));
  if (!term) return `${base}+${dice}d${faces}`;
  const at = term.index + term[1].length;
  const count = (term[2] === '' ? 1 : Number(term[2])) + dice;
  return `${base.slice(0, at)}${count}d${faces}${base.slice(at + term[2].length + 1 + faces.length)}`;
}

/**
 * Whether a slot above the spell's own level buys something the sheet cannot
 * apply itself. Every damage and healing step is rolled by `dmg`; the rest of
 * the printed paragraphs raise targets, a duration, a summon or a flat number
 * — aid's 5 hit points, magic weapon's +2 and +3, sleep's extra dice — which is
 * the table's to apply. Such a spell says so on `cast` rather than leaving a
 * spent higher slot looking as if it changed nothing.
 */
function upcastIsTextOnly(spell) {
  const desc = String((spell && spell.desc) || '');
  return /Higher levels:/.test(desc) && !upcastStep(spell);
}

/**
 * What this row's `dmg` would roll right now: a cantrip at the character's
 * level, or a levelled spell at the slot its last cast spent.
 */
function spellRowFormula(entry, spell) {
  if (!entry) return '';
  if (num(entry.level) !== 0) return upcastFormula(spell, num(spellCastLevels[entry.id], num(entry.level)));
  return spellRollFormula(spell, state.meta.level);
}

/**
 * The printed tags casting needs: whether the spell must be concentrated on and
 * how long it runs. An SRD row carries them in the bundled data; a homebrew row
 * carries the same fields in the library. A hand-typed name has neither.
 */
function spellCastMeta(entry) {
  const srd = spellForRow(entry);
  const source = srd || homebrewIdentityEntry('spell', entry && entry.name);
  if (!isObject(source)) return { concentration: false, duration: '', ritual: false };
  return {
    concentration: Boolean(source.concentration),
    duration: String(source.duration || '').trim(),
    ritual: Boolean(source.ritual),
  };
}

/** A ritual is cast without a slot, however many slots are left. */
function castAsRitual(level, meta) {
  return Math.round(num(level)) > 0 && Boolean(meta && meta.ritual);
}

/**
 * How many rounds a printed duration lasts, for the round timer. Instantaneous,
 * permanent and open-ended durations return 0, because there is nothing to
 * count down.
 */
function durationRounds(text) {
  const raw = String(text || '').toLowerCase();
  if (!raw || /instant|dispelled|permanent|special|until/.test(raw)) return 0;
  const match = raw.match(/(\d+)\s*(round|minute|hour|day)/);
  if (!match) return 0;
  const each = { round: 1, minute: 10, hour: 600, day: 14400 }[match[2]];
  return Math.round(num(match[1], 1) * each);
}

/**
 * The slot a spell of this level spends: the lowest ordinary slot at or above
 * it that is still free, or a Pact slot when that is high enough. Null means
 * there is nothing left to spend, and a cantrip spends nothing at all.
 */
function castSlotFor(sheet, level, pactLevel = 0) {
  const want = clamp(Math.round(num(level)), 0, 9);
  if (!want) return null;
  const casting = isObject(sheet) && isObject(sheet.spellcasting) ? sheet.spellcasting : {};
  const slots = Array.isArray(casting.slots) ? casting.slots : [];
  for (let index = want - 1; index < slots.length; index += 1) {
    const slot = slots[index];
    if (isObject(slot) && num(slot.used) < num(slot.total)) {
      return { kind: 'slot', index, level: index + 1 };
    }
  }
  const pact = casting.pact;
  if (isObject(pact) && num(pact.used) < num(pact.total) && num(pactLevel) >= want) {
    return { kind: 'pact', index: -1, level: Math.round(num(pactLevel)) };
  }
  return null;
}

/*
 * The spells whose printed components carry a price, and what each one costs.
 * Only components the book values are here: a pinch of sand or a drop of water
 * is not stock the sheet can count, and an unpriced focus is not a purse. The
 * list is checked against the bundled spell names by the rules test.
 *
 * `item` is the word an inventory row is matched by, `cost` is the price the SRD
 * prints, and `consumed` is true only where the spell says it uses the component
 * up. A pearl for *identify* is a focus the caster keeps, so the sheet names it
 * but does not spend it; the diamond for *revivify* is gone when the spell ends.
 *
 * Every row was read off the printed SRD 5.1 and 5.2.1 stat blocks: the item, the
 * price and whether the line says the spell consumes it. A component named only
 * by a coin (a copper piece) is still stock with a price, so it is listed too.
 *
 * SRD 5.1: 54 spells (chromatic orb is not in SRD 5.1 at all). SRD 5.2.1: 59
 * spells, adding Bless's holy symbol, chromatic orb, Summon Dragon, True Strike's
 * weapon and the 5.2.1 wording of the components the two editions share.
 */
const VALUED_COMPONENTS = {
  2014: {
    'Arcane Lock': [{ item: 'gold dust', cost: '25 gp', consumed: true }],
    'Arcane Sword': [{ item: 'platinum sword', cost: '250 gp' }],
    'Astral Projection': [
      { item: 'jacinth', cost: '1,000 gp', consumed: true },
      { item: 'silver bar', cost: '100 gp', consumed: true },
    ],
    Augury: [{ item: 'tokens', cost: '25 gp' }],
    Awaken: [{ item: 'agate', cost: '1,000 gp', consumed: true }],
    'Circle of Death': [{ item: 'black pearl', cost: '500 gp' }],
    Clairvoyance: [{ item: 'focus', cost: '100 gp' }],
    Clone: [
      { item: 'diamond', cost: '1,000 gp', consumed: true },
      { item: 'vessel', cost: '2,000 gp' },
    ],
    Contingency: [{ item: 'statuette', cost: '1,500 gp' }],
    'Continual Flame': [{ item: 'ruby dust', cost: '50 gp', consumed: true }],
    'Create Undead': [{ item: 'black onyx', cost: '150 gp' }],
    'Detect Thoughts': [{ item: 'copper piece', cost: '1 cp' }],
    Divination: [{ item: 'incense', cost: '25 gp', consumed: true }],
    'Find Familiar': [{ item: 'incense', cost: '10 gp', consumed: true }],
    'Find the Path': [{ item: 'divinatory tools', cost: '100 gp' }],
    Forbiddance: [{ item: 'powdered ruby', cost: '1,000 gp' }],
    Forcecage: [{ item: 'ruby dust', cost: '1,500 gp' }],
    Gate: [{ item: 'diamond', cost: '5,000 gp' }],
    'Gentle Repose': [{ item: 'copper piece', cost: '2 cp' }],
    'Glyph of Warding': [{ item: 'powdered diamond', cost: '200 gp', consumed: true }],
    'Greater Restoration': [{ item: 'diamond dust', cost: '100 gp', consumed: true }],
    'Guards and Wards': [{ item: 'silver rod', cost: '10 gp' }],
    Hallow: [{ item: 'incense', cost: '1,000 gp', consumed: true }],
    "Heroes' Feast": [{ item: 'gem-encrusted bowl', cost: '1,000 gp', consumed: true }],
    'Holy Aura': [{ item: 'reliquary', cost: '1,000 gp' }],
    Identify: [{ item: 'pearl', cost: '100 gp' }],
    'Illusory Script': [{ item: 'lead-based ink', cost: '10 gp', consumed: true }],
    Imprisonment: [{ item: 'statuette', cost: '500 gp per Hit Die' }],
    'Instant Summons': [{ item: 'sapphire', cost: '1,000 gp' }],
    'Legend Lore': [
      { item: 'incense', cost: '250 gp', consumed: true },
      { item: 'ivory strips', cost: '50 gp' },
    ],
    'Magic Circle': [{ item: 'powdered silver', cost: '100 gp', consumed: true }],
    'Magic Jar': [{ item: 'gem', cost: '500 gp' }],
    'Magic Mouth': [{ item: 'jade dust', cost: '10 gp', consumed: true }],
    'Magnificent Mansion': [{ item: 'silver spoon', cost: '5 gp' }],
    Nondetection: [{ item: 'diamond dust', cost: '25 gp', consumed: true }],
    'Planar Binding': [{ item: 'jewel', cost: '1,000 gp', consumed: true }],
    'Plane Shift': [{ item: 'metal rod', cost: '250 gp' }],
    'Programmed Illusion': [{ item: 'jade dust', cost: '25 gp' }],
    'Project Image': [{ item: 'replica', cost: '5 gp' }],
    'Raise Dead': [{ item: 'diamond', cost: '500 gp', consumed: true }],
    Reincarnate: [{ item: 'rare oils', cost: '1,000 gp', consumed: true }],
    Resurrection: [{ item: 'diamond', cost: '1,000 gp', consumed: true }],
    Revivify: [{ item: 'diamond', cost: '300 gp', consumed: true }],
    Scrying: [{ item: 'focus', cost: '1,000 gp' }],
    'Secret Chest': [
      { item: 'chest', cost: '5,000 gp' },
      { item: 'replica', cost: '50 gp' },
    ],
    Sequester: [{ item: 'gem dust', cost: '5,000 gp', consumed: true }],
    Shapechange: [{ item: 'jade circlet', cost: '1,500 gp' }],
    Simulacrum: [{ item: 'powdered ruby', cost: '1,500 gp', consumed: true }],
    Stoneskin: [{ item: 'diamond dust', cost: '100 gp', consumed: true }],
    Symbol: [{ item: 'powdered diamond', cost: '1,000 gp', consumed: true }],
    'Teleportation Circle': [{ item: 'rare inks', cost: '50 gp', consumed: true }],
    'True Resurrection': [{ item: 'diamond', cost: '25,000 gp', consumed: true }],
    'True Seeing': [{ item: 'ointment', cost: '25 gp', consumed: true }],
    'Warding Bond': [{ item: 'platinum ring', cost: '50 gp' }],
  },
  2024: {
    'Arcane Lock': [{ item: 'gold dust', cost: '25 gp', consumed: true }],
    'Arcane Sword': [{ item: 'miniature sword', cost: '250 gp' }],
    'Astral Projection': [
      { item: 'jacinth', cost: '1,000 gp', consumed: true },
      { item: 'silver bar', cost: '100 gp', consumed: true },
    ],
    Augury: [{ item: 'divinatory tokens', cost: '25 gp' }],
    Awaken: [{ item: 'agate', cost: '1,000 gp', consumed: true }],
    Bless: [{ item: 'holy symbol', cost: '5 gp' }],
    'Chromatic Orb': [{ item: 'diamond', cost: '50 gp' }],
    'Circle of Death': [{ item: 'black pearl', cost: '500 gp' }],
    Clairvoyance: [{ item: 'focus', cost: '100 gp' }],
    Clone: [
      { item: 'diamond', cost: '1,000 gp', consumed: true },
      { item: 'vessel', cost: '2,000 gp' },
    ],
    Contingency: [{ item: 'statuette', cost: '1,500 gp' }],
    'Continual Flame': [{ item: 'ruby dust', cost: '50 gp', consumed: true }],
    'Create Undead': [{ item: 'black onyx', cost: '150 gp' }],
    'Detect Thoughts': [{ item: 'copper piece', cost: '1 cp' }],
    Divination: [{ item: 'incense', cost: '25 gp', consumed: true }],
    'Find Familiar': [{ item: 'incense', cost: '10 gp', consumed: true }],
    'Find the Path': [{ item: 'divination tools', cost: '100 gp' }],
    Forbiddance: [{ item: 'ruby dust', cost: '1,000 gp' }],
    Forcecage: [{ item: 'ruby dust', cost: '1,500 gp', consumed: true }],
    Gate: [{ item: 'diamond', cost: '5,000 gp' }],
    'Gentle Repose': [{ item: 'copper pieces', cost: '2 cp', consumed: true }],
    'Glyph of Warding': [{ item: 'powdered diamond', cost: '200 gp', consumed: true }],
    'Greater Restoration': [{ item: 'diamond dust', cost: '100 gp', consumed: true }],
    'Guards and Wards': [{ item: 'silver rod', cost: '10 gp' }],
    Hallow: [{ item: 'incense', cost: '1,000 gp', consumed: true }],
    "Heroes' Feast": [{ item: 'gem-encrusted bowl', cost: '1,000 gp', consumed: true }],
    'Holy Aura': [{ item: 'reliquary', cost: '1,000 gp' }],
    Identify: [{ item: 'pearl', cost: '100 gp' }],
    'Illusory Script': [{ item: 'ink', cost: '10 gp', consumed: true }],
    Imprisonment: [{ item: 'statuette', cost: '5,000 gp' }],
    'Instant Summons': [{ item: 'sapphire', cost: '1,000 gp' }],
    'Legend Lore': [
      { item: 'incense', cost: '250 gp', consumed: true },
      { item: 'ivory strips', cost: '50 gp' },
    ],
    'Magic Circle': [{ item: 'powdered silver', cost: '100 gp', consumed: true }],
    'Magic Jar': [{ item: 'gem', cost: '500 gp' }],
    'Magic Mouth': [{ item: 'jade dust', cost: '10 gp', consumed: true }],
    'Magnificent Mansion': [{ item: 'miniature door', cost: '15 gp' }],
    Nondetection: [{ item: 'diamond dust', cost: '25 gp', consumed: true }],
    'Planar Binding': [{ item: 'jewel', cost: '1,000 gp', consumed: true }],
    'Plane Shift': [{ item: 'metal rod', cost: '250 gp' }],
    'Programmed Illusion': [{ item: 'jade dust', cost: '25 gp' }],
    'Project Image': [{ item: 'statuette', cost: '5 gp' }],
    'Protection from Evil and Good': [{ item: 'holy water', cost: '25 gp', consumed: true }],
    'Raise Dead': [{ item: 'diamond', cost: '500 gp', consumed: true }],
    Reincarnate: [{ item: 'rare oils', cost: '1,000 gp', consumed: true }],
    Resurrection: [{ item: 'diamond', cost: '1,000 gp', consumed: true }],
    Revivify: [{ item: 'diamond', cost: '300 gp', consumed: true }],
    Scrying: [{ item: 'focus', cost: '1,000 gp' }],
    'Secret Chest': [
      { item: 'chest', cost: '5,000 gp' },
      { item: 'replica', cost: '50 gp' },
    ],
    Sequester: [{ item: 'gem dust', cost: '5,000 gp', consumed: true }],
    Shapechange: [{ item: 'jade circlet', cost: '1,500 gp' }],
    Simulacrum: [{ item: 'powdered ruby', cost: '1,500 gp', consumed: true }],
    Stoneskin: [{ item: 'diamond dust', cost: '100 gp', consumed: true }],
    'Summon Dragon': [{ item: 'dragon object', cost: '500 gp' }],
    Symbol: [{ item: 'powdered diamond', cost: '1,000 gp', consumed: true }],
    'Teleportation Circle': [{ item: 'rare inks', cost: '50 gp', consumed: true }],
    'True Resurrection': [{ item: 'diamond', cost: '25,000 gp', consumed: true }],
    'True Seeing': [{ item: 'mushroom powder', cost: '25 gp', consumed: true }],
    'True Strike': [{ item: 'weapon', cost: '1 cp' }],
    'Warding Bond': [{ item: 'platinum ring', cost: '50 gp' }],
  },
};

/** The priced components the printed line of this spell names, if any. */
function spellComponents(name, ruleset) {
  const table = VALUED_COMPONENTS[ruleset] || VALUED_COMPONENTS[2014];
  const wanted = String(name || '').trim().toLowerCase();
  if (!wanted) return [];
  const key = Object.keys(table).find((spell) => spell.toLowerCase() === wanted);
  return key ? table[key] : [];
}

/**
 * The inventory row that pays for a component. Every word of the component's
 * name must appear in the row's, so `Diamond (300 gp)` pays for a diamond and
 * `Ruby dust` for ruby dust. A row at zero is not stock: it stays on the sheet
 * to restock, never to be spent again.
 */
function componentRow(inventory, item) {
  const words = String(item || '').toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  return (Array.isArray(inventory) ? inventory : []).find((row) => {
    if (!isObject(row) || num(row.qty) <= 0) return false;
    const name = String(row.name || '').toLowerCase();
    return words.every((word) => name.includes(word));
  }) || null;
}

/** How a component is named in the cast toast and the journal. */
function componentText(component) {
  return `${component.item} worth ${component.cost}`;
}

/**
 * What a cast does to the pack, in the words the toast and journal show. A
 * consumed component is spent one at a time; a focus the spell only needs is
 * named as held; anything the pack does not hold is named as missing. The cast
 * itself is never refused for a component: the table already cast the spell,
 * and the sheet writes down what it cost.
 */
function spendComponents(sheet, name, ruleset) {
  const components = spellComponents(name, ruleset);
  const inventory = isObject(sheet) && Array.isArray(sheet.inventory) ? sheet.inventory : [];
  return components.map((component) => {
    const row = componentRow(inventory, component.item);
    const label = componentText(component);
    if (!row) return `missing ${label}`;
    if (!component.consumed) return `${label} in the pack`;
    row.qty = changeQty(row.qty, -1);
    return `${label} spent${num(row.qty) > 0 ? '' : ', none left'}`;
  });
}

/**
 * Casting a spell is the bookkeeping a table forgets: one slot spent, the
 * concentration line set, and its duration started on the round timer. The
 * prepared tick is a record, not a gate, so an unticked spell still casts.
 */
async function castSpell(id) {
  const entry = state.spellcasting.spells.find((spell) => spell.id === id);
  if (!entry) return;
  const level = clamp(Math.round(num(entry.level)), 0, 9);
  const name = String(entry.name || '').trim() || 'Spell';
  // Concentration and duration are printed in the bundled SRD data, which is
  // fetched on demand. Wait for it, so the first cast is not half-done.
  if (entry.srd && !spellForRow(entry)) {
    try {
      await loadSrdData(rulesetKey());
    } catch (error) {
      /* The slot is still spent; only the printed tags are missing. */
    }
    if (!state.spellcasting.spells.includes(entry)) return;
  }
  const meta = spellCastMeta(entry);
  // A ritual spends no slot, so it is never refused for want of one.
  const asRitual = castAsRitual(level, meta);
  const slot = level && !asRitual ? castSlotFor(state, level, pactSlotLevel(state.meta.level)) : null;
  if (level && !asRitual && !slot) {
    toast('No spell slot left', `${name} needs a level ${level} slot.`);
    return;
  }
  const notes = [];
  // A cast with no slot leaves nothing to upcast, so any earlier level goes.
  if (!slot) delete spellCastLevels[entry.id];
  if (asRitual) {
    notes.push('cast as a ritual — no slot spent');
  } else if (!slot) {
    notes.push('cantrip — no slot spent');
  } else {
    spellCastLevels[entry.id] = slot.level;
    if (slot.kind === 'pact') state.spellcasting.pact.used = num(state.spellcasting.pact.used) + 1;
    else state.spellcasting.slots[slot.index].used = num(state.spellcasting.slots[slot.index].used) + 1;
    notes.push(slot.kind === 'pact' ? `Pact slot spent (level ${slot.level})` : `Level ${slot.level} slot spent`);
    if (slot.level > level) {
      notes.push(`upcast from level ${level}`);
      // A step the sheet cannot roll is the table's to apply, so the cast says
      // where it is instead of pretending the slot changed nothing.
      if (upcastIsTextOnly(spellForRow(entry))) notes.push('higher-level step is text only — read it in the spell text');
    }
  }
  state.effects = Array.isArray(state.effects) ? state.effects : [];
  if (meta.concentration) {
    const held = concentrationSpell(state.combat);
    // A second concentration spell ends the first, so its timer ends with it.
    if (held && held !== name) {
      state.effects = state.effects
        .filter((effect) => String(effect.name || '').toLowerCase() !== held.toLowerCase());
    }
    state.combat.concentration = { spell: name };
    concentrationDamage = '';
    notes.push(held && held !== name ? `concentration, replacing ${held}` : 'concentration');
  }
  const rounds = durationRounds(meta.duration);
  if (rounds > 0 && rounds <= EFFECT_ROUNDS_MAX) {
    // Casting the same spell again resets its timer instead of stacking one.
    const same = state.effects.find((effect) => String(effect.name || '').toLowerCase() === name.toLowerCase());
    if (same) same.rounds = rounds;
    else state.effects.push({ id: uid(), name, rounds });
    notes.push(`${rounds} round${rounds === 1 ? '' : 's'} on the timer${same ? ', reset' : ''}`);
  } else if (meta.duration) {
    notes.push(meta.duration);
  }
  // A priced component is stock the pack can count, so a cast spends what the
  // printed line says it uses up and names a focus it only needs to hold.
  notes.push(...spendComponents(state, name, rulesetKey()));
  journalAdd(state, 'cast', `${name}${level ? ` (level ${level})` : ''}: ${notes.filter(Boolean).join(' · ')}`);
  commit();
  toast(`${name} cast`, notes.filter(Boolean).join(' · '));
}

/**
 * A quantity step for spending one of something: an arrow, a potion, a charge.
 * It stops at zero and keeps any fraction the row already had.
 */
function changeQty(qty, delta) {
  const next = num(qty) + num(delta);
  return Math.max(0, Number(next.toFixed(2)));
}

/* ------------------------------------------------------------------ */
/* Rolls                                                              */
/* ------------------------------------------------------------------ */

function addRoll(label, expression, detailPrefix = '') {
  const result = parseDice(expression);
  if (!result) {
    toast('Could not read that formula', expression);
    return;
  }
  const detail = `${detailPrefix ? `${detailPrefix} · ` : ''}${result.parts.join(' ')} = ${result.total}`;
  rolls.unshift({
    id: uid(),
    label,
    expr: expression,
    total: result.total,
    // A damage or dice roll is a number to take off or give back, so the log
    // offers to apply it to hit points. A d20 test never does.
    apply: true,
    detail,
  });
  rolls = rolls.slice(0, 8);
  journalAdd(state, 'roll', `${label}: ${detail}`);
  // The log itself is a scratch pad, but the journal is part of the sheet, so
  // a roll there has to be saved like any other change.
  scheduleSave();
  render();
  toast(`${label}: ${result.total}`, result.parts.join(' · '));
}

/* ------------------------------------------------------------------ */
/* Session journal                                                    */
/* ------------------------------------------------------------------ */

/**
 * Write one line into the session journal. The newest entry is last, and the
 * oldest are dropped past the cap rather than the write being refused: a
 * campaign that runs long loses its first hours, never its latest ones.
 */
function journalAdd(sheet, kind, text, at = Date.now()) {
  const line = String(text || '').trim().slice(0, 240);
  if (!line) return Array.isArray(sheet.journal) ? sheet.journal : [];
  const journal = Array.isArray(sheet.journal) ? sheet.journal.slice() : [];
  journal.push({ id: uid(), at: num(at, Date.now()), kind: kind || 'note', text: line });
  sheet.journal = journal.slice(-JOURNAL_LIMIT);
  return sheet.journal;
}

/**
 * The entries of the current session: everything after the last **Start
 * session** marker, or the whole journal when no session has been started.
 */
function journalSession(entries) {
  const list = Array.isArray(entries) ? entries : [];
  let start = 0;
  list.forEach((entry, index) => {
    if (entry && entry.kind === 'session') start = index + 1;
  });
  return list.slice(start);
}

/** Counts for the recap line: what happened since the session began. */
function journalRecap(entries) {
  const list = Array.isArray(entries) ? entries : [];
  if (!list.length) return null;
  const count = (kind, keep = () => true) => list.filter((entry) => entry.kind === kind && keep(entry)).length;
  // A slot handed back, or an item put away, is not a spend; concentration
  // ending is logged as a cast and counted there.
  const spent = (entry) => /\bspent$/i.test(String(entry.text || ''));
  const used = (entry) => /^Used one\b/i.test(String(entry.text || ''));
  // Inspiration is a boon, not a condition, so it is not counted with them.
  const condition = (entry) => !/^(Heroic )?Inspiration (gained|spent)$/i.test(String(entry.text || ''));
  return {
    since: num(list[0].at),
    rolls: count('roll'),
    rests: count('rest'),
    levels: count('level'),
    casts: count('cast'),
    hp: count('hp'),
    slots: count('slot', spent),
    conditions: count('condition', condition),
    items: count('item', used),
  };
}

/** The recap as one line, with the empty counts left out. */
function journalRecapText(recap) {
  if (!recap) return '';
  const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
  const parts = [];
  if (recap.rolls) parts.push(plural(recap.rolls, 'roll'));
  if (recap.rests) parts.push(plural(recap.rests, 'rest'));
  if (recap.casts) parts.push(plural(recap.casts, 'cast'));
  if (recap.slots) parts.push(`${recap.slots} slot${recap.slots === 1 ? '' : 's'} spent`);
  if (recap.conditions) parts.push(plural(recap.conditions, 'condition change'));
  if (recap.items) parts.push(`${recap.items} item${recap.items === 1 ? '' : 's'} used`);
  if (recap.levels) parts.push(plural(recap.levels, 'level'));
  if (recap.hp) parts.push(plural(recap.hp, 'HP change'));
  return parts.join(' · ');
}

/** A full stamp for an exported or printed line, where the day must travel. */
function journalDate(at) {
  const when = new Date(num(at));
  const pad = (value) => String(value).padStart(2, '0');
  return `${when.getFullYear()}-${pad(when.getMonth() + 1)}-${pad(when.getDate())} ${pad(when.getHours())}:${pad(when.getMinutes())}`;
}

/** The journal as Markdown, oldest first, for a campaign log or a group chat. */
function journalMarkdown(entries, name) {
  const list = Array.isArray(entries) ? entries : [];
  const who = String(name || '').trim() || 'Character';
  const lines = [`# ${who} — session journal`, ''];
  if (!list.length) lines.push('_Nothing journaled yet._');
  list.forEach((entry) => lines.push(`- ${journalDate(entry.at)} — ${entry.text}`));
  return `${lines.join('\n')}\n`;
}

/**
 * When a journal entry happened, short: the time alone on the same day, and
 * the day beside it for anything older, because a recap usually spans a few.
 */
function journalWhen(at, now = Date.now()) {
  const when = new Date(num(at));
  const today = new Date(num(now));
  const time = `${String(when.getHours()).padStart(2, '0')}:${String(when.getMinutes()).padStart(2, '0')}`;
  if (when.getFullYear() === today.getFullYear()
    && when.getMonth() === today.getMonth() && when.getDate() === today.getDate()) return time;
  const day = when.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(when.getFullYear() === today.getFullYear() ? {} : { year: 'numeric' }),
  });
  return `${day}, ${time}`;
}

/** Whether the journal is narrowed at all, so the card can offer Clear. */
function journalFilterActive(filter) {
  const source = isObject(filter) ? filter : {};
  return Boolean(String(source.query || '').trim() || (source.kind && source.kind !== 'all'));
}

/** A kind's name as the picker writes it. */
function journalFilterLabel(kind) {
  const found = JOURNAL_FILTER_KINDS.find(([value]) => value === kind);
  return found ? found[1] : 'All entries';
}

/**
 * The entries that match: newest first, narrowed by the query (every word must
 * appear in the line) and by the kind. An empty filter matches everything, so
 * clearing it puts the card back to its plain newest-first view.
 */
function journalVisibleEntries(entries, filter) {
  const list = Array.isArray(entries) ? entries : [];
  const source = isObject(filter) ? filter : {};
  const kind = source.kind || 'all';
  const terms = String(source.query || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  return list
    .filter((entry) => entry && (kind === 'all' || entry.kind === kind))
    .filter((entry) => terms.every((term) => String(entry.text || '').toLowerCase().includes(term)))
    .slice()
    .reverse();
}

/** The filter in words, for the card's hint and a filtered sheet of paper. */
function journalFilterSummary(filter) {
  if (!journalFilterActive(filter)) return '';
  const source = isObject(filter) ? filter : {};
  const parts = [];
  if (source.kind && source.kind !== 'all') parts.push(journalFilterLabel(source.kind).toLowerCase());
  const query = String(source.query || '').trim();
  if (query) parts.push(`matching “${query}”`);
  return parts.join(' ');
}

/* 2024 charges −2 per exhaustion level on every d20 test; 2014 uses disadvantage. */
function exhaustionPenalty(level, ruleset) {
  if (ruleset !== '2024') return 0;
  const levels = clamp(num(level), 0, 6);
  // `|| 0` turns the negative zero at level 0 back into a plain zero.
  return -2 * levels || 0;
}

/* 2014: disadvantage on ability checks from level 1, on attacks and saves from level 3. */
function exhaustionDisadvantage(level, ruleset, kind) {
  const levels = clamp(num(level), 0, 6);
  if (ruleset === '2024') return false;
  if (kind === 'attack') return levels >= 3;
  return kind === 'save' ? levels >= 3 : levels >= 1;
}

/**
 * The rule a condition carries in the chosen printing. The two SRDs word
 * several of them differently and a few actually differ, so the text follows
 * the sheet ruleset rather than showing one description for both.
 */
function conditionEffect(condition, ruleset) {
  if (!isObject(condition) || !isObject(condition.effect)) return '';
  return String(condition.effect[ruleset] || condition.effect['2014'] || '');
}

/**
 * Rules that change a roll only for a target the sheet cannot see, such as a
 * grappled character attacking someone other than the grappler. They are shown
 * beside the roll and left out of the die, because guessing the target would be
 * worse than saying what the rule is.
 */
function conditionCaveats(keys, kind, ruleset) {
  return conditionKeys(keys)
    .map((key) => CONDITIONS.find((entry) => entry.key === key))
    .map((condition) => {
      if (!isObject(condition) || !isObject(condition.caveats)) return '';
      const set = condition.caveats[ruleset] || condition.caveats['2014'] || {};
      // Caveats are grouped like the roll hooks: `attacks`, `checks`, `saves`.
      const field = kind === 'attack' ? 'attacks' : kind;
      return isObject(set) ? String(set[field] || '') : '';
    })
    .filter(Boolean);
}

/**
 * The ticked conditions that put this d20 test at disadvantage, by label.
 * `kind` is 'check', 'save' or 'attack', and `ability` names a save's ability.
 * Poisoned and Frightened cost attack rolls and ability checks, Blinded and
 * Restrained and Prone only attacks, and Restrained also costs Dexterity saves.
 * Attacks made against the character are the DM's roll, so they are not
 * reflected here. Initiative is its own case: under 2024 any incapacitated
 * creature has disadvantage on it, which `ruleset` gates.
 */
function conditionDisadvantage(keys, kind, ability, ruleset) {
  return conditionKeys(keys)
    .map((key) => CONDITIONS.find((entry) => entry.key === key))
    .filter((condition) => {
      const rolls = condition && condition.rolls;
      if (kind === 'initiative') {
        if (ruleset === '2024' && condition && condition.incapacitating) return true;
        return Boolean(rolls && rolls.checks);
      }
      if (!rolls) return false;
      if (kind === 'attack') return Boolean(rolls.attacks);
      if (kind === 'save') return Boolean(ability) && (rolls.saves || []).includes(ability);
      return Boolean(rolls.checks);
    })
    .map((condition) => condition.label);
}

/**
 * The ticked conditions that grant this d20 test advantage, by label.
 * Invisible gives the character's own attack rolls advantage; attacks made
 * against it are the DM's roll, so they are not reflected here. Under 2024 it
 * also gives advantage on the Initiative roll, which `ruleset` gates.
 */
function conditionAdvantage(keys, kind, ruleset) {
  if (kind !== 'attack' && kind !== 'initiative') return [];
  return conditionKeys(keys)
    .map((key) => CONDITIONS.find((entry) => entry.key === key))
    .filter((condition) => {
      const rolls = condition && condition.rolls;
      if (!rolls) return false;
      return kind === 'attack'
        ? Boolean(rolls.attacksAdvantage)
        : ruleset === '2024' && Boolean(rolls.initiativeAdvantage);
    })
    .map((condition) => condition.label);
}

/**
 * The ticked conditions that make a saving throw fail outright, by label.
 * Paralyzed, Petrified, Stunned and Unconscious fail Strength and Dexterity
 * saves without a roll, so `ability` has to name the save's ability to match.
 */
function conditionAutoFail(keys, ability) {
  if (!ability) return [];
  return conditionKeys(keys)
    .map((key) => CONDITIONS.find((entry) => entry.key === key))
    .filter((condition) => Boolean(condition && condition.rolls
      && (condition.rolls.autoFailSaves || []).includes(ability)))
    .map((condition) => condition.label);
}

/** A d20 modifier as it would be rolled: 2024 exhaustion is −2 per level on every test. */
function d20Modifier(base) {
  return Math.round(num(base)) + exhaustionPenalty(state.combat.exhaustion, rulesetKey());
}

/* Advantage and disadvantage cancel out; either one alone stands. */
function resolveRollMode(advantage, disadvantage) {
  if (advantage && !disadvantage) return 'advantage';
  if (disadvantage && !advantage) return 'disadvantage';
  return 'normal';
}

/* Which of two dice is kept: the higher for advantage, the lower for disadvantage. */
function pickKept(dice, mode) {
  if (dice.length < 2 || mode === 'normal') return 0;
  const [first, second] = dice;
  if (mode === 'advantage') return second > first ? 1 : 0;
  return second < first ? 1 : 0;
}

/**
 * One d20 test: the die or dice this mode rolls, the one kept, and the total
 * after the modifier, exhaustion and the other penalties are added. `roll`
 * supplies a 1-20, so the helper is pure and a test can hand it a fixed
 * sequence instead of chance.
 */
function d20Test(base, penalty, mode, roll, kind) {
  const dice = mode === 'normal' ? [roll()] : [roll(), roll()];
  const kept = pickKept(dice, mode);
  const die = dice[kept];
  return {
    dice,
    kept,
    total: die + base + penalty,
    // A natural 20 on an attack is a critical hit, so the card says so and the
    // damage button for that row knows to double its dice.
    note: die === 20
      ? (kind === 'attack' ? 'natural 20 — critical hit' : 'natural 20')
      : die === 1 ? 'natural 1' : '',
  };
}

/**
 * One result per attack the row makes with its action. Extra Attack and a light
 * weapon's second swing are separate d20 tests — each can crit on its own —
 * rather than one roll with a bigger total.
 */
function attackRolls(count, base, penalty, mode, roll) {
  const attacks = clamp(Math.round(num(count, 1)), 1, ATTACKS_PER_ACTION_MAX);
  return Array.from({ length: attacks }, () => d20Test(base, penalty, mode, roll, 'attack'));
}

/**
 * Roll one d20 against a modifier and pin the result on screen.
 * The card stays until dismissed, so it can be read out at the table.
 * `kind` is 'check', 'save', 'attack' or 'initiative', which 2014 exhaustion
 * treats differently and which the conditions weigh against.
 */
function rollCheck(label, modifier, focusKey, opts = {}) {
  const kind = ['save', 'attack', 'initiative'].includes(opts.kind) ? opts.kind : 'check';
  const ruleset = rulesetKey();
  const level = state.combat.exhaustion;
  const base = Math.round(num(modifier));
  const penalty = exhaustionPenalty(level, ruleset);
  const conditions = conditionDisadvantage(state.combat.conditionList, kind, opts.ability, ruleset);
  const boosts = conditionAdvantage(state.combat.conditionList, kind, ruleset);
  const advantage = (opts.mode || rollMode) === 'advantage' || Boolean(opts.advantage) || boosts.length > 0;
  const disadvantage = (opts.mode || rollMode) === 'disadvantage' || Boolean(opts.disadvantage)
    || exhaustionDisadvantage(level, ruleset, kind) || conditions.length > 0;
  const mode = resolveRollMode(advantage, disadvantage);
  const rollDie = () => 1 + Math.floor(Math.random() * 20);
  // Only an attack row carries a count: every other d20 test is a single roll.
  const results = kind === 'attack'
    ? attackRolls(opts.count, base, penalty, mode, rollDie)
    : [d20Test(base, penalty, mode, rollDie, kind)];
  const count = results.length;
  const first = results[0];
  // A DC reads a single skill or save against a target. Attacks are against an
  // AC the sheet does not hold and initiative has no target, so neither takes one.
  const dc = (kind === 'check' || kind === 'save') && count === 1
    ? clamp(Math.round(num(rollDC)), 0, 99) : 0;

  lastRoll = {
    label: count > 1 ? `${label} ×${count}` : label,
    dice: first.dice,
    kept: first.kept,
    base,
    penalty,
    total: first.total,
    dc,
    mode,
    kind,
    attackId: opts.attackId || '',
    count,
    results,
    // Only name the condition that actually moved the roll: one whose effect
    // was cancelled out by the other side is not a penalty or a bonus.
    conditions: mode === 'disadvantage' ? conditions : [],
    advantages: mode === 'advantage' ? boosts : [],
    caveats: conditionCaveats(state.combat.conditionList, kind, ruleset),
    note: first.note,
  };

  const prefix = mode === 'advantage' ? 'adv ' : mode === 'disadvantage' ? 'dis ' : '';
  const entries = results.map((result, index) => {
    return {
      id: uid(),
      label: count > 1 ? `${label} ${index + 1}` : label,
      expr: `${prefix}1d20${fmt(base)}`,
      total: result.total,
      detail: rollLogText(result, base, penalty),
      dc,
      verdict: dcVerdict(result.total, dc),
    };
  });
  rolls = [...entries, ...rolls].slice(0, 8);
  if (focusKey) pendingFocus = focusKey;
  rollAnimates = true;
  render();
}

function rollSkill(key, opts) {
  const skill = SKILLS.find((entry) => entry.key === key);
  if (!skill) return;
  rollCheck(skill.label, skillBonus(skill), `roll-skill-${skill.key}`, opts);
}

function rollSave(key, opts) {
  const ability = ABILITIES.find((entry) => entry.key === key);
  if (!ability) return;
  // Paralyzed, Stunned and Unconscious fail STR and DEX saves outright, so
  // there is no die to roll: the card says so and names the condition.
  const failed = conditionAutoFail(state.combat.conditionList, ability.key);
  if (failed.length) {
    lastRoll = {
      label: `${ability.short} save`,
      dice: [],
      kept: 0,
      base: 0,
      penalty: 0,
      total: 0,
      mode: 'normal',
      conditions: failed,
      autoFail: true,
      note: '',
    };
    pendingFocus = `roll-save-${ability.key}`;
    rollAnimates = true;
    render();
    return;
  }
  const modifier = abilityMod(state.abilities[key]) + (state.saveProfs[key] ? profBonus(state.meta.level) : 0);
  rollCheck(`${ability.short} save`, modifier, `roll-save-${ability.key}`, { ...opts, kind: 'save', ability: ability.key });
}

/* Initiative is a Dexterity check, so it takes exhaustion like any other; 2024
   also gives it its own condition modifiers (Invisible helps, Incapacitated hurts). */
function rollInitiative() {
  rollCheck('Initiative', abilityMod(state.abilities.dex), null, { kind: 'initiative' });
}

/* Attacks keep their own modifier rather than the Checks toggle, but exhaustion
   still applies: 2024 takes −2 per level, 2014 adds disadvantage at level 3. */
function rollAttack(id) {
  const attack = state.attacks.find((item) => item.id === id);
  if (!attack) return;
  rollCheck(`${attack.name || 'Attack'} attack`, attackTotal(attack), null,
    { kind: 'attack', mode: 'normal', attackId: id, count: attackCount(attack) });
}

/**
 * True when the pinned card is a natural 20 on this row's own attack roll, so
 * the damage button can double its dice without a second click on crit. A card
 * holding several attacks cannot say which blow a damage roll is for, so it
 * marks its own crits and leaves the doubling to the crit button.
 */
function attackCardIsCritical(id) {
  if (!lastRoll || lastRoll.kind !== 'attack' || lastRoll.attackId !== id) return false;
  const results = Array.isArray(lastRoll.results) && lastRoll.results.length
    ? lastRoll.results : [lastRoll];
  return results.length === 1 && results[0].dice[results[0].kept] === 20;
}

function rollDamage(id, opts = {}) {
  const attack = state.attacks.find((item) => item.id === id);
  if (!attack) return;
  const base = extractDamageFormula(attack.damage);
  if (!base) {
    toast('No dice formula in damage', attack.damage);
    return;
  }
  // A critical doubles the weapon's dice only; the magic bonus below is added
  // once, to the same modifier it always was.
  const critical = Boolean(opts.critical) || attackCardIsCritical(id);
  const formula = critical ? critFormula(base) : base;
  const flavour = String(attack.damage).replace(base, '').replace(/[,\s]+/g, ' ').trim();
  const magic = num(attack.magic);
  const detail = [critical ? 'critical: dice doubled' : '', flavour,
    magic ? `includes ${fmt(magic)} magic` : ''].filter(Boolean).join(' · ');
  addRoll(`${attack.name || 'Attack'} damage${critical ? ' (critical)' : ''}`,
    withFlatBonus(formula, magic), detail);
}

/** The spell row a button belongs to. */
function spellRow(id) {
  return state.spellcasting.spells.find((entry) => entry.id === id) || null;
}

/*
 * A spell attack is a d20 test with the sheet's own spell attack bonus. Its id
 * is prefixed so the pinned card can tell it apart from a weapon row.
 */
function rollSpellAttack(id) {
  const entry = spellRow(id);
  if (!entry) return;
  rollCheck(`${entry.name || 'Spell'} attack`, spellStats().attack, null,
    { kind: 'attack', mode: 'normal', attackId: `spell-${id}` });
}

/*
 * The printed formula, doubled when this spell's own attack just rolled a
 * natural 20 — the rule a weapon row's damage already follows. A spell with no
 * formula says so instead of rolling nothing.
 */
function rollSpellDamage(id, opts = {}) {
  const entry = spellRow(id);
  if (!entry) return;
  const known = spellForRow(entry);
  const formula = spellRowFormula(entry, known);
  if (!formula) {
    toast('No dice formula for this spell', entry.name);
    return;
  }
  const critical = Boolean(opts.critical) || attackCardIsCritical(`spell-${id}`);
  // Say when the number is not the printed base one: a cantrip scaled by the
  // character's level, or a spell upcast by the slot its cast spent.
  const base = spellDamageFormula(known);
  const scaled = num(entry.level) === 0 && formula !== base;
  const slotLevel = num(spellCastLevels[id], num(entry.level));
  const upcast = num(entry.level) !== 0 && formula !== base;
  const detail = [critical ? 'critical: dice doubled' : '',
    scaled ? `cantrip at level ${clamp(Math.round(num(state.meta.level, 1)), 1, 20)}` : '',
    upcast ? `from a level ${slotLevel} slot` : '']
    .filter(Boolean).join(' · ');
  addRoll(`${entry.name || 'Spell'} damage${critical ? ' (critical)' : ''}`,
    critical ? critFormula(formula) : formula, detail);
}

/* ------------------------------------------------------------------ */
/* Actions                                                            */
/* ------------------------------------------------------------------ */

const ADD_ROW_FACTORIES = {
  attacks: () => ({ id: uid(), name: 'New attack', bonus: '+0', magic: 0, damage: '1d6' }),
  spells: () => ({ id: uid(), name: 'New spell', level: 1, prepared: true }),
  inventory: () => ({ id: uid(), name: 'New item', qty: 1, weight: 0 }),
  features: () => ({ id: uid(), name: 'New feature', notes: '' }),
  tools: () => ({ id: uid(), name: '' }),
  languages: () => ({ id: uid(), name: '' }),
  effects: () => ({ id: uid(), name: 'New effect', rounds: EFFECT_ROUNDS_DEFAULT }),
  companions: () => ({ id: uid(), name: 'New companion', ac: 10, hpMax: 4, hpCur: 4, attack: '', notes: '' }),
};

const FOCUS_PREFIX = {
  attacks: 'attack', spells: 'spell', inventory: 'item', features: 'feature', tools: 'tool', languages: 'lang',
  effects: 'effect',
  companions: 'companion',
};

function addRow(list) {
  const factory = ADD_ROW_FACTORIES[list];
  if (!factory) return;
  const item = factory();
  if (list === 'spells') state.spellcasting.spells.push(item);
  else if (state[list]) state[list].push(item);
  else return;
  pendingFocus = `${FOCUS_PREFIX[list]}-${item.id}-name`;
  commit();
}

function removeRow(list, id) {
  if (list === 'spells') {
    state.spellcasting.spells = state.spellcasting.spells.filter((item) => item.id !== id);
  } else if (state[list]) {
    const item = state[list].find((row) => row.id === id);
    // A hand removal takes the proficiency back from whichever identity
    // granted it, so switching later cannot silently put it back.
    if (item && list === 'tools') clearNameGrant('toolGrants', item.name);
    if (item && list === 'languages') clearNameGrant('languageGrants', item.name);
    state[list] = state[list].filter((item) => item.id !== id);
  }
  commit();
}

function cycleSkill(key) {
  // A manual change takes the skill back from whichever identity granted it.
  clearSkillGrant(key);
  state.skillProfs[key] = (num(state.skillProfs[key]) + 1) % 3;
  commit();
}

function toggleSave(ability) {
  state.saveProfs[ability] = !state.saveProfs[ability];
  commit();
}

function clickSlotPip(level, index) {
  const slot = state.spellcasting.slots[level - 1];
  if (!slot) return;
  const used = num(slot.used);
  slot.used = index < used ? index : index + 1;
  slot.used = clamp(slot.used, 0, num(slot.total));
  const spent = num(slot.used) > used;
  journalAdd(state, 'slot', spent ? `Level ${level} slot spent` : `Level ${level} slot handed back`);
  commit();
}

function clickPactPip(index) {
  const pact = state.spellcasting.pact;
  if (!isObject(pact)) return;
  const used = num(pact.used);
  pact.used = index < used ? index : index + 1;
  pact.used = clamp(pact.used, 0, num(pact.total));
  journalAdd(state, 'slot', num(pact.used) > used ? 'Pact slot spent' : 'Pact slot handed back');
  commit();
}

function addFeatureUses(id) {
  const feature = state.features.find((item) => item.id === id);
  if (!feature) return;
  feature.uses = { max: 1, used: 0, recharge: 'short' };
  commit();
}

function removeFeatureUses(id) {
  const feature = state.features.find((item) => item.id === id);
  if (!feature || !isObject(feature.uses)) return;
  delete feature.uses;
  commit();
}

/**
 * End of round: one round off every timed effect. An effect that runs out stays
 * on the sheet as expired, so what just ended can be read and then cleared.
 */
function spendRound() {
  if (!state.effects.length) {
    toast('No timed effects', 'Add an effect to count its rounds down.');
    return;
  }
  const before = state.effects.map((effect) => effectExpired(effect));
  state.effects = tickEffects(state.effects);
  const justExpired = state.effects.filter((effect, index) => !before[index] && effectExpired(effect));
  const left = state.effects.filter((effect) => !effectExpired(effect)).length;
  commit();
  toast('Round spent', [
    left ? `${left} effect${left === 1 ? '' : 's'} still running` : 'nothing still running',
    justExpired.length ? `${justExpired.map((effect) => effect.name).join(', ')} expired` : '',
  ].filter(Boolean).join(' · '));
}

/** The −1 beside a single effect spends a round on that effect alone. */
/** The −1 on an inventory row spends one of it and leaves the row in place. */
function stepItemQty(id, delta) {
  const item = state.inventory.find((entry) => entry.id === id);
  if (!item) return;
  const before = num(item.qty);
  item.qty = changeQty(item.qty, delta);
  if (item.qty === before) return;
  journalAdd(state, 'item', `${delta > 0 ? 'Handed back one' : 'Used one'} ${item.name || 'item'}`);
  commit();
  const left = item.qty === 1 ? '1 left' : `${item.qty} left`;
  toast(`${item.name || 'Item'}: ${item.qty === 0 ? 'none left' : left}`,
    delta > 0 ? 'One handed back.' : 'One used.');
}

function stepEffectRound(id) {
  const effect = state.effects.find((item) => item.id === id);
  if (!effect || effectExpired(effect)) return;
  effect.rounds = effectRounds(effect.rounds) - 1;
  commit();
}

/** Clears everything that has run out, leaving the effects still going. */
function clearExpiredEffects() {
  const before = state.effects.length;
  state.effects = state.effects.filter((effect) => !effectExpired(effect));
  const removed = before - state.effects.length;
  if (!removed) return;
  commit();
  toast('Expired effects cleared', `${removed} removed`);
}

/**
 * A class-resource pip spends down to itself, or hands uses back up to itself,
 * the way a spell-slot pip does. The maximum comes from the class, never typed.
 */
function clickResourcePip(key, index) {
  const resource = classResourceList(state.meta.className, state.meta.level, state.abilities, rulesetKey())
    .find((item) => item.key === key);
  if (!resource || resource.max === null) return;
  const used = resourceUsed(state, resource);
  const next = index < used ? index : clamp(index + 1, 0, Math.max(0, Math.round(resource.max)));
  if (next === used) return;
  setResourceUsed(state, key, next);
  journalAdd(state, 'resource', `${resource.name}: ${next} / ${Math.round(resource.max)} used`);
  commit();
}

/** The ± beside a counter marks a use spent or handed back. */
function stepFeatureUse(id, delta) {
  const feature = state.features.find((item) => item.id === id);
  if (!feature || !isObject(feature.uses)) return;
  feature.uses.used = clamp(num(feature.uses.used) + delta, 0, num(feature.uses.max));
  journalAdd(state, 'resource', `${feature.name || 'Feature'}: ${feature.uses.used} / ${feature.uses.max} used`);
  commit();
}

/** A feature whose counter a short rest fills back up. */
function featureUsesShort(feature) {
  return isObject(feature.uses)
    && num(feature.uses.max) > 0
    && feature.uses.recharge === 'short';
}

/* ------------------------------------------------------------------ */
/* Death saves and 0 HP                                               */
/* ------------------------------------------------------------------ */

/* A death save succeeds on 10 or better; three of either result ends the count. */
const DEATH_SAVE_TARGET = 10;

/** `steady` above 0 HP, otherwise `dying`, `stable` or `dead` from the pips. */
function lifeState(combat) {
  const hp = isObject(combat) ? num(combat.curHp) : 0;
  if (hp > 0) return 'steady';
  const saves = isObject(combat) && isObject(combat.deathSaves) ? combat.deathSaves : {};
  if (num(saves.failures) >= 3) return 'dead';
  if (num(saves.successes) >= 3) return 'stable';
  return 'dying';
}

/** Drop the pips: they only mean anything while the character is at 0 HP. */
function clearDeathSaves(sheet) {
  if (!isObject(sheet) || !isObject(sheet.combat)) return;
  sheet.combat.deathSaves = { successes: 0, failures: 0 };
}

/* ------------------------------------------------------------------ */
/* Sheet audit                                                        */
/* ------------------------------------------------------------------ */

/**
 * Everything the sheet can tell is wrong with it, gathered in one list so it
 * can be read before a session instead of found mid-fight. Read-only: each
 * finding names the card it came from, and nothing here writes to the sheet.
 *
 * `weapons` is the SRD weapon list (homebrew included) for attack drift, and
 * `missingFeatures` comes from the caller because the class data is loaded on
 * demand. A finding is `critical` when the character is out of the fight,
 * `warning` when a rule or a table disagrees, and `note` when it is worth
 * knowing but not wrong.
 */
function sheetAudit(sheet, options) {
  const findings = [];
  if (!isObject(sheet)) return findings;
  const settings = isObject(options) ? options : {};
  const add = (key, severity, card, label, detail) => {
    findings.push({ key, severity, card, label, detail });
  };
  const meta = isObject(sheet.meta) ? sheet.meta : {};
  const combat = isObject(sheet.combat) ? sheet.combat : {};
  const abilities = isObject(sheet.abilities) ? sheet.abilities : {};
  const casting = isObject(sheet.spellcasting) ? sheet.spellcasting : {};
  const inventory = Array.isArray(sheet.inventory) ? sheet.inventory : [];
  const attacks = Array.isArray(sheet.attacks) ? sheet.attacks : [];
  const spells = Array.isArray(casting.spells) ? casting.spells : [];
  const level = clamp(Math.round(num(meta.level, 1)), 1, 20);
  const className = String(meta.className || '').trim();
  const ruleset = settings.ruleset === '2024' ? '2024' : '2014';
  const weapons = Array.isArray(settings.weapons) ? settings.weapons : [];
  const curHp = Math.round(num(combat.curHp));
  const maxHp = Math.round(num(combat.maxHp));
  const savePips = isObject(combat.deathSaves) ? combat.deathSaves : {};

  // Hit points first: a character at 0 is the thing to see before the rest.
  const condition = lifeState(combat);
  if (condition === 'dead') {
    add('hp-dead', 'critical', 'Combat', 'Dead at 0 HP', 'Three death-save failures are recorded.');
  } else if (condition === 'dying') {
    const failures = num(savePips.failures);
    add('hp-dying', 'critical', 'Combat', 'Dying at 0 HP',
      failures ? `${failures} death save failure${failures === 1 ? '' : 's'} recorded.` : 'No death saves rolled yet.');
  } else if (condition === 'stable') {
    add('hp-stable', 'note', 'Combat', 'Stable at 0 HP', 'Three successes recorded; any healing ends it.');
  }
  if (maxHp > 0 && curHp > maxHp) {
    add('hp-over-max', 'warning', 'Combat', 'HP above the maximum', `${curHp} / ${maxHp} hit points.`);
  }
  const successes = num(savePips.successes);
  const failures = num(savePips.failures);
  if (curHp > 0 && (successes > 0 || failures > 0)) {
    add('hp-stale-death-saves', 'warning', 'Combat', 'Death saves left on a conscious character',
      `${curHp} HP with ${successes} successes and ${failures} failures recorded.`);
  }
  const hitDice = Math.round(num(combat.hitDiceTotal));
  if (hitDice !== level) {
    add('hit-dice', 'warning', 'Combat', 'Hit Dice do not match the level',
      `${hitDice} Hit Dice for a level ${level} character.`);
  }
  const parts = acPartsOf(combat);
  if (AC_PARTS.some((part) => parts[part.key] !== '')) {
    const sum = acPartsTotal(parts);
    const ac = Math.round(num(combat.ac));
    if (sum !== ac) {
      add('ac-parts', 'warning', 'Combat', 'AC and its breakdown disagree',
        `The parts add to ${sum}; the AC box says ${ac}.`);
    }
  }

  // Inventory: weight and attunement are the two caps the sheet counts.
  const weight = inventory.reduce((sum, item) => sum + num(item && item.qty) * num(item && item.weight), 0);
  const capacity = Math.max(0, num(abilities.str) * 15);
  if (capacity > 0 && weight > capacity) {
    add('carry', 'warning', 'Inventory', 'Over carrying capacity',
      `${Number(weight.toFixed(1))} lb carried, capacity ${capacity} lb.`);
  }
  const attuned = attunedCount(inventory);
  if (attuned > ATTUNEMENT_LIMIT) {
    add('attunement', 'warning', 'Inventory', 'Too many attuned items',
      `${attuned} attuned; ${ATTUNEMENT_LIMIT} is the limit.`);
  }

  // Weapon rows that no longer match the scores and level they were built from.
  attacks.forEach((attack) => {
    if (!isObject(attack)) return;
    const drift = attackDrift(attack, abilities, level, weapons);
    if (!drift) return;
    add(`attack-${attack.id || attack.name}`, 'note', 'Combat',
      `${attack.name || 'Attack'} has drifted from your scores`,
      `${attack.bonus || '—'} / ${attack.damage || '—'} → ${drift.bonus} / ${drift.damage}.`);
  });

  // Spellcasting: the allowance, a spell above the slots, and slot totals above
  // the class table. A class with no allowance yet shows nothing, like the card.
  const limit = className ? spellLimit(className, level, ruleset, abilityMod(abilities[casting.ability || 'int'])) : null;
  const counted = limit ? spellCount(spells, limit.kind) : null;
  const hasAllowance = Boolean(limit && (limit.max > 0 || limit.cantrips > 0));
  if (hasAllowance && counted.chosen > limit.max) {
    add('spells-over', 'warning', 'Spellcasting', `More spells than the ${className} allowance`,
      `${counted.chosen} ${limit.kind === 'known' ? 'known' : 'prepared'} of ${limit.max}.`);
  }
  if (hasAllowance && limit.cantrips > 0 && counted.cantrips > limit.cantrips) {
    add('cantrips-over', 'warning', 'Spellcasting', 'More cantrips than the allowance',
      `${counted.cantrips} of ${limit.cantrips}.`);
  }
  const topSpell = className ? maxSpellLevel(className, level, ruleset) : null;
  if (topSpell !== null) {
    spells.forEach((spell) => {
      const spellLevel = Math.round(num(spell.level));
      if (spellLevel <= topSpell) return;
      add(`spell-${spell.id || spell.name}`, 'warning', 'Spellcasting', `${spell.name || 'A spell'} is above your slots`,
        spellLevelWarning(className, level, ruleset, spellLevel)
        || `Level ${spellLevel} needs a slot the class does not have yet.`);
    });
  }
  // Only a class the SRD gives slots is held to its table; a Fighter with a
  // row of slots is a feat, an item or a subclass, not a mistake.
  const proposal = className && casterTable(className) ? slotProposal(className, level, ruleset) : null;
  if (proposal) {
    proposal.slots.forEach((count, index) => {
      const total = num(casting.slots && casting.slots[index] && casting.slots[index].total);
      if (total > num(count)) {
        add(`slots-${index + 1}`, 'note', 'Spellcasting', `More level ${index + 1} slots than the table`,
          `${total} on the sheet, ${num(count)} from the ${className} table.`);
      }
    });
    const pact = isObject(casting.pact) ? casting.pact : null;
    if (pact && num(proposal.pact) > 0 && num(pact.total) > num(proposal.pact)) {
      add('slots-pact', 'note', 'Spellcasting', 'More Pact slots than the table',
        `${num(pact.total)} on the sheet, ${num(proposal.pact)} from the ${className} table.`);
    }
  }

  // Class features the sheet never recorded, supplied by the caller from the
  // bundled class data. One finding, because the catch-up list is what level-up
  // is for and nine rows of it would bury the warnings that matter.
  const missing = (Array.isArray(settings.missingFeatures) ? settings.missingFeatures : [])
    .map((feature) => String(isObject(feature) ? feature.name : feature || '').trim())
    .filter(Boolean);
  if (missing.length) {
    const shown = missing.slice(0, 4).join(', ');
    const rest = missing.length - Math.min(missing.length, 4);
    add('features-missing', 'note', 'Features and traits',
      `${missing.length} class feature${missing.length === 1 ? '' : 's'} not on the sheet`,
      `${shown}${rest ? ` and ${rest} more` : ''}.`);
  }

  const rank = { critical: 0, warning: 1, note: 2 };
  return findings.sort((a, b) => rank[a.severity] - rank[b.severity]);
}

/**
 * Apply one death save. The die is unmodified by ability scores, and `total`
 * already carries any exhaustion penalty. A natural 20 puts the character back
 * on 1 HP; a natural 1 costs two failures.
 */
function recordDeathSave(sheet, die, total) {
  const combat = sheet.combat;
  const saves = isObject(combat.deathSaves) ? combat.deathSaves : { successes: 0, failures: 0 };
  combat.deathSaves = saves;
  const rolled = clamp(Math.round(num(die, 1)), 1, 20);
  const result = Math.round(num(total, rolled));
  if (rolled === 20) {
    combat.curHp = Math.max(1, num(combat.curHp));
    saves.successes = 0;
    saves.failures = 0;
    return { outcome: 'revived', state: 'steady' };
  }
  if (result >= DEATH_SAVE_TARGET) {
    saves.successes = clamp(num(saves.successes) + 1, 0, 3);
    return { outcome: 'success', state: lifeState(combat) };
  }
  saves.failures = clamp(num(saves.failures) + (rolled === 1 ? 2 : 1), 0, 3);
  return { outcome: 'failure', state: lifeState(combat) };
}

/** A healer's kit or a successful Medicine check: stable at 0 HP, unless dead. */
function stabilizeCharacter(sheet) {
  if (lifeState(sheet.combat) === 'dead') return false;
  sheet.combat.deathSaves = { successes: 3, failures: 0 };
  return true;
}

/**
 * Spend Hit Dice and recharge what a short rest gives back: features that come
 * back on a short rest, and Pact Magic slots. It mutates the sheet it is handed
 * and returns a summary, so the maths is testable without a browser. `rollDie`
 * is injected for the same reason.
 */
function shortRest(sheet, diceCount, rollDie = (faces) => 1 + Math.floor(Math.random() * faces)) {
  const combat = sheet.combat;
  const available = Math.max(0, num(combat.hitDiceTotal) - num(combat.hitDiceUsed));
  const spent = clamp(Math.round(num(diceCount)), 0, available);
  const con = abilityMod(sheet.abilities.con);
  const faces = hitDieFaces(combat.hitDie);
  const dice = [];
  let gained = 0;
  for (let index = 0; index < spent; index += 1) {
    const roll = clamp(Math.round(num(rollDie(faces), 1)), 1, faces);
    // Each die heals its roll plus CON, never less than 1.
    const heal = Math.max(1, roll + con);
    dice.push(roll);
    gained += heal;
  }
  const before = num(combat.curHp);
  combat.hitDiceUsed = num(combat.hitDiceUsed) + spent;
  combat.curHp = clamp(before + gained, 0, num(combat.maxHp));
  if (num(combat.curHp) > 0) clearDeathSaves(sheet);
  const recharged = [];
  (sheet.features || []).forEach((feature) => {
    if (!featureUsesShort(feature)) return;
    if (num(feature.uses.used) > 0) recharged.push(String(feature.name || 'Feature'));
    feature.uses.used = 0;
  });
  const pact = sheet.spellcasting && sheet.spellcasting.pact;
  const pactRestored = isObject(pact) ? Math.max(0, num(pact.used)) : 0;
  if (pactRestored) pact.used = 0;
  // Class resources that come back on a short rest: all of them in 5.1, and
  // exactly one use of Rage, Second Wind, Channel Divinity and Wild Shape in 5.5e.
  const meta = isObject(sheet.meta) ? sheet.meta : {};
  const resources = [];
  classResourceList(meta.className, meta.level, sheet.abilities, meta.ruleset).forEach((resource) => {
    if (resource.recharge !== 'short' || resource.max === null) return;
    const used = resourceUsed(sheet, resource);
    const after = rechargedUses(used, resource.max, resource.shortGain);
    if (after === used) return;
    setResourceUsed(sheet, resource.key, after);
    resources.push(resource.name);
  });
  return { spent, dice, healed: combat.curHp - before, recharged, pactRestored, resources };
}

/** The Short rest form's confirm step: apply its Hit Dice, then report. */
function takeShortRest() {
  const con = abilityMod(state.abilities.con);
  const summary = shortRest(state, shortRestDice);
  shortRestOpen = false;
  shortRestDice = 0;
  if (summary.spent) {
    // One log line for the dice, so the roll is not only in a toast.
    rolls.unshift({
      id: uid(),
      label: 'Hit Dice',
      expr: `${summary.spent}${state.combat.hitDie}`,
      total: summary.healed,
      detail: summary.dice.map((roll) => `${roll}${fmt(con)}`).join(' · '),
    });
    rolls = rolls.slice(0, 8);
  }
  const lines = [
    summary.spent
      ? `${summary.spent} Hit ${summary.spent === 1 ? 'Die' : 'Dice'} spent, ${summary.healed} HP regained`
      : 'No Hit Dice spent',
    [...summary.recharged, ...summary.resources].length
      ? `recharged ${[...summary.recharged, ...summary.resources].join(', ')}`
      : '',
    summary.pactRestored ? `${summary.pactRestored} Pact ${summary.pactRestored === 1 ? 'slot' : 'slots'} restored` : '',
  ].filter(Boolean);
  journalAdd(state, 'rest', `Short rest: ${lines.join(' · ')}`);
  commit();
  toast('Short rest complete', lines.join(' · '));
}

function longRest() {
  const combat = state.combat;
  const maxHp = num(combat.maxHp);
  const totalDice = num(combat.hitDiceTotal);
  const ruleset = rulesetKey();
  // 2024 rules restore every expended Hit Die; 2014 rules restore half.
  const restoredDice = ruleset === '2024' ? totalDice : Math.max(1, Math.ceil(totalDice / 2));
  combat.curHp = maxHp;
  combat.tempHp = 0;
  if (maxHp > 0) clearDeathSaves(state);
  combat.hitDiceUsed = Math.max(0, num(combat.hitDiceUsed) - restoredDice);
  const exhaustion = clamp(num(combat.exhaustion), 0, 6);
  if (exhaustion > 0) combat.exhaustion = exhaustion - 1;
  state.spellcasting.slots.forEach((slot) => {
    slot.used = 0;
  });
  // A long rest also returns everything a short rest would.
  state.features.forEach((feature) => {
    if (isObject(feature.uses) && feature.uses.recharge !== 'none') feature.uses.used = 0;
  });
  if (isObject(state.spellcasting.pact)) state.spellcasting.pact.used = 0;
  // Every class resource refills on a long rest, whether or not it also refills
  // on a short one.
  classResourceList(state.meta.className, state.meta.level, state.abilities, rulesetKey())
    .forEach((resource) => {
      if (resource.max === null) return;
      if (resourceUsed(state, resource) > 0) setResourceUsed(state, resource.key, 0);
    });
  journalAdd(state, 'rest', `Long rest: HP restored to ${maxHp}, ${restoredDice} Hit ${restoredDice === 1 ? 'Die' : 'Dice'} recovered, slots refreshed${exhaustion > 0 ? ', one exhaustion level removed' : ''}`);
  commit();
  toast(
    'Long rest complete',
    `${RULESETS[ruleset].short}: HP restored to ${maxHp}, ${restoredDice} Hit ${restoredDice === 1 ? 'Die' : 'Dice'} recovered, slots refreshed.${exhaustion > 0 ? ' One exhaustion level removed.' : ''}`,
  );
}

function fileSlug() {
  return String(state.meta.name || 'character')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'character';
}

/** A dated name keeps yesterday's export instead of overwriting it. */
function dateStamp() {
  const now = new Date();
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');
}

/* A share link carries the whole sheet, deflated, in the URL hash. A link is a
   URL, not a file transfer, so both sides are bounded: one over the character
   cap is refused before its base64 is decoded, and the JSON it inflates to is
   read with a ceiling instead of into memory until it runs out. */
const SHARE_LINK_MAX = 128 * 1024;
const SHARE_BYTES_MAX = 512 * 1024;

function toBase64Url(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text) {
  const padded = String(text || '').replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(padded + '='.repeat((4 - (padded.length % 4)) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function encodeSheetLink(sheet) {
  const raw = new TextEncoder().encode(JSON.stringify(sheet));
  const stream = new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  const payload = toBase64Url(bytes);
  // Never hand out a link this page would refuse to open.
  if (payload.length > SHARE_LINK_MAX) throw new Error('too large');
  return `#sheet=${payload}`;
}

/** The bytes behind a share link, refused before anything is decompressed. */
function shareLinkBytes(payload) {
  const text = String(payload || '');
  if (!text) throw new Error('empty');
  if (text.length > SHARE_LINK_MAX) throw new Error('too large');
  return fromBase64Url(text);
}

async function decodeSheetLink(payload) {
  const bytes = shareLinkBytes(payload);
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const reader = stream.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > SHARE_BYTES_MAX) {
      await reader.cancel().catch(() => {});
      throw new Error('too large');
    }
    chunks.push(value);
  }
  const raw = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    raw.set(chunk, at);
    at += chunk.length;
  }
  return JSON.parse(new TextDecoder().decode(raw));
}

async function shareSheetLink() {
  if (!hasCharacter) {
    toast('No sheet to share', 'Start or import a character first.');
    return;
  }
  let link;
  try {
    link = `${location.origin}${location.pathname}${await encodeSheetLink(state)}`;
  } catch (error) {
    const tooBig = error && error.message === 'too large';
    toast(tooBig ? 'Sheet too big to share' : 'Could not make a link',
      tooBig ? 'A link this long would not open reliably; use Export JSON instead.'
        : 'This browser cannot compress the sheet; use Export JSON instead.');
    return;
  }
  try {
    await navigator.clipboard.writeText(link);
    toast('Share link copied', `${Math.round(link.length / 1024)} KB — opening it offers this exact sheet.`);
  } catch (error) {
    toast('Share link', link);
  }
}

/** A link opened from someone else: offer the sheet, keep the current one. */
async function adoptSheetLink() {
  const match = /(?:^#|&)sheet=([A-Za-z0-9_-]+)/.exec(location.hash || '');
  if (!match) return;
  let sheet;
  try {
    sheet = await decodeSheetLink(match[1]);
  } catch (error) {
    if (error && error.message === 'too large') {
      toast('Share link too large', 'That link is longer than a sheet link can be; ask for the JSON file instead.');
      return;
    }
    toast('Share link could not be read', 'The link may be cut short; ask for it again or use Export JSON.');
    return;
  }
  if (!looksLikeSheet(sheet)) {
    toast('Share link could not be read', 'That link does not carry a character sheet.');
    return;
  }
  const who = String((sheet.meta && sheet.meta.name) || 'this character');
  const kept = hasCharacter ? ' Your current sheet is kept under History.' : '';
  if (!window.confirm(`Open ${who} from this link?${kept}`)) return;
  history.replaceState(null, '', location.pathname + location.search);
  adoptSavedCharacter();
  if (hasCharacter) pushRestorePoint('Before opening a shared sheet', state);
  lastEditAt = Date.now();
  state = normalize(mergeDefaults(defaultState(), sheet));
  clearUndo();
  hasCharacter = true;
  startPrompt = false;
  claimSheet();
  commit();
  toast('Shared sheet opened', `${who} is on the sheet now.`);
}

function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return filename;
}

/** `type:name` keys for the library copies a sheet still points at. */
function sheetSourceKeys(sheet) {
  const source = sheet || {};
  const keys = new Set();
  const add = (type, name) => {
    const key = String(name || '').trim().toLowerCase();
    if (key) keys.add(`${type}:${key}`);
  };
  ((source.spellcasting || {}).spells || []).forEach((row) => row && add('spell', row.srd));
  (source.attacks || []).forEach((row) => row && add('weapon', row.srd));
  (source.inventory || []).forEach((row) => {
    if (!row) return;
    add('armor', row.srd);
    add('gear', row.srd);
  });
  (source.features || []).forEach((row) => row && add('feature', row.srd));
  // Species and subclasses live on meta rather than a sheet row.
  add('species', (source.meta || {}).race);
  add('subclass', (source.meta || {}).subclass);
  return keys;
}

/** The library entries the sheet's rows were copied from. */
function homebrewUsedBySheet(sheet, entries) {
  const keys = sheetSourceKeys(sheet || {});
  if (!keys.size) return [];
  return (entries || []).filter((entry) => keys.has(`${entry.type}:${String(entry.name || '').trim().toLowerCase()}`));
}

/**
 * A sheet export carries the homebrew its rows point at, so the text survives a
 * move to another browser even though the library itself lives in its own store.
 * Ids stay behind: the importing browser assigns its own.
 */
function sheetExportPayload(sheet, entries) {
  const used = homebrewUsedBySheet(sheet, entries).map(({ id, ...entry }) => entry);
  // The stamp is what makes a bug report answerable: which build wrote this file.
  const payload = { ...sheet, appVersion: APP_VERSION };
  if (used.length) payload.homebrew = used;
  return payload;
}

/** Validates the carried block of an imported sheet; unknown shapes are ignored. */
function homebrewCarriedBySheet(payload) {
  if (!isObject(payload) || !Array.isArray(payload.homebrew)) return { entries: [], problems: [] };
  return collectHomebrew(payload.homebrew, 'carried entry', 1);
}

/** Splits an imported sheet into sheet state and the homebrew it brought. */
function splitSheetPayload(payload) {
  const sheet = { ...payload };
  delete sheet.homebrew;
  // The stamp describes the file, not the character; the next export rewrites it.
  delete sheet.appVersion;
  return { sheet, carried: homebrewCarriedBySheet(payload) };
}

function exportSheet() {
  const payload = sheetExportPayload(state, homebrew.entries);
  const carried = payload.homebrew ? payload.homebrew.length : 0;
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const filename = downloadBlob(`${fileSlug()}-sheet-${dateStamp()}.json`, blob);
  markExported();
  toast('Sheet exported', carried
    ? `${filename} · ${carried} homebrew ${carried === 1 ? 'entry' : 'entries'} included`
    : filename);
  render();
}

function lastExportAt() {
  try {
    return num(localStorage.getItem(LAST_EXPORT_KEY));
  } catch (error) {
    return 0;
  }
}

function markExported() {
  try {
    localStorage.setItem(LAST_EXPORT_KEY, String(Date.now()));
  } catch (error) {
    /* A full store is already reported by the save badge. */
  }
}

/** A sheet worth reminding about: the reader has made it their own. */
function sheetStarted() {
  const meta = state.meta;
  return Boolean(
    String(meta.name || '').trim() && String(meta.name).trim() !== 'New Adventurer'
    || num(meta.level, 1) > 1
    || num(meta.xp) > 0
    || String(meta.subclass || '').trim()
    || String(state.notes || '').trim()
  );
}

function backupDue() {
  if (!sheetStarted() || backupDismissed) return false;
  const last = lastExportAt();
  return !last || Date.now() - last > BACKUP_DAYS * 86400000;
}

/** One banner for the two things a browser save cannot do by itself. */
function renderSafetyBanner() {
  if (externalChange) {
    return `
      <div class="safety-banner" role="status">
        <div>
          <strong>This sheet changed in another tab.</strong>
          <span class="hint">Saving is paused so neither version is lost. Load the other version, or keep this tab and save over it.</span>
        </div>
        <div class="safety-actions">
          <button type="button" class="btn small" data-action="safety-load">Load other version</button>
          <button type="button" class="link-btn" data-action="safety-dismiss">Keep this tab</button>
        </div>
      </div>`;
  }
  if (updateReady) {
    return `
      <div class="safety-banner" role="status">
        <div>
          <strong>A new version is ready.</strong>
          <span class="hint">This tab is still running the last build. Reload to pick up the release; the sheet is saved in this browser, so nothing is lost.</span>
        </div>
        <div class="safety-actions">
          <button type="button" class="btn small" data-action="reload-version">Reload</button>
        </div>
      </div>`;
  }
  if (!backupDue()) return '';
  const last = lastExportAt();
  return `
      <div class="safety-banner" role="status">
        <div>
          <strong>${last ? `Last backup ${esc(timeAgo(last))}.` : 'No backup yet.'}</strong>
          <span class="hint">A browser profile can be cleared. Export JSON keeps the whole sheet, homebrew included.</span>
        </div>
        <div class="safety-actions">
          <button type="button" class="btn small" data-action="export">Export JSON</button>
          <button type="button" class="link-btn" data-action="safety-dismiss">Later</button>
        </div>
      </div>`;
}

/**
 * A worker that installs over this page takes control of it as soon as it
 * activates — it skips waiting, so a reload is never served a stale cache —
 * and that handover is the signal a release is waiting: the page is still the
 * build it loaded until it reloads. A tab left open for hours would otherwise
 * never look, so the check also runs on a timer and when the tab comes back.
 */
function watchForUpdates() {
  const workers = navigator.serviceWorker;
  if (!workers) return;
  workers.addEventListener('controllerchange', () => {
    const outcome = handoverOutcome(hadController);
    hadController = true;
    if (updateReady || outcome === 'install') return;
    updateReady = true;
    render();
    toast('A new version is ready', 'Reload when you reach a good stopping point.');
  });
  workers.ready.then((registration) => {
    // A worker can already be waiting on a page that was open through a
    // release, before this listener was in place.
    if (registration.waiting && hadController && !updateReady) {
      updateReady = true;
      render();
    }
    const check = () => registration.update().catch(() => {});
    setInterval(check, UPDATE_CHECK_INTERVAL);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) check();
    });
  }).catch(() => {});
}

/**
 * How a worker handover is read. A page that loaded already controlled is
 * running a build the new worker replaces, so the handover is a release. A
 * page that loaded before any worker existed sees its first install hand over
 * too, and that page is already the newest build, so it is not a release — but
 * the tab is controlled from then on, which is why the flag only ever goes up.
 */
function handoverOutcome(hadControl) {
  return hadControl ? 'release' : 'install';
}

/** Reload into the build the worker already installed, saving first. */
function reloadForUpdate() {
  clearTimeout(saveTimer);
  saveTimer = null;
  saveNow();
  location.reload();
}

/* CSV export: one row per item, filtered by the Type column. */
const CSV_COLUMNS = [
  'Type', 'Name', 'Qty', 'Weight (lb)', 'Total (lb)', 'Spell Level', 'Prepared', 'Attack Bonus', 'Magic', 'Damage',
  'Proficient', 'Attuned', 'Attacks',
];

function csvCell(value) {
  const text = value === undefined || value === null ? '' : String(value);
  // Spreadsheets run a leading = + - @ as a formula, so force those cells to text.
  const guarded = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded;
}

const round2 = (value) => Number(Number(value).toFixed(2));

function csvRows(sheet) {
  const rows = [CSV_COLUMNS];
  sheet.inventory.forEach((item) => {
    const qty = num(item.qty);
    rows.push([
      'Inventory', item.name, qty, round2(num(item.weight)), round2(qty * num(item.weight)),
      '', '', '', '', '', '', item.attuned === true ? 'Yes' : '', '',
    ]);
  });
  sheet.attacks.forEach((attack) => {
    const count = attackCount(attack);
    rows.push(['Attack', attack.name, '', '', '', '', '', attack.bonus, num(attack.magic) || '', attack.damage,
      attackProficient(attack) ? 'Yes' : 'No', '', count > 1 ? count : '']);
  });
  sheet.spellcasting.spells.forEach((spell) => {
    rows.push([
      'Spell', spell.name, '', '', '', num(spell.level), spell.prepared ? 'Yes' : 'No', '', '', '', '', '',
    ]);
  });
  // Tools and languages are name-only lists, so only the Type and Name cells apply.
  (sheet.tools || []).forEach((tool) => {
    rows.push(['Tool', tool.name, '', '', '', '', '', '', '', '', '', '', '']);
  });
  (sheet.languages || []).forEach((language) => {
    rows.push(['Language', language.name, '', '', '', '', '', '', '', '', '', '', '']);
  });
  return rows;
}

function exportCsv() {
  const rows = csvRows(state);
  const body = rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
  // The BOM makes Excel read UTF-8 rather than mangling accents and curly quotes.
  const blob = new Blob(['\uFEFF', body, '\r\n'], { type: 'text/csv;charset=utf-8' });
  const filename = downloadBlob(`${fileSlug()}-sheet-${dateStamp()}.csv`, blob);
  toast('CSV exported', `${rows.length - 1} rows · ${filename}`);
}

/* CSV import: the same rows, edited in a spreadsheet and brought back. */
const CSV_TYPE_ALIASES = {
  inventory: 'inventory', item: 'inventory', items: 'inventory',
  attack: 'attack', attacks: 'attack',
  spell: 'spell', spells: 'spell',
  tool: 'tool', tools: 'tool',
  language: 'language', languages: 'language',
};

/** RFC 4180-ish reader: quoted cells, doubled quotes, CRLF, and a BOM. */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const src = String(text).replace(/^\uFEFF/, '');

  for (let i = 0; i < src.length; i += 1) {
    const char = src[i];
    if (quoted) {
      if (char === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else if (char === '\r' && src[i + 1] === '\n') {
        cell += '\n';
        i += 1;
      } else {
        cell += char;
      }
      continue;
    }
    if (char === '"') quoted = true;
    else if (char === ',') {
      row.push(cell);
      cell = '';
    } else if (char === '\r') {
      continue;
    } else if (char === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((entry) => entry.some((value) => String(value).trim() !== ''));
}

/** Trim a cell, and undo the apostrophe the exporter adds to formula-like text. */
function csvValue(cell) {
  const text = String(cell === undefined || cell === null ? '' : cell).trim();
  return /^'[=+\-@\t\r]/.test(text) ? text.slice(1) : text;
}

const csvBool = (cell) => ['yes', 'y', 'true', '1', 'x'].includes(csvValue(cell).toLowerCase());

/**
 * Apply parsed CSV rows to a sheet, matching existing rows on Type + Name.
 * Rows that match are updated, rows that do not are added, and rows in the
 * sheet that the file never mentions are left alone — so a spreadsheet edit
 * can never silently delete something.
 */
function applyCsv(sheet, rows) {
  const header = rows[0].map((cell) => csvValue(cell).toLowerCase());
  const typeAt = header.indexOf('type');
  const nameAt = header.indexOf('name');
  if (typeAt === -1 || nameAt === -1) return { error: 'The first row needs Type and Name columns.' };

  const columns = {
    qty: header.indexOf('qty'),
    weight: header.indexOf('weight (lb)'),
    level: header.indexOf('spell level'),
    prepared: header.indexOf('prepared'),
    bonus: header.indexOf('attack bonus'),
    magic: header.indexOf('magic'),
    damage: header.indexOf('damage'),
    proficient: header.indexOf('proficient'),
    attuned: header.indexOf('attuned'),
    attacks: header.indexOf('attacks'),
  };

  const counts = { added: 0, updated: 0, skipped: 0 };
  const claimed = new Set();

  rows.slice(1).forEach((raw) => {
    const type = CSV_TYPE_ALIASES[csvValue(raw[typeAt]).toLowerCase()];
    const name = csvValue(raw[nameAt]);
    const cell = (key) => {
      const at = columns[key];
      return at === undefined || at === -1 ? undefined : csvValue(raw[at]);
    };
    if (!type || !name) {
      counts.skipped += 1;
      return;
    }

    // A tool or language is a single name, so the row is Type + Name alone:
    // a matching name refreshes its casing and a new one is added. Existing
    // entries the file does not name are kept, like every other list.
    if (type === 'tool' || type === 'language') {
      const key = type === 'tool' ? 'tools' : 'languages';
      if (!Array.isArray(sheet[key])) sheet[key] = [];
      const match = sheet[key].find((entry) => String(entry.name).trim().toLowerCase() === name.toLowerCase());
      if (match) {
        match.name = name;
        counts.updated += 1;
      } else {
        sheet[key].push({ id: uid(), name });
        counts.added += 1;
      }
      return;
    }

    const list = type === 'inventory' ? sheet.inventory
      : type === 'attack' ? sheet.attacks
        : sheet.spellcasting.spells;
    // Consumed rows are tracked so two "Rope" lines in the file make two items
    // instead of overwriting the same row twice.
    const existing = list.find((entry) => !claimed.has(entry.id)
      && String(entry.name).trim().toLowerCase() === name.toLowerCase());
    const target = existing || { id: uid(), name };
    claimed.add(target.id);

    if (type === 'inventory') {
      const qty = cell('qty');
      const weight = cell('weight');
      // A blank number keeps what the sheet has; type 0 to mean zero.
      target.qty = qty === '' || qty === undefined
        ? (existing ? Math.max(0, num(target.qty)) : 1)
        : Math.max(0, num(qty, 0));
      target.weight = weight === '' || weight === undefined
        ? (existing ? Math.max(0, num(target.weight)) : 0)
        : Math.max(0, num(weight, 0));
      // A blank Attuned cell keeps the tick, like Proficient and Magic.
      const attuned = cell('attuned');
      if (attuned !== undefined && attuned !== '') {
        if (csvBool(attuned)) target.attuned = true;
        else delete target.attuned;
      }
    } else if (type === 'attack') {
      const bonus = cell('bonus');
      const magic = cell('magic');
      const damage = cell('damage');
      // Text clears on a blank cell, because "no bonus" is meaningful.
      target.bonus = bonus === undefined ? (existing ? target.bonus : '') : bonus;
      target.magic = magic === '' || magic === undefined
        ? (existing ? clamp(Math.round(num(target.magic)), 0, 10) : 0)
        : clamp(Math.round(num(magic, 0)), 0, 10);
      target.damage = damage === undefined ? (existing ? target.damage : '') : damage;
      // A blank cell keeps what the sheet says, like Magic.
      const proficient = cell('proficient');
      if (proficient !== undefined && proficient !== '') {
        if (csvBool(proficient)) delete target.proficient;
        else target.proficient = false;
      }
      // Attacks per action is a count, so one is the default and stored nowhere.
      const attacks = cell('attacks');
      if (attacks !== undefined && attacks !== '') {
        const count = clamp(Math.round(num(attacks, 1)), 1, ATTACKS_PER_ACTION_MAX);
        if (count > 1) target.count = count;
        else delete target.count;
      }
    } else {
      const level = cell('level');
      target.level = level === '' || level === undefined
        ? (existing ? clamp(num(target.level), 0, 9) : 0)
        : clamp(Math.round(num(level, 0)), 0, 9);
      const prepared = cell('prepared');
      target.prepared = prepared === '' || prepared === undefined
        ? (existing ? Boolean(target.prepared) : false)
        : csvBool(prepared);
    }
    target.name = name;

    if (existing) counts.updated += 1;
    else {
      list.push(target);
      counts.added += 1;
    }
  });

  return counts;
}

function importCsv(text, filename) {
  const rows = parseCsv(text);
  if (rows.length < 2) {
    toast('Import failed', 'That CSV has no data rows.');
    return;
  }

  // A CSV merges its rows onto the sheet it is given. With no character yet,
  // that is the blank sheet rather than the prepared Fighter, and neither the
  // saved sheet nor one another tab just created is touched before the import
  // is confirmed.
  adoptSavedCharacter();
  const base = hasCharacter ? state : blankState();
  const next = normalize(mergeDefaults(defaultState(), JSON.parse(JSON.stringify(base))));
  const result = applyCsv(next, rows);
  if (result.error) {
    toast('Import failed', result.error);
    return;
  }

  const total = result.added + result.updated;
  if (!total) {
    toast('Nothing to import', `${result.skipped} row${result.skipped === 1 ? '' : 's'} skipped — check Type and Name.`);
    return;
  }

  const confirmed = window.confirm(
    `Import ${total} row${total === 1 ? '' : 's'} from ${filename}?\n\n`
    + `${result.updated} matching row${result.updated === 1 ? '' : 's'} will be updated, ${result.added} added.\n`
    + 'Rows that are not in the file are kept.',
  );
  if (!confirmed) return;

  if (hasCharacter) pushRestorePoint('Before CSV import', state);
  lastEditAt = Date.now();
  state = next;
  clearUndo();
  hasCharacter = true;
  startPrompt = false;
  commit();
  toast('CSV imported', `${result.updated} updated · ${result.added} added${result.skipped ? ` · ${result.skipped} skipped` : ''}`);
}

/* ------------------------------------------------------------------ */
/* D&D Beyond character import (v5 JSON)                              */
/* ------------------------------------------------------------------ */

/*
 * A saved D&D Beyond character (the v5 character-service JSON, bare or wrapped
 * in a `data` envelope) is a different shape from this sheet: `classes`,
 * `stats`, `inventory`, `spells` and every rule as a modifier. The importer is
 * a pure function from that document to a new sheet plus a report. It never
 * calls the network, never keeps the source file and names in the report every
 * field it could not carry, so nothing is dropped without a line in the result.
 *
 * Only SRD text comes from the bundled files; any description that arrives
 * from the file is shown as plain text the reader supplied.
 */

/* D&D Beyond alignment ids 1–10 are the ten a character can hold; higher ids
   are for monsters ("Typically Lawful Evil" and the like) and are left blank. */
const DDB_ALIGNMENTS = {
  1: 'Lawful Good',
  2: 'Neutral Good',
  3: 'Chaotic Good',
  4: 'Lawful Neutral',
  5: 'Neutral',
  6: 'Chaotic Neutral',
  7: 'Lawful Evil',
  8: 'Neutral Evil',
  9: 'Chaotic Evil',
  10: 'Unaligned',
};

const DDB_ABILITY_WORDS = {
  strength: 'str', str: 'str',
  dexterity: 'dex', dex: 'dex',
  constitution: 'con', con: 'con',
  intelligence: 'int', int: 'int',
  wisdom: 'wis', wis: 'wis',
  charisma: 'cha', cha: 'cha',
};

const DDB_DAMAGE_TYPES = ['acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning', 'necrotic', 'piercing', 'poison', 'psychic', 'radiant', 'slashing', 'thunder'];

const DDB_SENSE_WORDS = {
  darkvision: 'Darkvision',
  blindsight: 'Blindsight',
  tremorsense: 'Tremorsense',
  truesight: 'Truesight',
};

const DDB_ARMOR_WORDS = {
  'light-armor': 'Light Armor',
  'medium-armor': 'Medium Armor',
  'heavy-armor': 'Heavy Armor',
  shields: 'Shields',
  shield: 'Shields',
};

/* Weapon proficiency slugs D&D Beyond writes as a modifier subtype. */
const DDB_WEAPON_PROFICIENCIES = new Set([
  'club', 'dagger', 'greatclub', 'handaxe', 'javelin', 'light-hammer', 'mace', 'quarterstaff', 'sickle', 'spear',
  'light-crossbow', 'crossbow-light', 'dart', 'shortbow', 'sling',
  'battleaxe', 'flail', 'glaive', 'greataxe', 'greatsword', 'halberd', 'lance', 'longsword', 'maul', 'morningstar',
  'pike', 'rapier', 'scimitar', 'shortsword', 'trident', 'war-pick', 'warhammer', 'whip',
  'blowgun', 'crossbow-hand', 'hand-crossbow', 'crossbow-heavy', 'heavy-crossbow', 'longbow', 'net', 'musket', 'pistol',
  'simple-weapons', 'martial-weapons', 'improvised-weapons', 'unarmed-strikes',
]);

const DDB_WEAPON_WORD = /sword|axe|bow|crossbow|mace|dagger|staff|spear|hammer|flail|glaive|halberd|lance|maul|war-pick|rapier|scimitar|sickle|sling|blowgun|dart|club|javelin|pike|trident|whip|\bnet\b|musket|pistol|weapon/;

/* Boilerplate class features the sheet already states elsewhere (hit die,
   proficiencies, starting kit, Ability Score Improvement). */
const DDB_FEATURE_SKIP = /^(hit points|proficiencies|equipment|ability score improvements?|\d+:\s*ability score improvements?)$/i;

/* Root keys the importer reads. Everything else is reported in full. */
const DDB_HANDLED_ROOTS = new Set([
  'name', 'playerName', 'inspiration', 'alignment', 'alignmentId', 'currentXp',
  'baseHitPoints', 'bonusHitPoints', 'overrideHitPoints', 'removedHitPoints', 'temporaryHitPoints',
  'stats', 'bonusStats', 'overrideStats', 'modifiers',
  'classes', 'race', 'background', 'feats', 'options',
  'inventory', 'customItems', 'currencies', 'characterValues', 'customProficiencies',
  'spellSlots', 'pactMagic', 'spells', 'classSpells',
]);

/* Roots handled as a whole: modifiers are itemised in their own section of the
   report, and the ability tables are three columns per row. */
const DDB_WHOLE_ROOTS = new Set(['modifiers']);

/* Subtrees that are read as a unit and reported as one named entry rather than
   one line per leaf (the upcast table D&D Beyond writes on every spell). */
const DDB_COLLAPSED_PATHS = {
  'classSpells[].spells[].definition.atHigherLevels': 'Spell upcast text',
  'spells.class[].definition.atHigherLevels': 'Spell upcast text',
  'spells.race[].definition.atHigherLevels': 'Spell upcast text',
  'spells.background[].definition.atHigherLevels': 'Spell upcast text',
  'spells.item[].definition.atHigherLevels': 'Spell upcast text',
  'spells.feat[].definition.atHigherLevels': 'Spell upcast text',
};

/* Every leaf path inside a handled root that the importer reads or knowingly
   tolerates. A path that is not here lands in the "Fields not mapped" list. */
const DDB_MAPPED_PATTERNS = [
  'name', 'playerName', 'inspiration', 'alignment', 'alignmentId', 'currentXp',
  'baseHitPoints', 'bonusHitPoints', 'overrideHitPoints', 'removedHitPoints', 'temporaryHitPoints',
  ...['stats', 'bonusStats', 'overrideStats'].flatMap((key) => [`${key}`, `${key}[].id`, `${key}[].name`, `${key}[].value`]),
  'currencies', 'currencies.cp', 'currencies.sp', 'currencies.ep', 'currencies.gp', 'currencies.pp',
  // classes and subclass
  'classes', 'classes[].level', 'classes[].isStartingClass', 'classes[].hitDiceUsed',
  'classes[].definition', 'classes[].definition.name', 'classes[].definition.hitDice',
  'classes[].definition.spellCastingAbilityId', 'classes[].definition.isLegacy',
  'classes[].definition.sources', 'classes[].definition.sources[].sourceId', 'classes[].definition.sources[].sourceName',
  'classes[].subclassDefinition', 'classes[].subclassDefinition.name', 'classes[].subclassDefinition.isLegacy',
  'classes[].subclassDefinition.sources', 'classes[].subclassDefinition.sources[].sourceId',
  'classes[].subclassDefinition.sources[].sourceName',
  ...['classes[].classFeatures[]', 'classes[].subclassDefinition.classFeatures[]'].flatMap((base) => [
    `${base}.definition`, `${base}.definition.name`, `${base}.definition.requiredLevel`, `${base}.definition.description`,
    `${base}.definition.snippet`, `${base}.definition.isSubClassFeature`, `${base}.definition.hideInSheet`,
    `${base}.name`, `${base}.requiredLevel`, `${base}.description`, `${base}.snippet`, `${base}.isSubClassFeature`,
    `${base}.hideInSheet`,
  ]),
  'classes[].classFeatures', 'classes[].subclassDefinition.classFeatures',
  // species
  'race', 'race.definition', 'race.baseName', 'race.baseRaceName', 'race.fullName', 'race.subRaceShortName',
  'race.subRaceName', 'race.isLegacy', 'race.isSubRace',
  'race.definition.name', 'race.definition.baseName', 'race.definition.isLegacy',
  'race.definition.subRaceName', 'race.definition.subRaceShortName', 'race.definition.sources',
  'race.definition.sources[].sourceId', 'race.definition.sources[].sourceName',
  'race.sources', 'race.sources[].sourceId', 'race.sources[].sourceName',
  'race.racialTraits', 'race.racialTraits[].definition', 'race.racialTraits[].definition.name',
  'race.racialTraits[].definition.description', 'race.racialTraits[].definition.snippet',
  'race.racialTraits[].name', 'race.racialTraits[].description', 'race.racialTraits[].snippet',
  'race.weightSpeeds', 'race.weightSpeeds.normal', 'race.weightSpeeds.normal.walk', 'race.weightSpeeds.normal.fly',
  'race.weightSpeeds.normal.swim', 'race.weightSpeeds.normal.climb', 'race.weightSpeeds.normal.burrow',
  'race.weightSpeeds.override', 'race.weightSpeeds.override.walk',
  // background
  'background', 'background.hasCustomBackground', 'background.definition', 'background.customBackground',
  'background.definition.name', 'background.definition.sources', 'background.definition.sources[].sourceId',
  'background.definition.sources[].sourceName', 'background.customBackground.name',
  // feats and class options
  'feats', 'feats[].definition', 'feats[].definition.name', 'feats[].definition.description', 'feats[].definition.snippet',
  'options', 'options.class', 'options.class[].definition', 'options.class[].definition.name',
  'options.class[].definition.description', 'options.class[].definition.snippet',
  // inventory and custom items
  'inventory', 'inventory[].id', 'inventory[].quantity', 'inventory[].equipped', 'inventory[].isAttuned',
  'inventory[].definition', 'inventory[].definition.id', 'inventory[].definition.entityTypeId',
  'inventory[].definition.name', 'inventory[].definition.type', 'inventory[].definition.filterType',
  'inventory[].definition.weight', 'inventory[].definition.weightMultiplier', 'inventory[].definition.armorClass',
  'inventory[].definition.armorTypeId', 'inventory[].definition.attackType', 'inventory[].definition.category',
  'inventory[].definition.damage', 'inventory[].definition.damage.diceString', 'inventory[].definition.damage.diceCount',
  'inventory[].definition.damage.diceValue', 'inventory[].definition.damage.fixedValue',
  'inventory[].definition.damageType', 'inventory[].definition.fixedDamage', 'inventory[].definition.properties',
  'inventory[].definition.properties[].name', 'inventory[].definition.magic',
  'customItems', 'customItems[].name', 'customItems[].quantity', 'customItems[].weight',
  // stored values and custom proficiencies
  'characterValues', 'characterValues[].typeId', 'characterValues[].valueId', 'characterValues[].value',
  'customProficiencies', 'customProficiencies[].name', 'customProficiencies[].type', 'customProficiencies[].statId',
  'customProficiencies[].proficiencyLevel',
  // slots and spells
  'spellSlots', 'spellSlots[].level', 'spellSlots[].used', 'spellSlots[].available',
  'pactMagic', 'pactMagic[].level', 'pactMagic[].used', 'pactMagic[].available',
  'pactMagic.level', 'pactMagic.used', 'pactMagic.available',
  'classSpells', 'classSpells[].spells',
  'spells', 'spells.race', 'spells.class', 'spells.background', 'spells.item', 'spells.feat',
  ...['classSpells[].spells[]', 'spells.race[]', 'spells.class[]', 'spells.background[]', 'spells.item[]', 'spells.feat[]']
    .flatMap((base) => [
      `${base}.prepared`, `${base}.alwaysPrepared`,
      `${base}.definition.id`, `${base}.definition.definitionKey`, `${base}.definition.name`,
      `${base}.definition.level`, `${base}.definition.description`, `${base}.definition.snippet`,
    ]),
];

/* Labels for root fields that are not carried. A field with no label is shown
   by its path alone, so a new field in a later file is still named. */
const DDB_UNMAPPED_LABELS = {
  id: 'D&D Beyond character id',
  readonlyUrl: 'D&D Beyond character link',
  avatarUrl: 'Portrait and theme',
  decorations: 'Portrait and theme',
  themeColor: 'Theme colour',
  themeColorId: 'Theme colour',
  defaultBackdrop: 'Theme',
  gender: 'Gender (roleplay)',
  age: 'Age (roleplay)',
  hair: 'Hair (roleplay)',
  eyes: 'Eyes (roleplay)',
  skin: 'Skin (roleplay)',
  height: 'Height (roleplay)',
  weight: 'Weight (roleplay)',
  size: 'Size (roleplay)',
  faith: 'Faith (roleplay)',
  socialName: 'Pronouns and social name (roleplay)',
  personalityTraits: 'Personality traits, ideals, bonds and flaws',
  traits: 'Personality traits, ideals, bonds, flaws and appearance',
  notes: 'Backstory, allies and other notes',
  campaign: 'Campaign link and name',
  campaignSetting: 'Campaign setting',
  conditions: 'Active conditions and exhaustion',
  deathSaves: 'Death saves',
  actions: 'Actions, limited uses and spell uses',
  choices: 'Builder choices',
  optionalOrigins: 'Optional origins',
  optionalClassFeatures: 'Optional class features',
  features: 'Legacy feature list',
  creatures: 'Sidekicks and summoned creatures',
  vehicles: 'Vehicles',
  components: 'Custom spell components',
  configuration: 'Sheet configuration',
  preferences: 'Sheet preferences',
  lifestyle: 'Lifestyle',
  lifestyleId: 'Lifestyle',
  activeSourceCategories: 'Source filters',
  customDefenseAdjustments: 'Custom defense adjustments',
  customSenses: 'Custom senses',
  customSpeeds: 'Custom speeds',
  customActions: 'Custom actions',
  adjustmentXp: 'Adjusted experience',
  status: 'Sheet status',
  statusSlug: 'Sheet status',
  canEdit: 'Edit permission',
  dateModified: 'Last modified date',
  providedFrom: 'Sharing source',
  userId: 'D&D Beyond account id',
  username: 'D&D Beyond account name',
  isAssignedToPlayer: 'Assigned-player flag',
  raceDefinitionId: 'Species definition id',
  raceDefinitionTypeId: 'Species definition id',
};

/** Plain words for a slug or id: "saving-throws" becomes "Saving Throws". */
function ddbPretty(value) {
  return String(value === null || value === undefined ? '' : value)
    .replace(/[-_]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/** A lowercase slug for matching weapon names: "Crossbow, Light" → "crossbow-light". */
function ddbSlug(value) {
  return String(value === null || value === undefined ? '' : value)
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** A weapon name's words sorted, so "Crossbow, Light" and "Light Crossbow" agree. */
function ddbWeaponKey(value) {
  return String(value === null || value === undefined ? '' : value)
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .sort()
    .join(' ');
}

/**
 * D&D Beyond description HTML as plain text. Paragraphs, list items and table
 * rows become their own lines; tags and entities are removed so no markup from
 * the file is ever rendered as markup.
 */
function ddbText(value) {
  if (value === null || value === undefined) return '';
  let text = String(value);
  if (!text.trim()) return '';
  text = text
    .replace(/<\s*(script|style)[^>]*>[\s\S]*?<\/\s*\1\s*>/gi, ' ')
    .replace(/<\s*br\s*\/?\s*>/gi, '\n')
    .replace(/<\s*\/\s*(p|div|li|tr|h[1-6]|dt|dd|table|ul|ol|blockquote)\s*>/gi, '\n')
    .replace(/<\s*li[^>]*>/gi, '• ')
    .replace(/<\s*\/\s*td\s*>\s*<\s*td[^>]*>/gi, ' — ')
    .replace(/<\s*\/\s*th\s*>\s*<\s*th[^>]*>/gi, ' — ')
    .replace(/<[^>]*>/g, '');
  text = text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (match, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (match, code) => String.fromCharCode(parseInt(code, 16)))
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&amp;/gi, '&');
  const lines = text
    .split('\n')
    .map((line) => line.replace(/[\t\u00a0 ]+/g, ' ').trim())
    .filter((line, index, all) => line || (index > 0 && all[index - 1]));
  return lines.join('\n').trim();
}

/** True for a character object in the v5 shape: classes with names, stats with ids. */
function isDdbCharacter(value) {
  if (!isObject(value) || isObject(value.meta) || isObject(value.data)) return false;
  if (!Array.isArray(value.classes) || !value.classes.length) return false;
  const hasClass = value.classes.some((row) => isObject(row) && isObject(row.definition) && typeof row.definition.name === 'string' && row.definition.name.trim());
  const hasStats = [value.stats, value.bonusStats, value.overrideStats]
    .some((list) => Array.isArray(list) && list.some((row) => isObject(row) && typeof row.id === 'number'));
  return hasClass && hasStats;
}

/** The character inside a parsed D&D Beyond file: the bare object or its `data` envelope. */
function ddbCharacterData(parsed) {
  if (isDdbCharacter(parsed)) return parsed;
  if (isObject(parsed) && isDdbCharacter(parsed.data)) return parsed.data;
  return null;
}

/** The base species name, before any subrace, lineage or legacy. */
function ddbRaceBase(race) {
  if (!isObject(race)) return '';
  const def = isObject(race.definition) ? race.definition : {};
  return String(race.baseName || def.name || race.baseRaceName || (race.isSubRace ? '' : race.fullName) || race.fullName || '').trim();
}

/**
 * Which SRD printing the character belongs to. A class or species marked with
 * the 2024 Player's Handbook source (or `isLegacy: false`) means 2024; anything
 * else is 2014. The reason travels to the result panel so the choice is visible.
 */
function ddbDetectEdition(character) {
  const source2024 = (source) => isObject(source) && (num(source.sourceId) === 145 || /2024/.test(String(source.sourceName || '')) || /2024/.test(String(source.name || '')));
  const mark2024 = (item) => {
    if (!isObject(item)) return '';
    if (item.isLegacy === false) return 'isLegacy';
    if (Array.isArray(item.sources) && item.sources.some(source2024)) return 'source';
    return '';
  };
  const classes = Array.isArray(character.classes) ? character.classes : [];
  for (const entry of classes) {
    if (!isObject(entry)) continue;
    const def = isObject(entry.definition) ? entry.definition : {};
    const name = String(def.name || '').trim();
    if (!name) continue;
    const classMark = mark2024(def) || (isObject(entry.subclassDefinition) ? mark2024(entry.subclassDefinition) : '');
    if (classMark) return { edition: '2024', reason: `the ${name} class uses 2024 rules` };
  }
  const race = isObject(character.race) ? character.race : {};
  const raceName = ddbRaceBase(race);
  if (raceName) {
    const raceMark = mark2024(race) || mark2024(race.definition);
    if (raceMark) return { edition: '2024', reason: `the ${raceName} species uses 2024 rules` };
  }
  return { edition: '2014', reason: 'no 2024 class or species marker was found, so 2014 rules are assumed' };
}

/**
 * Pick the species' SRD subrace or 2024 lineage from what the file says. The
 * candidates are the race's own names and its `options.race` entries; a match
 * needs an exact name, a contained name or a shared distinctive word (so
 * "Infernal Legacy" finds "Fiendish Legacy: Infernal", and "Forest Gnome"
 * never becomes "Rock Gnome").
 */
function ddbSpeciesChoiceMatch(character, race, raceName, choiceNames) {
  if (!choiceNames.length) return { name: '', candidate: '' };
  const candidates = [];
  const addCandidate = (value) => {
    const text = String(value || '').trim();
    if (!text || text.toLowerCase() === String(raceName || '').trim().toLowerCase()) return;
    if (candidates.some((entry) => entry.toLowerCase() === text.toLowerCase())) return;
    candidates.push(text);
  };
  if (isObject(race)) {
    const def = isObject(race.definition) ? race.definition : {};
    const base = String(race.baseName || def.name || '').trim();
    const subShort = String(race.subRaceShortName || def.subRaceShortName || '').trim();
    const subName = String(race.subRaceName || def.subRaceName || '').trim();
    addCandidate(race.fullName);
    addCandidate(subName);
    addCandidate(subShort);
    if (subShort && base) addCandidate(`${subShort} ${base}`);
    if (subName && base) addCandidate(`${subName} ${base}`);
  }
  const raceOptions = isObject(character.options) && Array.isArray(character.options.race) ? character.options.race : [];
  raceOptions.forEach((option) => {
    if (isObject(option) && isObject(option.definition)) addCandidate(option.definition.name);
  });
  const keyOf = (text) => String(text || '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const speciesWords = keyOf(raceName).split(' ').filter(Boolean);
  const wordsOf = (text) => keyOf(text).split(' ').filter((word) => word.length >= 3
    && !['the', 'and', 'legacy', 'lineage', 'ancestry', 'ancestor'].includes(word)
    && !speciesWords.some((part) => word === part || word.startsWith(part)));
  let best = '';
  let bestScore = 0;
  choiceNames.forEach((name) => {
    const choiceKey = keyOf(name);
    const choiceWords = wordsOf(name);
    candidates.forEach((candidate) => {
      const candidateKey = keyOf(candidate);
      if (!candidateKey) return;
      let score = 0;
      if (candidateKey === choiceKey) score = 100;
      else if (candidateKey.length >= 4 && choiceKey.includes(candidateKey)) score = 50;
      else {
        let overlap = 0;
        wordsOf(candidate).forEach((word) => { if (choiceWords.includes(word)) overlap += 1; });
        if (overlap) score = overlap * 10;
      }
      if (score > bestScore) { bestScore = score; best = name; }
    });
  });
  return { name: bestScore > 0 ? best : '', candidate: candidates[0] || '' };
}

/** Collect the leaf paths of a value, with `[]` for each object array. */
function ddbFlattenLeaves(value, path, out) {
  if (Array.isArray(value)) {
    if (!value.length) return;
    const hasObject = value.some((item) => isObject(item));
    if (hasObject) {
      value.forEach((item) => {
        if (isObject(item)) ddbFlattenLeaves(item, `${path}[]`, out);
        else out[path] = (out[path] || 0) + 1;
      });
      return;
    }
    out[path] = (out[path] || 0) + value.length;
    return;
  }
  if (isObject(value)) {
    Object.keys(value).forEach((key) => {
      const child = value[key];
      const next = path ? `${path}.${key}` : key;
      if (Array.isArray(child) && !child.length) return;
      if (isObject(child) && !Object.keys(child).length) return;
      if (Object.prototype.hasOwnProperty.call(DDB_COLLAPSED_PATHS, next)) {
        out[next] = (out[next] || 0) + 1;
        return;
      }
      ddbFlattenLeaves(child, next, out);
    });
    return;
  }
  out[path] = (out[path] || 0) + 1;
}

/** Every field of the character the importer did not carry, as named entries. */
function ddbUnmappedEntries(character, extraEntries) {
  const flattened = {};
  Object.keys(character).forEach((key) => {
    if (!DDB_HANDLED_ROOTS.has(key)) {
      flattened[key] = 1 + (flattened[key] || 0);
      return;
    }
    if (DDB_WHOLE_ROOTS.has(key)) return;
    ddbFlattenLeaves(character[key], key, flattened);
  });
  const mapped = new Set(DDB_MAPPED_PATTERNS);
  const collected = new Map();
  const add = (path, label, count) => {
    const entryKey = `${path}\u0000${label}`;
    const existing = collected.get(entryKey);
    if (existing) existing.count += count;
    else collected.set(entryKey, { path, label, count });
  };
  Object.keys(flattened).forEach((path) => {
    if (mapped.has(path)) return;
    const collapsedLabel = DDB_COLLAPSED_PATHS[path] || '';
    const isRootKey = !path.includes('.') && !path.includes('[');
    const rootLabel = !collapsedLabel && isRootKey ? (DDB_UNMAPPED_LABELS[path] || '') : '';
    add(path, collapsedLabel || rootLabel, flattened[path]);
  });
  (Array.isArray(extraEntries) ? extraEntries : []).forEach((entry) => add(entry.path, entry.label || '', entry.count || 1));
  return [...collected.values()].sort((a, b) => a.path.localeCompare(b.path) || a.label.localeCompare(b.label));
}

/**
 * Map a D&D Beyond v5 character to a new sheet plus the import report.
 *
 * `options.data` is the bundled SRD file for the detected edition (or null when
 * it could not be loaded): it supplies weapon names, categories and props for
 * matching, and spell names for SRD tags. The mapping still runs without it.
 */
function ddbToSheet(character, options = {}) {
  const source = isObject(character) ? character : {};
  const editionInfo = ddbDetectEdition(source);
  const edition = editionInfo.edition;
  const data = isObject(options.data) ? options.data : null;
  const notes = [];
  const extraUnmapped = [];
  const notApplied = new Map();
  const sheet = blankState();
  sheet.meta.ruleset = edition;
  sheet.meta.skillGrants = { species: [], subclass: [], background: [] };
  sheet.meta.toolGrants = { species: [], subclass: [], background: [] };
  sheet.meta.languageGrants = { species: [], subclass: [], background: [] };
  sheet.combat.conditions = '';
  sheet.combat.exhaustion = 0;
  sheet.combat.deathSaves = { successes: 0, failures: 0 };

  const addNote = (text) => {
    const line = String(text || '').trim();
    if (line && !notes.includes(line)) notes.push(line);
  };
  const addExtraUnmapped = (path, label) => {
    extraUnmapped.push({ path, label: String(label || ''), count: 1 });
  };
  const modifierLabel = (m) => {
    const type = String(m.friendlyTypeName || ddbPretty(m.type) || 'Modifier').trim();
    const sub = String(m.friendlySubtypeName || ddbPretty(m.subType) || '').trim();
    let label = sub ? `${type} — ${sub}` : type;
    if (m.restriction) label += ` (${m.restriction})`;
    return label;
  };
  const noteUnapplied = (m, group, reason = '') => {
    const key = `${group}|${modifierLabel(m)}|${reason}`;
    const existing = notApplied.get(key);
    if (existing) existing.count += 1;
    else notApplied.set(key, { group: String(group || ''), label: modifierLabel(m), reason, count: 1 });
  };

  /* ---- classes and level ------------------------------------------- */
  const classEntries = (Array.isArray(source.classes) ? source.classes : [])
    .filter((entry) => isObject(entry) && isObject(entry.definition));
  const classes = classEntries.map((entry, index) => {
    const def = entry.definition;
    const dice = Math.round(num(def.hitDice, 0));
    const hitDie = HIT_DICE.includes(`d${dice}`) ? `d${dice}` : 'd8';
    const sub = isObject(entry.subclassDefinition) ? entry.subclassDefinition : {};
    return {
      entry,
      index,
      name: String(def.name || '').trim() || 'Adventurer',
      level: clamp(Math.round(num(entry.level, 1)), 1, 20),
      starting: entry.isStartingClass === true,
      subclass: String(sub.name || '').trim(),
      hitDie,
    };
  });
  const ordered = classes.slice().sort((a, b) => (b.level - a.level)
    || ((b.starting ? 1 : 0) - (a.starting ? 1 : 0))
    || (a.index - b.index));
  const kept = ordered[0] || { name: '', level: 1, subclass: '', hitDie: 'd8', entry: {}, index: 0 };
  const summedLevel = classes.reduce((sum, entry) => sum + entry.level, 0);
  const totalLevel = clamp(Math.round(summedLevel || 1), 1, 20);
  if (summedLevel > 20) addNote(`Class levels add up to ${summedLevel}; the sheet stops at level 20.`);
  sheet.meta.className = kept.name;
  sheet.meta.subclass = kept.subclass;
  sheet.meta.level = totalLevel;
  if (classes.length > 1) {
    const others = ordered.slice(1).map((entry) => `${entry.name} ${entry.level}`);
    addNote(`Multiclass: the sheet keeps one class (${kept.name} ${kept.level}), so ${others.join(' and ')} ${others.length === 1 ? 'is' : 'are'} not kept. Features, options and class slots come from ${kept.name} ${kept.level}.`);
  }
  sheet.meta.name = String(source.name || '').trim().slice(0, 80);
  if (typeof source.playerName === 'string' && source.playerName.trim()) sheet.meta.player = source.playerName.trim().slice(0, 80);
  sheet.meta.inspiration = source.inspiration === true;
  sheet.meta.xp = Math.max(0, Math.round(num(source.currentXp, 0)));
  const alignmentId = Math.round(num(source.alignmentId, 0));
  if (typeof source.alignment === 'string' && source.alignment.trim()) {
    sheet.meta.alignment = source.alignment.trim().slice(0, 40);
  } else if (alignmentId && DDB_ALIGNMENTS[alignmentId]) {
    sheet.meta.alignment = DDB_ALIGNMENTS[alignmentId];
  } else if (alignmentId) {
    addNote(`Alignment id ${alignmentId} has no known name; the alignment was left blank.`);
  }

  /* ---- species and background -------------------------------------- */
  const race = isObject(source.race) ? source.race : {};
  const raceName = ddbRaceBase(race);
  sheet.meta.race = raceName;
  const srdRace = raceName ? srdSpecies(raceName, edition) : null;
  const choiceList = srdRace ? speciesChoices(srdRace.name, edition) : [];
  if (choiceList.length) {
    const match = ddbSpeciesChoiceMatch(source, race, raceName, choiceList.map((entry) => entry.name));
    if (match.name) sheet.meta.speciesChoice = match.name;
    else if (match.candidate) addNote(`The file's ${raceName} choice "${match.candidate}" has no SRD ${edition === '2024' ? 'lineage' : 'subrace'} entry; the choice was left blank for you to type.`);
  }
  const background = isObject(source.background) ? source.background : {};
  const bgDef = isObject(background.definition) ? background.definition : {};
  const bgCustom = isObject(background.customBackground) ? background.customBackground : {};
  sheet.meta.background = String(bgDef.name || bgCustom.name || '').trim().slice(0, 80);
  const feats = (Array.isArray(source.feats) ? source.feats : []).filter(isObject);
  const featNames = feats.map((feat) => String((isObject(feat.definition) ? feat.definition.name : feat.name) || '').trim());
  const bgSources = Array.isArray(bgDef.sources) ? bgDef.sources : [];
  const has2024Background = bgSources.some((entry) => isObject(entry) && (num(entry.sourceId) === 145 || /2024/.test(String(entry.sourceName || ''))))
    || featNames.some((name) => /ability score improvements?$/i.test(name));
  const raceIsLegacy = race.isLegacy === true || (isObject(race.definition) && race.definition.isLegacy === true);

  /* ---- modifiers: only the active ones ----------------------------- */
  const inventory = (Array.isArray(source.inventory) ? source.inventory : []).filter(isObject);
  const itemIsActive = (modifier) => {
    const componentId = num(modifier.componentId, NaN);
    const componentType = num(modifier.componentTypeId, NaN);
    if (!Number.isFinite(componentId)) return true;
    const matches = inventory.filter((item) => {
      const def = isObject(item.definition) ? item.definition : {};
      const defIdMatch = num(def.id, NaN) === componentId;
      const typeMatch = !Number.isFinite(componentType) || num(def.entityTypeId, NaN) === componentType || !Number.isFinite(num(def.entityTypeId, NaN));
      return (defIdMatch && typeMatch) || num(item.id, NaN) === componentId;
    });
    if (!matches.length) return true;
    if (modifier.requiresAttunement === true) return matches.some((item) => item.isAttuned === true);
    return matches.some((item) => item.equipped === true || item.isAttuned === true);
  };
  const modifiers = [];
  const modifierGroups = isObject(source.modifiers) ? source.modifiers : {};
  Object.keys(modifierGroups).forEach((group) => {
    const list = Array.isArray(modifierGroups[group]) ? modifierGroups[group] : [];
    list.forEach((raw) => {
      if (!isObject(raw)) return;
      const modifier = { ...raw, _group: group, _applied: false, _inactive: false };
      if (group === 'condition') {
        noteUnapplied(modifier, group, 'active conditions are not imported');
        modifier._inactive = true;
        return;
      }
      // `isGranted: false` marks a modifier the player chose (a class skill, an
      // ability increase, a background language), not one to ignore: real
      // payloads list the chosen option that way. Unchosen options are absent.
      // An item modifier works only while its item is equipped or attuned.
      if (group === 'item' && !itemIsActive(raw)) { modifier._inactive = true; return; }
      modifiers.push(modifier);
    });
  });
  const typeOf = (m) => String(m.type || '').trim().toLowerCase();
  const subtypeOf = (m) => String(m.subType || '').trim().toLowerCase();
  const modValue = (m) => {
    const value = m.value !== null && m.value !== undefined ? num(m.value, NaN) : num(m.fixedValue, NaN);
    return Number.isFinite(value) ? value : 0;
  };
  const componentMatches = (m, record) => {
    const componentId = num(m.componentId, NaN);
    if (!Number.isFinite(componentId)) return false;
    return componentId === num(record.def.id, NaN) || componentId === num(record.item.id, NaN);
  };

  /* ---- ability scores ---------------------------------------------- */
  const statValue = (listName, id) => {
    const list = Array.isArray(source[listName]) ? source[listName] : [];
    const row = list.find((entry) => isObject(entry) && num(entry.id) === id);
    if (!row || row.value === null || row.value === undefined) return NaN;
    return num(row.value, NaN);
  };
  const abilityOfScoreSubtype = (sub) => {
    const base = String(sub || '').replace(/-score$/, '');
    return DDB_ABILITY_WORDS[base] || '';
  };
  const overrideScores = [];
  const scores = {};
  ABILITIES.forEach((ability, index) => {
    const id = index + 1;
    const override = statValue('overrideStats', id);
    if (Number.isFinite(override)) {
      scores[ability.key] = clamp(Math.round(override), 1, 30);
      overrideScores.push(ability.short);
      return;
    }
    let score = statValue('stats', id);
    if (!Number.isFinite(score)) score = 10;
    const bonus = statValue('bonusStats', id);
    if (Number.isFinite(bonus)) score += bonus;
    let setValue = -Infinity;
    modifiers.forEach((m) => {
      if (m._applied || m._inactive) return;
      if (!/-score$/.test(subtypeOf(m)) && !DDB_ABILITY_WORDS[subtypeOf(m)]) return;
      if (abilityOfScoreSubtype(subtypeOf(m)) !== ability.key) return;
      if (typeOf(m) === 'bonus') {
        if (m._group === 'race' && raceIsLegacy && has2024Background) {
          noteUnapplied(m, m._group, 'the 2024 background grants the ability increases');
          m._applied = true;
          return;
        }
        score += modValue(m);
        m._applied = true;
      } else if (typeOf(m) === 'set') {
        setValue = Math.max(setValue, modValue(m));
        m._applied = true;
      }
    });
    if (setValue > score) score = setValue;
    scores[ability.key] = clamp(Math.round(score), 1, 30);
  });
  ABILITIES.forEach((ability) => { sheet.abilities[ability.key] = scores[ability.key]; });
  if (overrideScores.length) {
    addNote(`Ability scores for ${overrideScores.join(', ')} come from the file's override values.`);
  }

  /* ---- saves, skills, tools, languages, defenses, senses ----------- */
  const saveProfs = { str: false, dex: false, con: false, int: false, wis: false, cha: false };
  const skillProfs = {};
  SKILLS.forEach((skill) => { skillProfs[skill.key] = 0; });
  const normalizeName = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  const saveOfSubtype = (sub) => {
    const match = String(sub).match(/^(strength|dexterity|constitution|intelligence|wisdom|charisma|str|dex|con|int|wis|cha)-(saving-throws?|saves?)$/);
    if (!match) return '';
    return DDB_ABILITY_WORDS[match[1]] || '';
  };
  const skillOfSubtype = (sub) => {
    const cleaned = String(sub).toLowerCase().replace(/_/g, '-').replace(/-checks?$/, '');
    const direct = SKILLS.find((skill) => skill.key === cleaned);
    if (direct) return direct.key;
    const wanted = normalizeName(cleaned);
    const found = SKILLS.find((skill) => normalizeName(skill.label) === wanted || normalizeName(skill.key) === wanted);
    return found ? found.key : '';
  };
  const srdWeapons = data && Array.isArray(data.weapons) ? data.weapons.filter(isObject) : [];
  const weaponByKey = new Map();
  srdWeapons.forEach((weapon) => { weaponByKey.set(ddbWeaponKey(weapon.name), weapon); });
  const isWeaponProf = (sub) => {
    if (DDB_WEAPON_PROFICIENCIES.has(sub)) return true;
    if (DDB_ARMOR_WORDS[sub]) return false;
    if (srdWeapons.some((weapon) => ddbSlug(weapon.name) === sub)) return true;
    return DDB_WEAPON_WORD.test(sub);
  };
  const weaponProfTokens = new Set();
  const toolNames = [];
  const languageNames = [];
  const resistances = [];
  const immunities = [];
  const vulnerabilities = [];
  const conditionImmunities = [];
  const senseValues = {};
  const addUniqueName = (list, name) => {
    const clean = String(name || '').trim().slice(0, 60);
    if (!clean) return;
    if (!list.some((entry) => entry.toLowerCase() === clean.toLowerCase())) list.push(clean);
  };
  const customProficiencies = (Array.isArray(source.customProficiencies) ? source.customProficiencies : []).filter(isObject);
  customProficiencies.forEach((entry) => {
    const name = String(entry.name || '').trim().slice(0, 60);
    if (!name) return;
    const type = Math.round(num(entry.type, 0));
    if (type === 1) {
      addExtraUnmapped('customProficiencies[]', `Custom skill proficiency: ${name}`);
    } else if (type === 3) {
      addUniqueName(languageNames, name);
    } else if (type === 2) {
      const statId = Math.round(num(entry.statId, 0));
      if (statId >= 1 && statId <= 6) saveProfs[ABILITIES[statId - 1].key] = true;
      else addExtraUnmapped('customProficiencies[]', `Custom saving throw: ${name}`);
    } else {
      addExtraUnmapped('customProficiencies[]', `Custom proficiency: ${name}`);
    }
  });
  modifiers.forEach((m) => {
    if (m._applied || m._inactive) return;
    const type = typeOf(m);
    const sub = subtypeOf(m);
    const friendly = String(m.friendlySubtypeName || '').trim();
    if (type === 'proficiency') {
      const save = saveOfSubtype(sub);
      if (save) { saveProfs[save] = true; m._applied = true; return; }
      const skill = skillOfSubtype(sub);
      if (skill) { skillProfs[skill] = Math.max(skillProfs[skill], 1); m._applied = true; return; }
      if (DDB_ARMOR_WORDS[sub] || /(^|-)(armor|shields)($|-)/.test(sub)) {
        m._applied = true;
        noteUnapplied(m, m._group, 'the sheet has no armor-proficiency field');
        return;
      }
      if (isWeaponProf(sub)) {
        weaponProfTokens.add(sub);
        if (friendly) weaponProfTokens.add(ddbSlug(friendly));
        m._applied = true;
        return;
      }
      // "Choose a Rogue Skill" is a placeholder: the chosen skill arrives as its own modifier.
      if (/^choose-|-choose-/.test(sub) || /^choose\b/i.test(friendly)) {
        m._applied = true;
        noteUnapplied(m, m._group, 'a choice placeholder; the chosen option is listed separately');
        return;
      }
      addUniqueName(toolNames, friendly || ddbPretty(sub));
      m._applied = true;
      return;
    }
    if (type === 'expertise') {
      const skill = skillOfSubtype(sub);
      if (skill) { skillProfs[skill] = 2; m._applied = true; return; }
      noteUnapplied(m, m._group);
      m._applied = true;
      return;
    }
    if (type === 'language') {
      addUniqueName(languageNames, friendly || ddbPretty(sub));
      m._applied = true;
      return;
    }
    if (type === 'resistance') {
      addUniqueName(resistances, friendly || ddbPretty(sub));
      m._applied = true;
      return;
    }
    if (type === 'vulnerability') {
      addUniqueName(vulnerabilities, friendly || ddbPretty(sub));
      m._applied = true;
      return;
    }
    if (type === 'immunity') {
      const label = friendly || ddbPretty(sub);
      const isDamage = DDB_DAMAGE_TYPES.some((word) => sub === word || sub.startsWith(`${word}-`));
      if (isDamage) addUniqueName(immunities, label);
      else addUniqueName(conditionImmunities, label);
      m._applied = true;
      return;
    }
    if (DDB_SENSE_WORDS[sub] && (type === 'set-base' || type === 'set' || type === 'bonus')) {
      const value = modValue(m);
      if (value <= 0) return;
      const current = senseValues[sub] || { name: friendly || DDB_SENSE_WORDS[sub], base: 0, bonus: 0 };
      if (type === 'bonus') current.bonus += value;
      else current.base = Math.max(current.base, value);
      if (friendly) current.name = friendly;
      senseValues[sub] = current;
      m._applied = true;
    }
  });
  sheet.saveProfs = saveProfs;
  sheet.skillProfs = skillProfs;
  sheet.tools = toolNames;
  sheet.languages = languageNames;

  /* ---- inventory --------------------------------------------------- */
  const customNames = new Map();
  const characterValues = (Array.isArray(source.characterValues) ? source.characterValues : []).filter(isObject);
  characterValues.forEach((value) => {
    if (Math.round(num(value.typeId, 0)) === 8) {
      const valueId = value.valueId === null || value.valueId === undefined ? '' : String(value.valueId);
      const text = String(value.value || '').trim();
      if (valueId && text) customNames.set(valueId, text);
      return;
    }
    const written = String(value.value || '').trim().slice(0, 60);
    addExtraUnmapped(`characterValues[typeId ${Math.round(num(value.typeId, 0))}]`, `Stored sheet value${written ? `: ${written}` : ''}`);
  });
  const records = [];
  const inventoryRows = [];
  inventory.forEach((item) => {
    const def = isObject(item.definition) ? item.definition : {};
    const custom = customNames.get(String(item.id)) || '';
    const name = String(custom || item.name || def.name || '').trim().slice(0, 120);
    if (!name) { addExtraUnmapped('inventory[]', 'Item with no name'); return; }
    const qty = Math.max(0, Math.round(num(item.quantity, 1)));
    const multiplier = num(def.weightMultiplier, 1);
    const weight = Math.max(0, Math.round(num(def.weight, 0) * (multiplier > 0 ? multiplier : 1) * 100) / 100);
    const row = { id: uid(), name, qty, weight };
    if (item.isAttuned === true) row.attuned = true;
    inventoryRows.push(row);
    const filter = String(def.filterType || '').toLowerCase();
    const typeText = String(def.type || '').toLowerCase();
    const armorValue = num(def.armorClass, NaN);
    const isArmor = filter === 'armor' || Number.isFinite(armorValue) || (/\barmor\b|\bshield\b/.test(typeText) && /armor|shield/.test(filter || typeText));
    const isShield = isArmor && (num(def.armorTypeId) === 4 || /\bshield\b/.test(typeText) || /\bshield\b/.test(String(def.name || '').toLowerCase()) || filter === 'shield');
    const isBodyArmor = isArmor && !isShield && Number.isFinite(armorValue) && armorValue > 0;
    const damage = isObject(def.damage) ? def.damage : {};
    const hasDamage = Boolean(String(damage.diceString || '').trim()) || num(damage.diceCount) > 0 || num(def.fixedDamage) > 0;
    const isWeapon = !isArmor && (filter === 'weapon' || (hasDamage && (num(def.attackType) === 1 || num(def.attackType) === 2)));
    records.push({
      item, def, row, name,
      equipped: item.equipped === true,
      attuned: item.isAttuned === true,
      isArmor, isShield, isBodyArmor, isWeapon,
    });
  });
  const customItems = (Array.isArray(source.customItems) ? source.customItems : []).filter(isObject);
  customItems.forEach((entry) => {
    const name = String(entry.name || '').trim().slice(0, 120);
    if (!name) return;
    inventoryRows.push({
      id: uid(),
      name,
      qty: Math.max(0, Math.round(num(entry.quantity, 1))),
      weight: Math.max(0, Math.round(num(entry.weight, 0) * 100) / 100),
    });
  });
  sheet.inventory = inventoryRows;
  const coinValues = isObject(source.currencies) ? source.currencies : {};
  COINS.forEach((coin) => { sheet.currency[coin] = Math.max(0, Math.round(num(coinValues[coin], 0))); });

  /* ---- armor class -------------------------------------------------- */
  const dexMod = abilityMod(scores.dex);
  const bodyArmors = records.filter((record) => record.equipped && record.isBodyArmor);
  const shields = records.filter((record) => record.equipped && record.isShield);
  let armorPart = 10;
  let shieldPart = 0;
  let dexPart = dexMod;
  let otherPart = 0;
  if (bodyArmors.length) {
    const scored = bodyArmors.map((record) => {
      const base = Math.max(0, Math.round(num(record.def.armorClass, 10)));
      const armorTypeId = num(record.def.armorTypeId, 0);
      const typeText = String(record.def.type || '').toLowerCase();
      const kind = armorTypeId === 1 || /light/.test(typeText) ? 'light'
        : armorTypeId === 2 || /medium/.test(typeText) ? 'medium'
          : armorTypeId === 3 || /heavy/.test(typeText) ? 'heavy' : 'light';
      const allowed = kind === 'heavy' ? 0 : kind === 'medium' ? Math.min(dexMod, 2) : dexMod;
      return { record, base, kind, allowed, total: base + allowed };
    }).sort((a, b) => b.total - a.total);
    const best = scored[0];
    armorPart = best.base;
    dexPart = best.allowed;
    if (bodyArmors.length > 1) addNote(`${bodyArmors.length} body armors are equipped; AC uses ${best.record.name}.`);
  }
  shields.forEach((record) => { shieldPart += Math.max(0, Math.round(num(record.def.armorClass, 2))); });
  // Unarmored AC rules (Barbarian CON, Monk WIS, Draconic Resilience and the like).
  const unarmoredRules = modifiers.filter((m) => !m._applied && !m._inactive && typeOf(m) === 'set' && subtypeOf(m) === 'unarmored-armor-class');
  if (!bodyArmors.length && unarmoredRules.length) {
    const candidates = unarmoredRules.map((m) => {
      const value = modValue(m);
      const statId = Math.round(num(m.statId, 0));
      const statKey = statId >= 1 && statId <= 6 ? ABILITIES[statId - 1].key : '';
      const extra = statKey ? abilityMod(scores[statKey]) : 0;
      return { m, value, statKey, extra };
    }).sort((a, b) => (b.value + b.extra) - (a.value + a.extra));
    const picked = candidates[0];
    if (picked.statKey) {
      armorPart = 10 + picked.value;
      otherPart += picked.extra;
      const label = ABILITIES.find((ability) => ability.key === picked.statKey);
      addNote(`AC includes Unarmored Defense: 10${picked.value ? ` + ${picked.value}` : ''} + ${label ? label.label : picked.statKey} (${fmt(picked.extra)}).`);
    } else if (picked.value > 0) {
      armorPart = 10 + picked.value;
      addNote(`AC includes a base of ${armorPart} from an unarmored rule or item (10 + ${picked.value}) plus Dexterity.`);
    } else {
      noteUnapplied(picked.m, picked.m._group, 'the sheet has no rule for this unarmored AC');
      addNote('An unarmored AC rule in the file could not be read; AC uses 10 + Dexterity.');
    }
    picked.m._applied = true;
    candidates.slice(1).forEach((entry) => {
      noteUnapplied(entry.m, entry.m._group, 'another unarmored AC rule is on the character');
      entry.m._applied = true;
    });
  } else {
    unarmoredRules.forEach((m) => { m._applied = true; });
  }
  modifiers.forEach((m) => {
    if (m._applied || m._inactive) return;
    const type = typeOf(m);
    const sub = subtypeOf(m);
    if (type === 'bonus' && (sub === 'armor-class' || sub === 'ac')) {
      otherPart += modValue(m);
      m._applied = true;
      return;
    }
    if (type === 'set' && (sub === 'armor-class' || sub === 'ac') && !bodyArmors.length && modValue(m) > 0) {
      armorPart = Math.max(armorPart, modValue(m) + dexPart);
      m._applied = true;
    }
  });
  records.filter((record) => record.equipped && record.isArmor).forEach((record) => {
    modifiers.forEach((m) => {
      if (m._applied || m._inactive || m._group !== 'item' || !componentMatches(m, record)) return;
      const type = typeOf(m);
      const sub = subtypeOf(m);
      if (type === 'bonus' && (sub === 'magic' || sub === 'armor-class')) {
        otherPart += modValue(m);
        m._applied = true;
      }
    });
  });
  armorPart = Math.round(armorPart);
  shieldPart = Math.round(shieldPart);
  dexPart = Math.round(dexPart);
  otherPart = Math.round(otherPart);
  sheet.combat.ac = armorPart + shieldPart + dexPart + otherPart;
  sheet.combat.acParts = { armor: armorPart, shield: shieldPart, dex: dexPart, other: otherPart };

  /* ---- speed -------------------------------------------------------- */
  const weightSpeeds = isObject(race.weightSpeeds) ? race.weightSpeeds : {};
  const normalSpeeds = isObject(weightSpeeds.normal) ? weightSpeeds.normal : {};
  const overrideSpeeds = isObject(weightSpeeds.override) ? weightSpeeds.override : {};
  let speed = num(overrideSpeeds.walk, 0) > 0 ? num(overrideSpeeds.walk, 0) : num(normalSpeeds.walk, 0);
  speed = Math.round(speed);
  const otherSpeeds = [];
  ['fly', 'swim', 'climb', 'burrow'].forEach((key) => {
    const value = Math.round(num(normalSpeeds[key], 0));
    if (value > 0) otherSpeeds.push(`${ddbPretty(key)} ${value} ft`);
  });
  modifiers.forEach((m) => {
    if (m._applied || m._inactive || typeOf(m) !== 'bonus') return;
    if (subtypeOf(m) === 'speed' || subtypeOf(m) === 'walking-speed') {
      speed += modValue(m);
      m._applied = true;
    }
  });
  modifiers.forEach((m) => {
    if (m._applied || m._inactive || typeOf(m) !== 'bonus' || subtypeOf(m) !== 'unarmored-movement') return;
    if (bodyArmors.length || shields.length) {
      noteUnapplied(m, m._group, 'requires no armor and no shield');
      m._applied = true;
    } else {
      speed += modValue(m);
      m._applied = true;
    }
  });
  if (speed <= 0) speed = Math.round(num(speciesSpeed(srdRace ? srdRace.name : '', edition), 0));
  if (speed <= 0) speed = 30;
  sheet.combat.speed = speed;
  if (otherSpeeds.length) addNote(`Other speeds in the file (${otherSpeeds.join(', ')}) are not kept: the sheet has one Speed box.`);

  /* ---- hit points --------------------------------------------------- */
  let maxHp;
  const hpModifiers = modifiers.filter((m) => !m._applied && !m._inactive && typeOf(m) === 'bonus' && (subtypeOf(m) === 'hit-points' || subtypeOf(m) === 'hit-points-per-level'));
  const hasOverrideHp = source.overrideHitPoints !== null && source.overrideHitPoints !== undefined && Number.isFinite(Number(source.overrideHitPoints));
  if (hasOverrideHp) {
    maxHp = Math.max(0, Math.round(num(source.overrideHitPoints, 0)));
    hpModifiers.forEach((m) => { m._applied = true; });
    addNote(`Maximum HP is the override value in the file (${maxHp}).`);
  } else {
    const baseHp = Math.max(0, Math.round(num(source.baseHitPoints, 0)));
    const bonusHp = Math.max(0, Math.round(num(source.bonusHitPoints, 0)));
    let flatHp = 0;
    let perLevelHp = 0;
    hpModifiers.forEach((m) => {
      const sub = subtypeOf(m);
      // A healing effect with dice (a potion, a staff) is not a bonus to the maximum.
      if (sub === 'hit-points' && isObject(m.dice)) return;
      const value = modValue(m);
      if (sub === 'hit-points') flatHp += value; else perLevelHp += value;
      m._applied = true;
    });
    const conMod = abilityMod(scores.con);
    maxHp = Math.max(0, Math.round(baseHp + bonusHp + conMod * totalLevel + flatHp + perLevelHp * totalLevel));
    const formula = [
      `${baseHp} base`,
      bonusHp ? `${bonusHp} bonus` : '',
      conMod ? `CON ${fmt(conMod)} × ${totalLevel}` : '',
      flatHp ? `(${fmt(flatHp)}) flat` : '',
      perLevelHp ? `(${fmt(perLevelHp)}) per level × ${totalLevel}` : '',
    ].filter(Boolean).join(' + ');
    addNote(`Maximum HP = ${formula} = ${maxHp}.`);
  }
  const removedHp = Math.max(0, Math.round(num(source.removedHitPoints, 0)));
  sheet.combat.maxHp = maxHp;
  sheet.combat.curHp = clamp(maxHp - removedHp, 0, maxHp);
  sheet.combat.tempHp = Math.max(0, Math.round(num(source.temporaryHitPoints, 0)));
  sheet.combat.hitDie = kept.hitDie;
  sheet.combat.hitDiceTotal = totalLevel;
  const spentHitDice = classes.reduce((sum, entry) => sum + Math.max(0, Math.round(num(entry.entry.hitDiceUsed, 0))), 0);
  sheet.combat.hitDiceUsed = clamp(spentHitDice, 0, totalLevel);
  const hitDieKinds = classes.map((entry) => entry.hitDie).filter((die, index, all) => all.indexOf(die) === index);
  if (hitDieKinds.length > 1) addNote(`Hit dice in the file are ${classes.map((entry) => `${entry.name} ${entry.hitDie}`).join(', ')}; the sheet keeps one Hit Die type (${kept.hitDie}).`);

  /* ---- attacks ------------------------------------------------------ */
  const prof = profBonus(totalLevel);
  let extraAttacks = 0;
  modifiers.forEach((m) => {
    if (m._applied || m._inactive) return;
    if (typeOf(m) === 'set' && subtypeOf(m) === 'extra-attacks' && modValue(m) > 0) {
      extraAttacks = Math.max(extraAttacks, Math.round(modValue(m)));
      m._applied = true;
    }
  });
  const attacksPerAction = clamp(1 + extraAttacks, 1, ATTACKS_PER_ACTION_MAX);
  const hasWeaponProf = (names, categories) => {
    for (const token of weaponProfTokens) {
      if (token === 'simple-weapons' && categories.some((category) => /\bsimple\b/.test(category))) return true;
      if (token === 'martial-weapons' && categories.some((category) => /\bmartial\b/.test(category))) return true;
      if (names.some((name) => ddbSlug(name) === token)) return true;
    }
    return false;
  };
  const attacks = [];
  const attackNames = new Set();
  records.filter((record) => record.equipped && record.isWeapon).forEach((record) => {
    const def = record.def;
    const typeName = String(def.type || '').trim();
    const baseName = String(typeName || record.name.replace(/,\s*\+\d+\s*$/, '').replace(/\s\+\d+\s*$/, '')).trim() || record.name;
    let magic = 0;
    modifiers.forEach((m) => {
      if (m._applied || m._inactive || m._group !== 'item' || !componentMatches(m, record)) return;
      if (typeOf(m) === 'bonus' && subtypeOf(m) === 'magic') {
        magic += Math.max(0, Math.round(modValue(m)));
        m._applied = true;
      }
    });
    const suffix = record.name.match(/,\s*\+(\d+)\s*$/) || record.name.match(/\s\+(\d+)\s*$/);
    if (!magic && suffix) magic = Math.round(num(suffix[1], 0));
    magic = clamp(magic, 0, 10);
    const attackName = magic > 0 ? `${baseName} +${magic}` : baseName;
    if (attackNames.has(attackName.toLowerCase())) return;
    attackNames.add(attackName.toLowerCase());
    const srdWeapon = weaponByKey.get(ddbWeaponKey(typeName)) || weaponByKey.get(ddbWeaponKey(baseName)) || null;
    const props = new Set((Array.isArray(def.properties) ? def.properties : [])
      .map((prop) => String(isObject(prop) ? prop.name : prop || '').toLowerCase()).filter(Boolean));
    if (srdWeapon && Array.isArray(srdWeapon.props)) srdWeapon.props.forEach((prop) => props.add(String(prop).toLowerCase()));
    const attackType = Math.round(num(def.attackType, 0));
    const strMod = abilityMod(scores.str);
    const dexModifier = abilityMod(scores.dex);
    let abilityKey = 'str';
    if (attackType === 2) abilityKey = 'dex';
    else if (props.has('finesse')) abilityKey = dexModifier > strMod ? 'dex' : 'str';
    const abilityModifier = abilityMod(scores[abilityKey]);
    let proficient = true;
    if (weaponProfTokens.size) {
      const categories = [String(def.category || '').toLowerCase(), String(srdWeapon && srdWeapon.category || '').toLowerCase()].filter(Boolean);
      const names = [typeName, baseName, srdWeapon && srdWeapon.name].filter(Boolean);
      const directMatch = [...weaponProfTokens].some((token) => token !== 'simple-weapons' && token !== 'martial-weapons'
        && names.some((name) => ddbSlug(name) === token));
      const hasGroup = weaponProfTokens.has('simple-weapons') || weaponProfTokens.has('martial-weapons');
      if (categories.length || directMatch) proficient = hasWeaponProf(names, categories);
      // Without SRD data a simple or martial weapon cannot be classified, so it
      // stays proficient rather than being marked untrained by mistake.
      else if (!hasGroup) proficient = false;
    }
    const damage = isObject(def.damage) ? def.damage : {};
    const diceString = String(damage.diceString || '').trim();
    const diceOnly = (diceString.match(/^\s*\d*d\d+/i) || [''])[0].replace(/\s+/g, '');
    let formula = diceOnly;
    if (!formula && num(damage.diceCount) > 0 && num(damage.diceValue) > 0) formula = `${Math.round(num(damage.diceCount))}d${Math.round(num(damage.diceValue))}`;
    if (!formula && num(def.fixedDamage, 0) > 0) formula = String(Math.round(num(def.fixedDamage, 0)));
    if (!formula) formula = '0';
    const damageType = String(def.damageType || (srdWeapon && srdWeapon.dtype) || '').trim().toLowerCase();
    const damageText = `${formula}${abilityModifier ? fmt(abilityModifier) : ''}${damageType ? ` ${damageType}` : ''}`;
    const row = {
      id: uid(),
      name: attackName,
      bonus: fmt(abilityModifier + (proficient ? prof : 0)),
      magic,
      damage: damageText,
    };
    if (!proficient) row.proficient = false;
    if (attacksPerAction > 1) row.count = attacksPerAction;
    if (srdWeapon) row.srd = String(srdWeapon.name);
    attacks.push(row);
  });
  sheet.attacks = attacks;

  /* ---- spellcasting: ability, slots, spells ------------------------- */
  const castingEntry = [kept, ...ordered.slice(1)].find((entry) => {
    const abilityId = Math.round(num(entry.entry.definition.spellCastingAbilityId, 0));
    return abilityId >= 1 && abilityId <= 6;
  });
  if (castingEntry) {
    const abilityId = Math.round(num(castingEntry.entry.definition.spellCastingAbilityId, 0));
    sheet.spellcasting.ability = ABILITIES[abilityId - 1].key;
  }
  const slotRows = (Array.isArray(source.spellSlots) ? source.spellSlots : []).filter(isObject);
  const slotAt = (level) => slotRows.find((row) => Math.round(num(row.level, 0)) === level) || null;
  const sourceSlotTotals = Array.from({ length: 9 }, (_, index) => Math.max(0, Math.round(num((slotAt(index + 1) || {}).available, 0))));
  const slotUsed = Array.from({ length: 9 }, (_, index) => Math.max(0, Math.round(num((slotAt(index + 1) || {}).used, 0))));
  const sourceHasSlots = sourceSlotTotals.some((count) => count > 0);
  let slotTotals = sourceSlotTotals;
  let slotsDerived = false;
  if (!sourceHasSlots) {
    const proposal = slotProposal(kept.name, kept.level, edition);
    slotTotals = proposal.slots.slice(0, 9);
    slotsDerived = slotTotals.some((count) => count > 0);
  }
  sheet.spellcasting.slots = Array.from({ length: 9 }, (_, index) => ({
    total: slotTotals[index],
    used: clamp(slotUsed[index], 0, slotTotals[index]),
  }));
  if (slotsDerived) {
    const spent = slotUsed.map((count, index) => (count > 0 && count <= slotTotals[index] ? `level ${index + 1}: ${count}` : '')).filter(Boolean);
    addNote(`Spell slots were not set in the file; the sheet uses the ${kept.name} ${kept.level} table (${slotSummary(slotTotals)}).${spent.length ? ` Spent slots from the file are kept (${spent.join(', ')}).` : ''}`);
  } else if (sourceHasSlots) {
    addNote(`Spell slot totals come from the file (${slotSummary(slotTotals)}).`);
  }
  // Pact Magic: a Warlock's own short-rest pool, separate from the slot table.
  const warlockClass = classes.find((entry) => entry.name.toLowerCase() === 'warlock');
  const pactRows = Array.isArray(source.pactMagic) ? source.pactMagic.filter(isObject)
    : isObject(source.pactMagic) ? [source.pactMagic] : [];
  const pactAvailable = pactRows.reduce((sum, row) => sum + Math.max(0, Math.round(num(row.available, 0))), 0);
  const pactUsedSource = pactRows.reduce((sum, row) => sum + Math.max(0, Math.round(num(row.used, 0))), 0);
  let pactTotal = 0;
  let pactDerived = false;
  if (pactAvailable > 0) {
    pactTotal = pactAvailable;
    addNote(`Pact Magic slots come from the file (${pactTotal}).`);
  } else if (warlockClass) {
    pactTotal = slotProposal('Warlock', warlockClass.level, edition).pact;
    pactDerived = pactTotal > 0;
    if (pactDerived) addNote(`Pact Magic slots were not set in the file; the Warlock ${warlockClass.level} table gives ${pactTotal}.`);
  }
  sheet.spellcasting.pact = { total: pactTotal, used: clamp(pactUsedSource, 0, pactTotal) };
  if ((slotsDerived || pactDerived) && classes.length === 1) {
    // Mark the derived totals as the class table's so a level-up keeps them in step.
    sheet.spellcasting.proposed = {
      className: kept.name,
      level: kept.level,
      ruleset: edition,
      slots: slotTotals.slice(0, 9),
      pact: pactTotal,
    };
  }

  const srdSpellNames = new Map();
  if (data && Array.isArray(data.spells)) {
    data.spells.forEach((spell) => {
      if (isObject(spell) && spell.name) srdSpellNames.set(String(spell.name).trim().toLowerCase(), String(spell.name));
    });
  }
  const spellRows = [];
  const spellById = new Map();
  const spellByDefKey = new Map();
  const spellByName = new Map();
  const addSpell = (raw, container) => {
    if (!isObject(raw)) return;
    const def = isObject(raw.definition) ? raw.definition : {};
    const name = String(def.name || raw.name || '').trim().slice(0, 80);
    if (!name) { addExtraUnmapped(`${container}[]`, 'Spell with no name'); return; }
    const level = clamp(Math.round(num(def.level, 0)), 0, 9);
    const prepared = raw.prepared === true || raw.alwaysPrepared === true;
    const idKey = def.id !== null && def.id !== undefined && def.id !== '' ? `id:${def.id}` : '';
    const defKey = String(def.definitionKey || '').trim();
    const nameKey = `${name.toLowerCase()}|${level}`;
    const existing = (idKey && spellById.get(idKey)) || (defKey && spellByDefKey.get(defKey)) || spellByName.get(nameKey) || null;
    if (existing) {
      if (prepared) existing.prepared = true;
      return;
    }
    const row = { id: uid(), name, level, prepared };
    const srdName = srdSpellNames.get(name.toLowerCase());
    if (srdName) {
      row.srd = srdName;
    } else {
      let text = ddbText(def.description || def.snippet || '');
      const higherBlocks = [];
      if (typeof def.atHigherLevels === 'string') higherBlocks.push(def.atHigherLevels);
      else if (isObject(def.atHigherLevels) && Array.isArray(def.atHigherLevels.higherLevelDefinitions)) {
        def.atHigherLevels.higherLevelDefinitions.forEach((higher) => {
          if (isObject(higher) && higher.description) higherBlocks.push(higher.description);
        });
      }
      const higher = ddbText(higherBlocks.join('\n'));
      if (higher) text = text ? `${text}\nAt higher levels: ${higher}` : `At higher levels: ${higher}`;
      text = text.slice(0, 3000);
      if (text) row.notes = text;
    }
    spellRows.push(row);
    if (idKey) spellById.set(idKey, row);
    if (defKey) spellByDefKey.set(defKey, row);
    spellByName.set(nameKey, row);
  };
  const classSpells = Array.isArray(source.classSpells) ? source.classSpells : [];
  classSpells.forEach((block) => {
    if (!isObject(block) || !Array.isArray(block.spells)) return;
    block.spells.forEach((spell) => addSpell(spell, 'classSpells[].spells'));
  });
  const spellGroups = isObject(source.spells) ? source.spells : {};
  ['class', 'race', 'background', 'item', 'feat'].forEach((group) => {
    const list = Array.isArray(spellGroups[group]) ? spellGroups[group] : [];
    list.forEach((spell) => addSpell(spell, `spells.${group}`));
  });
  spellRows.sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
  sheet.spellcasting.spells = spellRows;

  /* ---- features, feats, options and species traits ------------------ */
  const featureRows = [];
  const featureSeen = new Map();
  const addFeatureRow = (name, text, rank = 0) => {
    const clean = String(name || '').trim().slice(0, 80);
    if (!clean || DDB_FEATURE_SKIP.test(clean)) return;
    const description = ddbText(text).slice(0, 3000);
    const key = clean.toLowerCase();
    const existing = featureSeen.get(key);
    if (existing !== undefined) {
      // The same feature is often listed at several levels; keep the highest-level text.
      const row = featureRows[existing];
      if (rank >= (row._rank || 0)) {
        if (description) row.notes = description;
        row._rank = Math.max(rank, row._rank || 0);
      }
      return;
    }
    featureSeen.set(key, featureRows.length);
    featureRows.push({ id: uid(), name: clean, notes: description, _rank: rank });
  };
  const featureDefOf = (entry) => (isObject(entry) && isObject(entry.definition) ? entry.definition : (isObject(entry) ? entry : {}));
  const addClassFeatureList = (list) => {
    if (!Array.isArray(list)) return;
    list.forEach((entry) => {
      const def = featureDefOf(entry);
      if (def.hideInSheet === true) return;
      const required = Math.max(0, Math.round(num(def.requiredLevel, 0)));
      if (required > kept.level) return;
      addFeatureRow(def.name, def.description || def.snippet || '', required);
    });
  };
  addClassFeatureList(kept.entry.classFeatures);
  if (isObject(kept.entry.subclassDefinition)) addClassFeatureList(kept.entry.subclassDefinition.classFeatures);
  feats.forEach((feat) => {
    const def = isObject(feat.definition) ? feat.definition : feat;
    const name = String(def.name || '').trim();
    if (!name) return;
    if (/ability score improvements?$/i.test(name)) {
      addNote(`The feat "${name}" is already in the ability scores and is not repeated as a feature row.`);
      return;
    }
    addFeatureRow(name, def.description || def.snippet || '');
  });
  const classOptions = isObject(source.options) && Array.isArray(source.options.class) ? source.options.class : [];
  classOptions.forEach((option) => {
    if (!isObject(option) || !isObject(option.definition)) return;
    addFeatureRow(option.definition.name, option.definition.description || option.definition.snippet || '');
  });
  if (!srdRace) {
    const racialTraits = Array.isArray(race.racialTraits) ? race.racialTraits : [];
    racialTraits.forEach((trait) => {
      const def = isObject(trait) && isObject(trait.definition) ? trait.definition : (isObject(trait) ? trait : {});
      const name = String(def.name || '').trim();
      if (!name || /^ability score increase/i.test(name)) return;
      addFeatureRow(name, def.description || def.snippet || '');
    });
    if (raceName && racialTraits.length) {
      addNote(`${raceName} is not in the bundled SRD species list; its traits were added to Features.`);
    }
  } else if (Array.isArray(race.racialTraits) && race.racialTraits.length) {
    // The sheet prints the SRD traits for a known species; the file's own trait
    // text is not carried, so it is named in the report rather than dropped.
    addExtraUnmapped('race.racialTraits[]', `${raceName} trait text (the sheet shows the SRD species traits instead)`);
  }
  sheet.features = featureRows.map(({ _rank, ...row }) => row);

  /* ---- defenses and senses ------------------------------------------ */
  const senseText = ['darkvision', 'blindsight', 'tremorsense', 'truesight']
    .filter((key) => senseValues[key])
    .map((key) => {
      const entry = senseValues[key];
      const value = Math.round(entry.base + entry.bonus);
      return value > 0 ? `${entry.name} ${value} ft` : '';
    })
    .filter(Boolean);
  sheet.defenses = {
    resistances: resistances.join(', '),
    immunities: immunities.join(', '),
    vulnerabilities: vulnerabilities.join(', '),
    conditions: conditionImmunities.join(', '),
    senses: senseText.join(', '),
  };

  /* ---- everything left over ---------------------------------------- */
  modifiers.forEach((m) => {
    if (m._applied || m._inactive) return;
    // A subclass marker only records which subclass was picked; the name is on the sheet.
    if (typeOf(m) === 'set' && subtypeOf(m) === 'subclass') { m._applied = true; return; }
    noteUnapplied(m, m._group);
  });
  const unmapped = ddbUnmappedEntries(source, extraUnmapped);
  const modifiersNotApplied = [...notApplied.values()]
    .sort((a, b) => a.group.localeCompare(b.group) || a.label.localeCompare(b.label) || a.reason.localeCompare(b.reason));

  /* ---- normalize and report ---------------------------------------- */
  const finalSheet = normalize(mergeDefaults(defaultState(), sheet));
  const abilitySnapshot = {};
  ABILITIES.forEach((ability) => { abilitySnapshot[ability.key] = finalSheet.abilities[ability.key]; });
  const report = {
    fileName: String(options.fileName || ''),
    edition,
    editionLabel: RULESETS[edition].label,
    editionReason: editionInfo.reason,
    notes,
    modifiersNotApplied,
    modifiersNotAppliedTotal: modifiersNotApplied.reduce((sum, entry) => sum + entry.count, 0),
    unmapped,
    unmappedTotal: unmapped.reduce((sum, entry) => sum + entry.count, 0),
    summary: {
      name: finalSheet.meta.name || '',
      className: finalSheet.meta.className,
      level: finalSheet.meta.level,
      subclass: finalSheet.meta.subclass,
      species: finalSheet.meta.race,
      speciesChoice: finalSheet.meta.speciesChoice,
      background: finalSheet.meta.background,
      alignment: finalSheet.meta.alignment,
      xp: finalSheet.meta.xp,
      abilities: abilitySnapshot,
      saves: ABILITIES.filter((ability) => finalSheet.saveProfs[ability.key]).map((ability) => ability.short),
      skills: SKILLS.filter((skill) => finalSheet.skillProfs[skill.key] > 0).map((skill) => `${skill.label}${finalSheet.skillProfs[skill.key] > 1 ? ' (expertise)' : ''}`),
      maxHp: finalSheet.combat.maxHp,
      curHp: finalSheet.combat.curHp,
      tempHp: finalSheet.combat.tempHp,
      ac: finalSheet.combat.ac,
      acParts: { ...finalSheet.combat.acParts },
      speed: finalSheet.combat.speed,
      hitDie: finalSheet.combat.hitDie,
      hitDiceTotal: finalSheet.combat.hitDiceTotal,
      hitDiceUsed: finalSheet.combat.hitDiceUsed,
      attacks: finalSheet.attacks.map((attack) => attack.name),
      spells: finalSheet.spellcasting.spells.length,
      features: finalSheet.features.length,
      inventory: finalSheet.inventory.length,
      slots: finalSheet.spellcasting.slots.map((slot) => slot.total),
      pact: finalSheet.spellcasting.pact.total,
    },
  };
  return { sheet: finalSheet, report };
}

/* ------------------------------------------------------------------ */
/* Import result panel                                                */
/* ------------------------------------------------------------------ */

const importResultOverlay = document.createElement('div');
importResultOverlay.className = 'history-overlay import-result-overlay';
importResultOverlay.hidden = true;
document.body.append(importResultOverlay);

/** The result panel: what reached the sheet, what did not and why. */
function importResultPanelHtml(report) {
  if (!isObject(report)) return '';
  const summary = isObject(report.summary) ? report.summary : {};
  const notes = Array.isArray(report.notes) ? report.notes : [];
  const modifiers = Array.isArray(report.modifiersNotApplied) ? report.modifiersNotApplied : [];
  const unmapped = Array.isArray(report.unmapped) ? report.unmapped : [];
  const abilities = isObject(summary.abilities) ? summary.abilities : {};
  const abilityLine = ABILITIES.map((ability) => `${ability.short} ${num(abilities[ability.key], 10)}`).join(' · ');
  const parts = isObject(summary.acParts) ? summary.acParts : null;
  const acLine = parts
    ? `${num(summary.ac)} (armor ${num(parts.armor)} + shield ${num(parts.shield)} + Dex ${num(parts.dex)} + other ${num(parts.other)})`
    : String(num(summary.ac));
  const slotTotals = Array.isArray(summary.slots) ? summary.slots : [];
  const slotLine = slotTotals.map((count, index) => (num(count) > 0 ? `${index + 1}:${num(count)}` : '')).filter(Boolean).join(' ');
  const rows = [
    ['Character', summary.name || '—'],
    ['Class and level', `${summary.className || '—'} ${num(summary.level, 1)}${summary.subclass ? ` · ${summary.subclass}` : ''}`],
    ['Species', `${summary.species || '—'}${summary.speciesChoice ? ` · ${summary.speciesChoice}` : ''}`],
    ['Background', summary.background || '—'],
    ['Alignment', summary.alignment || '—'],
    ['Experience', String(num(summary.xp))],
    ['Ability scores', abilityLine],
    ['Saving throws', (Array.isArray(summary.saves) ? summary.saves : []).join(', ') || '—'],
    ['Skills', (Array.isArray(summary.skills) ? summary.skills : []).join(', ') || '—'],
    ['Hit points', `${num(summary.curHp)} / ${num(summary.maxHp)}${num(summary.tempHp) ? ` (+${num(summary.tempHp)} temp)` : ''}`],
    ['Hit dice', `${num(summary.hitDiceTotal)}${summary.hitDie || ''} · ${num(summary.hitDiceUsed)} spent`],
    ['Armor Class', acLine],
    ['Speed', `${num(summary.speed, 30)} ft`],
    ['Attacks', (Array.isArray(summary.attacks) ? summary.attacks : []).join(', ') || '—'],
    ['Spells', `${num(summary.spells)}${slotLine ? ` · slots ${slotLine}` : ''}${num(summary.pact) ? ` · Pact ${num(summary.pact)}` : ''}`],
    ['Features', String(num(summary.features))],
    ['Inventory', `${num(summary.inventory)} items`],
  ];
  const modifierList = modifiers.length
    ? `<ul class="import-result-list">${modifiers.map((item) => `<li><code>${esc(item.group)}</code> ${esc(item.label)}${item.count > 1 ? ` ×${item.count}` : ''}${item.reason ? ` — ${esc(item.reason)}` : ''}</li>`).join('')}</ul>`
    : '<p class="hint">Every modifier in the file was applied or noted above.</p>';
  const unmappedList = unmapped.length
    ? `<ul class="import-result-list import-result-unmapped">${unmapped.map((item) => `<li><code>${esc(item.path)}</code>${item.label ? ` — ${esc(item.label)}` : ''}${item.count > 1 ? ` ×${item.count}` : ''}</li>`).join('')}</ul>`
    : '<p class="hint">Nothing was left out.</p>';
  return `
    <div class="history-panel import-result-panel" role="dialog" aria-modal="true" aria-labelledby="import-result-title">
      <div class="history-head">
        <div>
          <h2 id="import-result-title">Imported from D&amp;D Beyond</h2>
          <p class="hint">${esc(report.fileName || 'character file')} · ${esc(report.editionLabel || report.edition || '')}: ${esc(report.editionReason || '')}</p>
        </div>
        <button type="button" class="icon-btn" data-import-result-action="close" aria-label="Close import result">×</button>
      </div>
      ${notes.length ? `<section class="import-result-section" aria-label="Import notes">
        <h3>How fields were read</h3>
        <ul class="import-result-notes">${notes.map((note) => `<li>${esc(note)}</li>`).join('')}</ul>
      </section>` : ''}
      <section class="import-result-section" aria-label="Fields mapped">
        <h3>On the sheet</h3>
        <dl class="import-result-grid">${rows.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>
      </section>
      <section class="import-result-section" aria-label="Modifiers not carried">
        <h3>Modifiers not carried${modifiers.length ? ` (${report.modifiersNotAppliedTotal || modifiers.length})` : ''}</h3>
        ${modifierList}
      </section>
      <section class="import-result-section" aria-label="Fields not mapped">
        <h3>Fields not mapped${unmapped.length ? ` (${unmapped.length})` : ''}</h3>
        ${unmappedList}
      </section>
      <div class="import-result-actions">
        <button type="button" class="btn" data-import-result-action="close">Close</button>
      </div>
    </div>`;
}

function openImportResult(report) {
  importResultOverlay.innerHTML = importResultPanelHtml(report);
  importResultOverlay.hidden = false;
  document.body.style.overflow = 'hidden';
  const close = importResultOverlay.querySelector('[data-import-result-action="close"]');
  if (close) close.focus();
}

function closeImportResult() {
  if (importResultOverlay.hidden) return;
  importResultOverlay.hidden = true;
  document.body.style.overflow = '';
}

importResultOverlay.addEventListener('click', (event) => {
  if (event.target.closest('[data-import-result-action="close"]') || event.target === importResultOverlay) closeImportResult();
});

/** Read one D&D Beyond file into a new sheet and open its report. */
async function importDdbFile(parsed, fileName) {
  const character = ddbCharacterData(parsed);
  if (!character) return false;
  const edition = ddbDetectEdition(character).edition;
  await loadSrdData(edition).catch(() => {});
  const data = (window.SRD && window.SRD[edition]) || null;
  const { sheet: imported, report } = ddbToSheet(character, { data, fileName });
  const who = imported.meta.name || fileName;
  adoptSavedCharacter();
  const confirmed = hasCharacter
    ? window.confirm(`Import ${who} from D&D Beyond? Your current sheet is kept under History.`)
    : window.confirm(`Import ${who} from D&D Beyond?`);
  if (!confirmed) return false;
  if (hasCharacter) pushRestorePoint('Before import', state);
  lastEditAt = Date.now();
  state = imported;
  clearUndo();
  hasCharacter = true;
  startPrompt = false;
  commit();
  toast('D&D Beyond character imported', `${report.unmapped.length} field${report.unmapped.length === 1 ? '' : 's'} not mapped · ${report.modifiersNotApplied.length} modifier${report.modifiersNotApplied.length === 1 ? '' : 's'} not carried`);
  openImportResult(report);
  return true;
}

/* ------------------------------------------------------------------ */
/* Building ability scores                                            */
/* ------------------------------------------------------------------ */

const POINT_BUY_TOTAL = 27;
const POINT_BUY_MIN = 8;
const POINT_BUY_MAX = 15;
const POINT_BUY_COSTS = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8];

const BUILD_METHODS = [
  { id: 'pointbuy', label: 'Point buy' },
  { id: 'array', label: 'Standard array' },
  { id: 'manual', label: 'Manual' },
];

const buildOverlay = document.createElement('div');
buildOverlay.className = 'history-overlay build-overlay';
buildOverlay.hidden = true;
document.body.append(buildOverlay);

let buildDraft = null;
let buildFocus = '';

/** Point-buy cost of one score, or undefined when it is outside 8–15. */
function pointBuyCost(score) {
  const value = Number(score);
  if (!Number.isInteger(value) || value < POINT_BUY_MIN || value > POINT_BUY_MAX) return undefined;
  return POINT_BUY_COSTS[value];
}

/** Points spent across a set of scores; scores outside the range count for nothing. */
function pointBuySpent(scores) {
  return (scores || []).reduce((total, score) => total + (pointBuyCost(score) || 0), 0);
}

/** Six scores, each 8–15, adding up to no more than the point-buy budget. */
function pointBuyValid(scores) {
  const list = scores || [];
  if (list.length !== ABILITIES.length) return false;
  if (list.some((score) => pointBuyCost(score) === undefined)) return false;
  return pointBuySpent(list) <= POINT_BUY_TOTAL;
}

/** Six scores that use each standard-array value exactly once. */
function standardArrayValid(scores) {
  const list = (scores || []).map((score) => Number(score)).sort((a, b) => a - b);
  const wanted = [...STANDARD_ARRAY].sort((a, b) => a - b);
  return list.length === wanted.length && list.every((score, index) => score === wanted[index]);
}

/** Scores in ability order, so the helpers do not care how the sheet keys them. */
function abilityScoreList(scores) {
  return ABILITIES.map((ability) => Number(scores && scores[ability.key]));
}

/** Gives the array's best values to the abilities that already rank highest. */
function standardArrayFor(scores) {
  const ranked = ABILITIES
    .map((ability, index) => ({ key: ability.key, index, score: num(scores && scores[ability.key]) }))
    .sort((a, b) => b.score - a.score || a.index - b.index);
  const draft = {};
  ranked.forEach((entry, rank) => {
    draft[entry.key] = STANDARD_ARRAY[rank];
  });
  return draft;
}

/** Draft scores as numbers for the validators. */
function buildDraftScores(draft) {
  return ABILITIES.map((ability) => num(draft && draft.scores ? draft.scores[ability.key] : 0));
}

function buildValid(draft) {
  if (!draft) return false;
  if (draft.method === 'array') return standardArrayValid(buildDraftScores(draft));
  if (draft.method === 'manual') {
    return ABILITIES.every((ability) => {
      const score = draft.scores[ability.key];
      return Number.isInteger(score) && score >= 1 && score <= 30;
    });
  }
  return pointBuyValid(buildDraftScores(draft));
}

function buildOverBudget(draft) {
  return Boolean(draft) && draft.method === 'pointbuy' && pointBuySpent(buildDraftScores(draft)) > POINT_BUY_TOTAL;
}

function buildSummary(draft) {
  const scores = buildDraftScores(draft);
  if (draft.method === 'array') {
    return standardArrayValid(scores)
      ? '15, 14, 13, 12, 10, 8 — all six assigned.'
      : '15, 14, 13, 12, 10, 8 — assign every value once.';
  }
  if (draft.method === 'manual') return 'Any whole number from 1 to 30 — no budget is checked.';
  const spent = pointBuySpent(scores);
  return spent > POINT_BUY_TOTAL
    ? `${spent} of ${POINT_BUY_TOTAL} points · ${spent - POINT_BUY_TOTAL} over`
    : `${spent} of ${POINT_BUY_TOTAL} points · ${POINT_BUY_TOTAL - spent} left`;
}

function buildError(draft) {
  if (draft.method === 'array') return 'Assign all six values from the array before applying.';
  if (draft.method === 'manual') return 'Every score must be a whole number from 1 to 30.';
  const spent = pointBuySpent(buildDraftScores(draft));
  if (spent > POINT_BUY_TOTAL) return `That is ${spent - POINT_BUY_TOTAL} points over the ${POINT_BUY_TOTAL}-point budget.`;
  return 'Point buy allows scores from 8 to 15.';
}

/** Prefill a draft from the sheet, keeping the character's shape where the rules allow. */
function buildDraftFor(method, abilities) {
  if (method === 'array') return standardArrayFor(abilities);
  const draft = {};
  ABILITIES.forEach((ability) => {
    const value = clamp(Math.round(num(abilities && abilities[ability.key], 10)), 1, 30);
    draft[ability.key] = method === 'manual' ? value : clamp(value, POINT_BUY_MIN, POINT_BUY_MAX);
  });
  return draft;
}

function buildRow(ability, draft) {
  const score = draft.scores[ability.key];
  let controls = '';
  if (draft.method === 'pointbuy') {
    const value = num(score);
    const cost = pointBuyCost(value);
    const left = POINT_BUY_TOTAL - pointBuySpent(buildDraftScores(draft));
    const canRaise = value < POINT_BUY_MAX && (pointBuyCost(value + 1) - cost) <= left;
    controls = `
      <div class="build-steps">
        <button type="button" class="build-step" data-build-action="step" data-ability="${ability.key}" data-delta="-1"
          ${value <= POINT_BUY_MIN ? 'disabled' : ''} aria-label="Lower ${ability.label}">−</button>
        <span class="build-value">${value}</span>
        <button type="button" class="build-step" data-build-action="step" data-ability="${ability.key}" data-delta="1"
          ${canRaise ? '' : 'disabled'} aria-label="Raise ${ability.label}">+</button>
        <span class="build-cost">${cost} pt${cost === 1 ? '' : 's'}</span>
      </div>`;
  } else if (draft.method === 'array') {
    const used = ABILITIES
      .filter((other) => other.key !== ability.key)
      .map((other) => num(draft.scores[other.key]));
    controls = `
      <select data-build-ability="${ability.key}" aria-label="${ability.label} array value">
        <option value="" ${score === '' ? 'selected' : ''}>—</option>
        ${STANDARD_ARRAY.map((value) => `<option value="${value}" ${num(score) === value ? 'selected' : ''} ${used.includes(value) ? 'disabled' : ''}>${value}</option>`).join('')}
      </select>`;
  } else {
    controls = `<input type="number" min="1" max="30" step="1" data-build-ability="${ability.key}"
      value="${esc(score)}" aria-label="${ability.label} score">`;
  }
  return `
    <div class="build-row">
      <span class="build-label">${ability.label}<small>${ability.short}</small></span>
      ${controls}
      <span class="build-mod" data-build-mod="${ability.key}">${fmt(abilityMod(num(score)))}</span>
    </div>`;
}

function renderBuild() {
  if (!buildDraft) {
    buildOverlay.innerHTML = '';
    return;
  }
  const valid = buildValid(buildDraft);
  buildOverlay.innerHTML = `
    <div class="history-panel build-panel" role="dialog" aria-modal="true" aria-labelledby="build-title">
      <div class="history-head">
        <div>
          <h2 id="build-title">Build ability scores</h2>
          <p class="hint">Point buy or the standard array. Saving throws, skills and everything else on the sheet stay as they are.</p>
        </div>
        <button type="button" class="icon-btn" data-build-action="close" aria-label="Close ability builder">×</button>
      </div>
      <div class="build-body">
        <div class="build-methods" role="group" aria-label="Score generation method">
          ${BUILD_METHODS.map((method) => `
            <button type="button" class="chip ${buildDraft.method === method.id ? 'active' : ''}"
              data-build-action="method" data-method="${method.id}"
              aria-pressed="${buildDraft.method === method.id}">${method.label}</button>`).join('')}
        </div>
        <p class="hint build-summary ${buildOverBudget(buildDraft) ? 'is-over' : ''}" id="build-summary">${esc(buildSummary(buildDraft))}</p>
        <div class="build-rows">${ABILITIES.map((ability) => buildRow(ability, buildDraft)).join('')}</div>
        <p class="hint" id="build-error">${valid ? '' : esc(buildError(buildDraft))}</p>
        <p class="hint">Racial or background bonuses are not added for you — type them over a score afterwards.</p>
      </div>
      <div class="levelup-foot">
        <button type="button" class="btn small" data-build-action="close">Cancel</button>
        <button type="button" class="btn primary" data-build-action="apply" ${valid ? '' : 'disabled'}>Apply scores</button>
      </div>
    </div>`;
  if (buildFocus) {
    const target = buildOverlay.querySelector(buildFocus);
    if (target) target.focus();
  }
}

function updateBuildStatus() {
  if (!buildDraft) return;
  const valid = buildValid(buildDraft);
  const summary = buildOverlay.querySelector('#build-summary');
  if (summary) {
    summary.textContent = buildSummary(buildDraft);
    summary.classList.toggle('is-over', buildOverBudget(buildDraft));
  }
  const error = buildOverlay.querySelector('#build-error');
  if (error) error.textContent = valid ? '' : buildError(buildDraft);
  const apply = buildOverlay.querySelector('[data-build-action="apply"]');
  if (apply) apply.disabled = !valid;
}

function switchBuildMethod(method) {
  if (!buildDraft || buildDraft.method === method) return;
  if (!BUILD_METHODS.some((entry) => entry.id === method)) return;
  buildDraft.method = method;
  buildDraft.scores = buildDraftFor(method, buildDraft.scores);
  buildFocus = `[data-build-action="method"][data-method="${method}"]`;
  renderBuild();
}

function openBuild() {
  const scores = abilityScoreList(state.abilities);
  const method = standardArrayValid(scores) ? 'array' : 'pointbuy';
  buildDraft = { method, scores: buildDraftFor(method, state.abilities) };
  buildFocus = '[data-build-action="method"][data-method="' + method + '"]';
  renderBuild();
  buildOverlay.hidden = false;
  document.body.style.overflow = 'hidden';
}

function closeBuild() {
  if (buildOverlay.hidden) return;
  buildOverlay.hidden = true;
  document.body.style.overflow = '';
  buildDraft = null;
  buildFocus = '';
  const trigger = document.querySelector('[data-action="build-abilities"]');
  if (trigger) trigger.focus();
}

function applyBuild() {
  if (!buildDraft || !buildValid(buildDraft)) return;
  const scores = buildDraftScores(buildDraft);
  pushRestorePoint('Before ability build', state);
  lastEditAt = Date.now();
  const previousRolls = { scores: { ...state.abilities }, level: state.meta.level };
  ABILITIES.forEach((ability, index) => {
    state.abilities[ability.key] = scores[index];
  });
  state.attacks = syncedAttacks(state.attacks, previousRolls,
    { scores: state.abilities, level: state.meta.level }, sheetWeapons());
  commit();
  closeBuild();
  toast('Ability scores built', ABILITIES.map((ability, index) => `${ability.short} ${scores[index]}`).join(' · '));
}

buildOverlay.addEventListener('click', (event) => {
  const action = event.target.closest('[data-build-action]');
  if (!action) {
    if (event.target === buildOverlay) closeBuild();
    return;
  }
  const kind = action.dataset.buildAction;
  if (kind === 'close') closeBuild();
  else if (kind === 'apply') applyBuild();
  else if (kind === 'method') switchBuildMethod(action.dataset.method);
  else if (kind === 'step' && buildDraft && buildDraft.method === 'pointbuy') {
    const ability = action.dataset.ability;
    const delta = num(action.dataset.delta);
    const next = clamp(num(buildDraft.scores[ability]) + delta, POINT_BUY_MIN, POINT_BUY_MAX);
    buildDraft.scores[ability] = next;
    buildFocus = `[data-build-action="step"][data-ability="${ability}"][data-delta="${delta}"]`;
    renderBuild();
  }
});

buildOverlay.addEventListener('change', (event) => {
  const field = event.target.closest('[data-build-ability]');
  if (!field || !buildDraft) return;
  const ability = field.dataset.buildAbility;
  if (buildDraft.method === 'array') {
    buildDraft.scores[ability] = field.value === '' ? '' : num(field.value);
    buildFocus = `[data-build-ability="${ability}"]`;
    renderBuild();
  } else if (buildDraft.method === 'manual') {
    buildDraft.scores[ability] = field.value === '' ? '' : num(field.value);
    const mod = buildOverlay.querySelector(`[data-build-mod="${ability}"]`);
    if (mod) mod.textContent = fmt(abilityMod(num(buildDraft.scores[ability])));
    updateBuildStatus();
  }
});

buildOverlay.addEventListener('input', (event) => {
  const field = event.target.closest('[data-build-ability]');
  if (!field || !buildDraft || buildDraft.method !== 'manual') return;
  const ability = field.dataset.buildAbility;
  buildDraft.scores[ability] = field.value === '' ? '' : num(field.value);
  const mod = buildOverlay.querySelector(`[data-build-mod="${ability}"]`);
  if (mod) mod.textContent = fmt(abilityMod(num(buildDraft.scores[ability])));
  updateBuildStatus();
});

/* ------------------------------------------------------------------ */
/* Character builder                                                  */
/* ------------------------------------------------------------------ */

/**
 * The class facts a builder needs that the bundled SRD data does not carry:
 * hit die, saving-throw proficiencies and the class skill list. All of it is
 * SRD rules data, and it is identical in the 2014 and 2024 editions.
 */
/* ------------------------------------------------------------------ */
/* Spell slot progression                                             */
/* ------------------------------------------------------------------ */

/* One row per character level, listing slots for spell levels 1–9 and stopping
   early where the rest are zero. Full casters share one table in both editions;
   half casters open at level 2 in 2014 and level 1 in 2024, so their tables are
   the same progression one level apart. */
const SLOT_TABLES = {
  full: [
    [2], [3], [4, 2], [4, 3], [4, 3, 2], [4, 3, 3], [4, 3, 3, 1], [4, 3, 3, 2], [4, 3, 3, 3, 1],
    [4, 3, 3, 3, 2], [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1],
    [4, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1, 1], [4, 3, 3, 3, 3, 1, 1, 1, 1],
    [4, 3, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 3, 2, 2, 1, 1],
  ],
  half: [
    [], [2], [3], [3], [4, 2], [4, 2], [4, 3], [4, 3], [4, 3, 2],
    [4, 3, 2], [4, 3, 3], [4, 3, 3], [4, 3, 3, 1], [4, 3, 3, 1], [4, 3, 3, 2],
    [4, 3, 3, 2], [4, 3, 3, 3, 1], [4, 3, 3, 3, 1], [4, 3, 3, 3, 2], [4, 3, 3, 3, 2],
  ],
  half2024: [
    [2], [2], [3], [3], [4, 2], [4, 2], [4, 3], [4, 3], [4, 3, 2],
    [4, 3, 2], [4, 3, 3], [4, 3, 3], [4, 3, 3, 1], [4, 3, 3, 1], [4, 3, 3, 2],
    [4, 3, 3, 2], [4, 3, 3, 3, 1], [4, 3, 3, 3, 1], [4, 3, 3, 3, 2], [4, 3, 3, 3, 2],
  ],
};

/* Warlock Pact Magic: few slots, all of one level, back on a short rest. */
const PACT_SLOT_COUNTS = [1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4];

const CLASS_CASTER = {
  Bard: 'full', Cleric: 'full', Druid: 'full', Sorcerer: 'full', Wizard: 'full',
  Paladin: 'half', Ranger: 'half', Warlock: 'pact',
};

/* The level SRD 5.1 grants each class its subclass; 2024 grants every class one at 3rd. */
const SUBCLASS_LEVEL_2014 = {
  Barbarian: 3, Bard: 3, Cleric: 1, Druid: 2, Fighter: 3, Monk: 3,
  Paladin: 3, Ranger: 3, Rogue: 3, Sorcerer: 1, Warlock: 1, Wizard: 2,
};

function subclassLevel(className, ruleset) {
  if (String(ruleset) === '2024') return 3;
  const wanted = String(className || '').trim().toLowerCase();
  const found = Object.keys(SUBCLASS_LEVEL_2014).find((name) => name.toLowerCase() === wanted);
  return found ? SUBCLASS_LEVEL_2014[found] : 3;
}

/** 1st, 2nd, 3rd … for the level a class names its subclass. */
function ordinal(value) {
  const n = Math.round(num(value));
  const tens = n % 100;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  return `${n}${suffix}`;
}

/*
 * Whether the sheet's level has reached the subclass its class grants. The
 * picker waits until then — a 5.1 fighter has no Champion at 1st — while the
 * three 5.1 classes that choose at 1st (cleric, sorcerer, warlock) stay open
 * from the first level, and every 5.2.1 class waits for 3rd.
 */
function subclassTiming(className, level, ruleset) {
  const at = subclassLevel(className, ruleset);
  const here = clamp(num(level, 1), 1, 20);
  const name = String(className || '').trim() || 'This class';
  return {
    at,
    level: here,
    ready: here >= at,
    note: here >= at ? '' : `${name} chooses its subclass at ${ordinal(at)} level.`,
  };
}

/*
 * Weapon Mastery (2024). Five classes choose a number of weapons whose mastery
 * properties they can use; only the barbarian and fighter print further
 * increases on their class tables.
 */
const WEAPON_MASTERY = {
  Barbarian: [[1, 2], [4, 3], [10, 4]],
  Fighter: [[1, 3], [4, 4], [10, 5], [16, 6]],
  Paladin: [[1, 2]],
  Ranger: [[1, 2]],
  Rogue: [[1, 2]],
};

/** How many weapons a class and level master in 2024; 0 in 2014 or for another class. */
function masteryAllowance(className, level, ruleset) {
  if (String(ruleset) !== '2024') return 0;
  const wanted = String(className || '').trim().toLowerCase();
  const found = Object.keys(WEAPON_MASTERY).find((name) => name.toLowerCase() === wanted);
  if (!found) return 0;
  let count = 0;
  WEAPON_MASTERY[found].forEach(([at, amount]) => {
    if (num(level) >= at) count = amount;
  });
  return count;
}

function masteredCount(attacks) {
  return (attacks || []).filter((attack) => attack && attack.mastered === true).length;
}

function casterTable(className) {
  const wanted = String(className || '').trim().toLowerCase();
  if (!wanted) return null;
  const found = Object.keys(CLASS_CASTER).find((name) => name.toLowerCase() === wanted);
  return found ? CLASS_CASTER[found] : null;
}

/** The slot totals and Pact count a class and level call for in an edition. */
function slotProposal(className, level, ruleset) {
  const levelIndex = clamp(Math.round(num(level, 1)), 1, 20) - 1;
  const edition = String(ruleset) === '2024' ? '2024' : '2014';
  const table = casterTable(className);
  const proposal = {
    className: String(className || ''),
    level: levelIndex + 1,
    ruleset: edition,
    slots: Array.from({ length: 9 }, () => 0),
    pact: 0,
  };
  if (table === 'pact') {
    proposal.pact = PACT_SLOT_COUNTS[levelIndex];
    return proposal;
  }
  if (!table) return proposal;
  const rows = table === 'half' && edition === '2024' ? SLOT_TABLES.half2024 : SLOT_TABLES[table];
  (rows[levelIndex] || []).forEach((count, index) => {
    proposal.slots[index] = count;
  });
  return proposal;
}

/** "4 / 3 / 2" for either the sheet's slot objects or a proposal's numbers. */
function slotSummary(slots) {
  const totals = (slots || []).map((slot) => Math.max(0, num(isObject(slot) ? slot.total : slot)));
  while (totals.length && !totals[totals.length - 1]) totals.pop();
  return totals.join(' / ');
}

/*
 * Spells known and prepared: how many the class table allows at each character
 * level. In 2014 four classes know a fixed list (Bard, Ranger, Sorcerer,
 * Warlock) and four prepare a number the text gives as a formula — Cleric,
 * Druid and Wizard take the spellcasting modifier plus the whole level, Paladin
 * takes it plus half the level, rounded down, and all four prepare at least one.
 * In 2024 every caster prepares a count printed in its class table, so no
 * ability modifier enters the sum. Cantrips are a separate allowance in both
 * printings, and share the same progression, which is why one map serves both.
 */
const SPELL_CANTRIPS = {
  Bard: [2, 2, 2, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4],
  Cleric: [3, 3, 3, 4, 4, 4, 4, 4, 4, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5],
  Druid: [2, 2, 2, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4],
  Sorcerer: [4, 4, 4, 5, 5, 5, 5, 5, 5, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6],
  Warlock: [2, 2, 2, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4],
  Wizard: [3, 3, 3, 4, 4, 4, 4, 4, 4, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5],
};

const SPELL_LIMITS = {
  '2014': {
    Bard: { kind: 'known', list: [4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 15, 15, 16, 18, 19, 19, 20, 22, 22, 22], cantrips: SPELL_CANTRIPS.Bard },
    Cleric: { kind: 'prepared', formula: 'level', cantrips: SPELL_CANTRIPS.Cleric },
    Druid: { kind: 'prepared', formula: 'level', cantrips: SPELL_CANTRIPS.Druid },
    Paladin: { kind: 'prepared', formula: 'half' },
    Ranger: { kind: 'known', list: [0, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11] },
    Sorcerer: { kind: 'known', list: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 12, 13, 13, 14, 14, 15, 15, 15, 15], cantrips: SPELL_CANTRIPS.Sorcerer },
    Warlock: { kind: 'known', list: [2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 11, 11, 12, 12, 13, 13, 14, 14, 15, 15], cantrips: SPELL_CANTRIPS.Warlock },
    Wizard: { kind: 'prepared', formula: 'level', cantrips: SPELL_CANTRIPS.Wizard },
  },
  '2024': {
    Bard: { kind: 'prepared', list: [4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 17, 18, 18, 19, 20, 21, 22], cantrips: SPELL_CANTRIPS.Bard },
    Cleric: { kind: 'prepared', list: [4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 17, 18, 18, 19, 20, 21, 22], cantrips: SPELL_CANTRIPS.Cleric },
    Druid: { kind: 'prepared', list: [4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 17, 18, 18, 19, 20, 21, 22], cantrips: SPELL_CANTRIPS.Druid },
    Paladin: { kind: 'prepared', list: [2, 3, 4, 5, 6, 6, 7, 7, 9, 9, 10, 10, 11, 11, 12, 12, 14, 14, 15, 15] },
    Ranger: { kind: 'prepared', list: [2, 3, 4, 5, 6, 6, 7, 7, 9, 9, 10, 10, 11, 11, 12, 12, 14, 14, 15, 15] },
    Sorcerer: { kind: 'prepared', list: [2, 4, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 17, 18, 18, 19, 20, 21, 22], cantrips: SPELL_CANTRIPS.Sorcerer },
    Warlock: { kind: 'prepared', list: [2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 11, 11, 12, 12, 13, 13, 14, 14, 15, 15], cantrips: SPELL_CANTRIPS.Warlock },
    Wizard: { kind: 'prepared', list: [4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 18, 19, 21, 22, 23, 24, 25], cantrips: SPELL_CANTRIPS.Wizard },
  },
};

/**
 * How many level 1+ spells and cantrips a class and level allow, or null when
 * the class is not one the SRD gives a spell list. `abilityModifier` only
 * matters in 2014, where four classes read their allowance from it.
 */
function spellLimit(className, level, ruleset, abilityModifier) {
  const edition = String(ruleset) === '2024' ? '2024' : '2014';
  const table = SPELL_LIMITS[edition];
  const wanted = String(className || '').trim().toLowerCase();
  const found = wanted && Object.keys(table).find((name) => name.toLowerCase() === wanted);
  if (!found) return null;
  const row = table[found];
  const levelIndex = clamp(Math.round(num(level, 1)), 1, 20) - 1;
  // A 2014 paladin has no Spellcasting feature before 2nd level, so the class
  // table gives it no allowance yet.
  if (edition === '2014' && found === 'Paladin' && levelIndex === 0) {
    return { kind: row.kind, max: 0, cantrips: 0 };
  }
  const cantrips = row.cantrips ? Math.max(0, num(row.cantrips[levelIndex])) : 0;
  let max;
  if (row.list) {
    max = Math.max(0, num(row.list[levelIndex]));
  } else {
    const base = row.formula === 'half' ? Math.floor((levelIndex + 1) / 2) : levelIndex + 1;
    max = Math.max(1, base + Math.round(num(abilityModifier)));
  }
  return { kind: row.kind, max, cantrips };
}

/** Pact Magic slots are all one level: 1st at 1-2, then one higher every other level, capped at 5th. */
function pactSlotLevel(level) {
  const value = clamp(Math.round(num(level, 1)), 1, 20);
  if (value >= 9) return 5;
  if (value >= 7) return 4;
  if (value >= 5) return 3;
  if (value >= 3) return 2;
  return 1;
}

/**
 * The highest spell level a class and level can cast, from the same slot tables
 * the sheet fills. Null means the SRD gives the class no slots at all, so a
 * spell on its list is not the sheet's business to refuse.
 */
function maxSpellLevel(className, level, ruleset) {
  const table = casterTable(className);
  if (!table) return null;
  if (table === 'pact') return pactSlotLevel(level);
  const proposal = slotProposal(className, level, ruleset);
  let max = 0;
  proposal.slots.forEach((count, index) => {
    if (num(count) > 0) max = index + 1;
  });
  return max;
}

/** Why a spell is above the class's slots at this level, or an empty string. */
function spellLevelWarning(className, level, ruleset, spellLevel) {
  const max = maxSpellLevel(className, level, ruleset);
  if (max === null || num(spellLevel) <= max) return '';
  return max === 0
    ? `A level ${num(level)} ${className} has no spell slots yet.`
    : `A level ${num(level)} ${className} has no spell slots above level ${max}.`;
}

/**
 * What a level costs or gains in spell allowance, for the level-up preview.
 * The modifier is passed in because a chosen Ability Score Improvement can
 * move a 2014 caster's allowance in the same step. Null when the class has no
 * SRD allowance at the new level; a class that casts from 2nd level starts
 * from zero rather than from a formula applied too early.
 */
function spellAllowanceChange(className, from, to, ruleset, modifierNow, modifierNext) {
  const next = spellLimit(className, to, ruleset, modifierNext);
  if (!next || (next.max === 0 && next.cantrips === 0)) return null;
  const now = spellLimit(className, from, ruleset, modifierNow) || { kind: next.kind, max: 0, cantrips: 0 };
  return {
    kind: next.kind,
    label: next.kind === 'known' ? 'Spells known' : 'Spells prepared',
    now: now.max,
    next: next.max,
    cantripsNow: now.cantrips,
    cantripsNext: next.cantrips,
    changed: now.max !== next.max || now.cantrips !== next.cantrips,
  };
}

/**
 * The two tallies the limit is compared against. Cantrips never count towards
 * a prepared or known total; a known list counts every spell on it, while a
 * prepared list counts the ticks, because an unticked spell is one not ready.
 */
function spellCount(spells, kind) {
  const list = (Array.isArray(spells) ? spells : []).filter((entry) => isObject(entry));
  return {
    cantrips: list.filter((entry) => num(entry.level) === 0).length,
    chosen: list.filter((entry) => num(entry.level) > 0 && (kind === 'known' || entry.prepared === true)).length,
  };
}

/**
 * What a slot proposal would leave on the sheet, without writing anything.
 * `spellcasting.proposed` records what the app last wrote, so "edited" means "no
 * longer matches what we put there", not "differs from the class table". A hand
 * set total on an older sheet therefore survives, and clearing one to 0 lets the
 * table fill it again. The level-up dialog shows this plan, so its preview and
 * the write can never disagree about a total the reader edited.
 */
function slotPlan(sheet, proposal) {
  const casting = isObject(sheet && sheet.spellcasting) ? sheet.spellcasting : {};
  const last = isObject(casting.proposed) ? casting.proposed : null;
  const lastSlots = Array.isArray(last && last.slots) ? last.slots : [];
  const current = Array.isArray(casting.slots) ? casting.slots : [];

  const slots = Array.from({ length: 9 }, (_, index) => {
    const slot = isObject(current[index]) ? current[index] : { total: 0, used: 0 };
    const total = Math.max(0, num(slot.total));
    const untouched = total === 0 || total === num(lastSlots[index]);
    const next = untouched ? Math.max(0, num(proposal.slots[index])) : total;
    return { total: next, used: clamp(num(slot.used), 0, next) };
  });

  const pact = isObject(casting.pact) ? casting.pact : { total: 0, used: 0 };
  const pactTotal = Math.max(0, num(pact.total));
  const pactUntouched = pactTotal === 0 || pactTotal === num(last && last.pact);
  const nextPact = pactUntouched ? Math.max(0, num(proposal.pact)) : pactTotal;
  return { slots, pact: { total: nextPact, used: clamp(num(pact.used), 0, nextPact) } };
}

/** Write a class's slot proposal, keeping any total the reader edited. */
function applySlotProposal(sheet, proposal) {
  const plan = slotPlan(sheet, proposal);
  sheet.spellcasting.slots = plan.slots;
  sheet.spellcasting.pact = plan.pact;
  sheet.spellcasting.proposed = {
    className: proposal.className,
    level: proposal.level,
    ruleset: proposal.ruleset,
    slots: proposal.slots.slice(),
    pact: proposal.pact,
  };
}

const CLASS_BUILD = {
  Barbarian: { die: 'd12', saves: ['str', 'con'], choose: 2, skills: ['animal-handling', 'athletics', 'intimidation', 'nature', 'perception', 'survival'] },
  Bard: { die: 'd8', saves: ['dex', 'cha'], choose: 3, spellAbility: 'cha', skills: SKILLS.map((skill) => skill.key) },
  Cleric: { die: 'd8', saves: ['wis', 'cha'], choose: 2, spellAbility: 'wis', skills: ['history', 'insight', 'medicine', 'persuasion', 'religion'] },
  Druid: { die: 'd8', saves: ['int', 'wis'], choose: 2, spellAbility: 'wis', skills: ['arcana', 'animal-handling', 'insight', 'medicine', 'nature', 'perception', 'religion', 'survival'] },
  Fighter: { die: 'd10', saves: ['str', 'con'], choose: 2, skills: ['acrobatics', 'animal-handling', 'athletics', 'history', 'insight', 'intimidation', 'perception', 'survival'] },
  Monk: { die: 'd8', saves: ['str', 'dex'], choose: 2, skills: ['acrobatics', 'athletics', 'history', 'insight', 'religion', 'stealth'] },
  Paladin: { die: 'd10', saves: ['wis', 'cha'], choose: 2, spellAbility: 'cha', skills: ['athletics', 'insight', 'intimidation', 'medicine', 'persuasion', 'religion'] },
  Ranger: { die: 'd10', saves: ['str', 'dex'], choose: 3, spellAbility: 'wis', skills: ['animal-handling', 'athletics', 'insight', 'investigation', 'nature', 'perception', 'stealth', 'survival'] },
  Rogue: { die: 'd8', saves: ['dex', 'int'], choose: 4, skills: ['acrobatics', 'athletics', 'deception', 'insight', 'intimidation', 'investigation', 'perception', 'performance', 'persuasion', 'sleight-of-hand', 'stealth'] },
  Sorcerer: { die: 'd6', saves: ['con', 'cha'], choose: 2, spellAbility: 'cha', skills: ['arcana', 'deception', 'insight', 'intimidation', 'persuasion', 'religion'] },
  Warlock: { die: 'd8', saves: ['wis', 'cha'], choose: 2, spellAbility: 'cha', skills: ['arcana', 'deception', 'history', 'intimidation', 'investigation', 'nature', 'religion'] },
  Wizard: { die: 'd6', saves: ['int', 'wis'], choose: 2, spellAbility: 'int', skills: ['arcana', 'history', 'insight', 'investigation', 'medicine', 'religion'] },
};

const BUILDER_STEPS = ['Class & level', 'Ability scores', 'Skills', 'Kit', 'Review'];

/** A new draft always starts here: level 1 and a legal 27-point spread. */
const BUILDER_SCORES = { str: 15, dex: 13, con: 14, int: 10, wis: 12, cha: 8 };

const builderOverlay = document.createElement('div');
builderOverlay.className = 'history-overlay builder-overlay';
builderOverlay.hidden = true;
document.body.append(builderOverlay);

let builderDraft = null;
let builderFocus = '';

function classBuild(className) {
  return CLASS_BUILD[String(className || '').trim()]
    || { die: 'd10', saves: [], choose: 2, skills: SKILLS.map((skill) => skill.key) };
}

/** Level 1 takes the full hit die; later levels take the average, both plus CON. */
function builderMaxHp(die, conModifier, level) {
  const con = Math.round(num(conModifier));
  const levels = clamp(num(level, 1), 1, 20);
  return Math.max(1, hitDieFaces(die) + con) + (levels - 1) * Math.max(1, hitDieAverage(die) + con);
}

const AC_PARTS = [
  { key: 'armor', label: 'Armour' },
  { key: 'shield', label: 'Shield' },
  { key: 'dex', label: 'Dex' },
  { key: 'other', label: 'Other' },
];

/** Reads an armour AC string: '14', '11 + Dex', '12 + Dex (max 2)'. */
function armorClassValue(ac, dexModifier) {
  const text = String(ac || '');
  const match = text.match(/\d+/);
  const dex = num(dexModifier);
  if (!match) return 10 + dex;
  const base = Number(match[0]);
  if (!/dex/i.test(text)) return base;
  const cap = text.match(/max\s*(\d+)/i);
  return base + (cap ? Math.min(dex, Number(cap[1])) : dex);
}

/**
 * The same total as armorClassFor, split into the points a reader can check:
 * the armour's own number, the shield bonus, the Dex it allows, and anything else.
 */
function armorClassParts(armor, dexModifier) {
  const items = (armor || []).filter((item) => item && String(item.ac || '').trim() !== '');
  const isShield = (item) => /shield/i.test(`${item.category || ''} ${item.name || ''}`);
  const shields = items.filter(isShield);
  const worn = items.filter((item) => !isShield(item));
  const shield = shields.reduce((sum, item) => sum + num(String(item.ac).replace(/[^0-9]/g, '')), 0);
  if (!worn.length) return { armor: 10, shield, dex: num(dexModifier), other: 0 };
  let best = null;
  worn.forEach((item) => {
    const total = armorClassValue(item.ac, dexModifier);
    if (!best || total > best.total) best = { total, ac: String(item.ac) };
  });
  const digits = best.ac.match(/\d+/);
  const armorPart = digits ? Number(digits[0]) : 10;
  return { armor: armorPart, shield, dex: best.total - armorPart, other: 0 };
}

/** Body armour is the best single piece; shields stack on top; no armour is 10 + Dex. */
function armorClassFor(armor, dexModifier) {
  const parts = armorClassParts(armor, dexModifier);
  return parts.armor + parts.shield + parts.dex + parts.other;
}

/** A sheet's recorded breakdown, with blanks kept blank rather than counted as zero. */
function acPartsOf(combat) {
  const stored = isObject(combat && combat.acParts) ? combat.acParts : {};
  return AC_PARTS.reduce((parts, part) => {
    const value = stored[part.key];
    parts[part.key] = value === '' || value === null || value === undefined ? '' : num(value);
    return parts;
  }, {});
}

function acPartsTotal(parts) {
  return AC_PARTS.reduce((sum, part) => sum + num(parts[part.key]), 0);
}

/** The attack modifier a draft's scores give a weapon, before proficiency or magic. */
function weaponModFor(scores, weapon) {
  const str = abilityMod(scores && scores.str);
  const dex = abilityMod(scores && scores.dex);
  if (weapon.range === 'Ranged') return dex;
  if ((weapon.props || []).includes('Finesse')) return Math.max(str, dex);
  return str;
}

function weaponDamageFor(scores, weapon, magic) {
  if (!weapon.dmg) return 'No damage';
  const type = String(weapon.dtype || '').toLowerCase();
  return `${weapon.dmg}${fmt(weaponModFor(scores, weapon) + num(magic))}${type ? ` ${type}` : ''}`;
}

/** The attack row an SRD weapon makes at these scores and level. */
function builderAttackFor(scores, level, weapon, magic) {
  const bonus = clamp(Math.round(num(magic)), 0, 10);
  return {
    name: bonus ? `${weapon.name} +${bonus}` : weapon.name,
    bonus: fmt(weaponModFor(scores, weapon) + profBonus(level)),
    magic: bonus,
    // The magic bonus stays in its own field and is added when the damage is
    // rolled, so it must not be baked into the damage text as well.
    damage: weaponDamageFor(scores, weapon, 0),
    srd: weapon.name,
  };
}

/**
 * The weapon an attack row names, ignoring a magic affix such as "+1 " or
 * " +1", so a hand-typed "+1 Longsword" still counts as a longsword.
 */
function weaponForAttack(attack, weapons) {
  const list = weapons || [];
  const raw = String((attack && attack.name) || '').trim().toLowerCase();
  if (!raw) return null;
  // A homebrew weapon may itself be named "Longsword +1", so look for the
  // name as written before falling back to the name without its magic affix.
  const exact = list.find((weapon) => String(weapon.name || '').trim().toLowerCase() === raw);
  if (exact) return exact;
  const bare = raw.replace(/^\+\s*\d+\s*/, '').replace(/\s*\+\s*\d+\s*$/, '').trim();
  if (!bare) return null;
  return list.find((weapon) => String(weapon.name || '').trim().toLowerCase() === bare) || null;
}

/**
 * Weapon rows are proficient unless they say otherwise: the tick beside an
 * attack is how a character records a weapon they are not trained with.
 */
function attackProficient(attack) {
  return !attack || attack.proficient !== false;
}

/**
 * The numbers an SRD weapon gives at these scores and level: ability modifier
 * plus proficiency to hit, the weapon's damage die plus the same ability
 * modifier to damage. A row's magic bonus is separate and follows the same
 * convention as the magic-weapon box, and proficiency only ever touches the
 * bonus — unticking it costs the attack roll, never the damage.
 */
function attackDerivation(attack, scores, level, weapons) {
  const weapon = weaponForAttack(attack, weapons);
  if (!weapon) return null;
  const modifier = weaponModFor(scores, weapon);
  return {
    weapon,
    bonus: fmt(modifier + (attackProficient(attack) ? profBonus(level) : 0)),
    damage: weaponDamageFor(scores, weapon, 0),
  };
}

/** True when a row still carries exactly the numbers these scores produce. */
function attackMatches(attack, derived) {
  return attackBonusNumber(attack && attack.bonus) === attackBonusNumber(derived.bonus)
    && String((attack && attack.damage) || '').trim().toLowerCase() === derived.damage.trim().toLowerCase();
}

/**
 * Weapon rows still carrying the old numbers follow a score or level change;
 * a row someone typed over is left alone and shows the sync chip instead.
 */
function syncedAttacks(attacks, previous, next, weapons) {
  return (attacks || []).map((attack) => {
    const before = attackDerivation(attack, previous.scores, previous.level, weapons);
    if (!before || !attackMatches(attack, before)) return attack;
    const after = attackDerivation(attack, next.scores, next.level, weapons);
    return after ? { ...attack, bonus: after.bonus, damage: after.damage } : attack;
  });
}

/** The numbers this row's weapon would have now, when they differ from its own. */
function attackDrift(attack, scores, level, weapons) {
  const derived = attackDerivation(attack, scores, level, weapons);
  return derived && !attackMatches(attack, derived) ? derived : null;
}

/**
 * Rebuilds drafted attacks' bonus and damage from the class, level and scores
 * the draft has now, so stepping back to change any of them cannot leave the
 * kit showing the numbers from the old choice.
 */
function builderSyncAttacks(draft) {
  if (!draft || !draft.attacks || !draft.attacks.length) return;
  const data = withHomebrewData((window.SRD && window.SRD[draft.ruleset]) || null, homebrew.entries);
  if (!data || !data.weapons) return;
  draft.attacks.forEach((attack) => {
    if (!attack.srd) return;
    const weapon = data.weapons.find((item) => item.name === attack.srd);
    if (!weapon) return;
    Object.assign(attack, builderAttackFor(builderScores(draft), draft.level, weapon, attack.magic));
  });
}

/**
 * The SRD tabs plus the homebrew library, homebrew first and shadowing a
 * same-named SRD entry — the same rule the SRD library panel uses.
 */
function withHomebrewData(srd, entries) {
  if (!srd) return null;
  const merged = { ...srd };
  ['spells', 'weapons', 'armor', 'gear'].forEach((tab) => {
    const brew = (entries || [])
      .filter((entry) => HOMEBREW_TYPES[entry.type] && HOMEBREW_TYPES[entry.type].tab === tab)
      .map((entry) => ({ ...entry, homebrew: true }));
    if (!brew.length) return;
    const shadowed = new Set(brew.map((entry) => String(entry.name || '').trim().toLowerCase()));
    merged[tab] = [
      ...brew,
      ...((srd[tab] || []).filter((entry) => !shadowed.has(String(entry.name || '').trim().toLowerCase()))),
    ];
  });
  return merged;
}

function builderData() {
  const edition = builderDraft ? builderDraft.ruleset : rulesetKey();
  return withHomebrewData((window.SRD && window.SRD[edition]) || null, homebrew.entries);
}

/**
 * The weapons the sheet's edition offers, homebrew included. The bundled data
 * is fetched on demand, so a sheet with attack rows pulls it in quietly and
 * redraws once it lands; until then the rows are simply left as they are.
 */
function sheetWeapons() {
  // Nothing to derive without attack rows, so a bare sheet fetches nothing.
  if (!state.attacks || !state.attacks.length) return [];
  const data = srdData();
  if (!data) {
    const edition = rulesetKey();
    if (!srdWeaponsLoading && !srdWeaponsFailed.has(edition)) {
      srdWeaponsLoading = true;
      loadSrdData(edition)
        .then(() => { srdWeaponsLoading = false; render(); })
        .catch(() => { srdWeaponsLoading = false; srdWeaponsFailed.add(edition); });
    }
    return [];
  }
  return (withHomebrewData(data, homebrew.entries) || {}).weapons || [];
}

/**
 * A blank draft, so the wizard always opens the same way: an unnamed level 1
 * Fighter with a legal point-buy spread. It never half-copies the sheet you
 * already have (a kept race or scores beside a reset name and level).
 */
function builderDraftSheet() {
  return {
    step: 0,
    name: '',
    className: 'Fighter',
    level: 1,
    race: '',
    speciesChoice: '',
    background: '',
    subclass: '',
    skillGrants: emptyGrantMap(),
    toolGrants: emptyGrantMap(),
    languageGrants: emptyGrantMap(),
    alignment: '',
    ruleset: rulesetKey(),
    abilities: { method: 'pointbuy', scores: { ...BUILDER_SCORES } },
    skills: {},
    attacks: [],
    inventory: [],
    armor: [],
    tools: [],
    languages: [],
    spells: [],
    features: [],
    featureKey: '',
    wq: '',
    gq: '',
    sq: '',
    sl: 'all',
    origin: { mode: 'two', first: '', second: '', third: '' },
  };
}

/**
 * The fixed ability increases SRD 5.1 prints for each species, before a
 * subrace's own increase is added. These are the race entries, not house rules:
 * a 2014 human raises every score by 1, a dwarf's Constitution by 2, and so on.
 */
const SPECIES_ASI_2014 = {
  Dwarf: { con: 2 },
  Elf: { dex: 2 },
  Halfling: { dex: 2 },
  Human: { str: 1, dex: 1, con: 1, int: 1, wis: 1, cha: 1 },
  Dragonborn: { str: 2, cha: 1 },
  Gnome: { int: 2 },
  'Half-Elf': { cha: 2 },
  'Half-Orc': { str: 2, con: 1 },
  Tiefling: { cha: 2, int: 1 },
};

/**
 * The increase a draft's origin calls for. A 2014 species is fixed; a 2024
 * background offers +2/+1 or +1/+1/+1, and the choice is required once that
 * background is chosen. An unknown or homebrew origin adds nothing rather than
 * guessing, and a sheet created before this existed keeps the scores it has.
 */
function originGains(draft) {
  if (!draft) return { gains: {}, error: '' };
  if (draft.ruleset === '2014') {
    const species = srdSpecies(draft.race, '2014');
    const gains = species ? { ...(SPECIES_ASI_2014[species.name] || {}) } : {};
    // The SRD’s four subraces add one more increase of their own.
    const subrace = species ? speciesChoice(species.name, draft.speciesChoice, '2014') : null;
    Object.entries(speciesChoiceAsi(subrace)).forEach(([key, bonus]) => {
      gains[key] = num(gains[key]) + num(bonus);
    });
    return { gains, error: '' };
  }
  const background = srdBackground(draft.background, '2024');
  if (!background) return { gains: {}, error: '' };
  const origin = isObject(draft.origin) ? draft.origin : {};
  const mode = origin.mode === 'three' ? 'three' : 'two';
  const keys = mode === 'three'
    ? [origin.first, origin.second, origin.third]
    : [origin.first, origin.second];
  const chosen = keys.map((key) => String(key || '').trim());
  if (chosen.some((key) => !key)) {
    return {
      gains: {},
      error: mode === 'three'
        ? 'Choose three different abilities for the background’s +1/+1/+1.'
        : 'Choose two different abilities for the background’s +2/+1.',
    };
  }
  if (new Set(chosen).size !== chosen.length) {
    return { gains: {}, error: 'Choose a different ability for each increase.' };
  }
  const amounts = mode === 'three' ? [1, 1, 1] : [2, 1];
  const gains = {};
  chosen.forEach((key, index) => { gains[key] = amounts[index]; });
  return { gains, error: '' };
}

/** The base scores plus the origin increase, which is what the sheet is built with. */
function builderScores(draft) {
  const gains = draft ? originGains(draft).gains : {};
  const scores = {};
  ABILITIES.forEach((ability) => {
    const base = num(draft && draft.abilities && draft.abilities.scores[ability.key], 10);
    scores[ability.key] = clamp(base + num(gains[ability.key]), 1, 30);
  });
  return scores;
}

/**
 * The origin block on the ability step. The point-buy spread stays the base, so
 * the budget is never counted twice; the increase is applied once, when the
 * character is created, and the Review step repeats it.
 */
function builderOriginMarkup(draft) {
  if (draft.ruleset === '2014') {
    const species = srdSpecies(draft.race, '2014');
    if (!species) return '<p class="hint">Choose a species in step 1 to see its ability increases.</p>';
    const gains = originGains(draft).gains;
    return `<div class="builder-origin">
      <h3>Species increase</h3>
      ${Object.keys(gains).length
    ? `<p class="builder-origin-line">${esc(asiSummary(gains, draft.abilities.scores))}</p>`
    : '<p class="hint">SRD 5.1 gives this species no fixed increase.</p>'}
      <p class="hint">Added when the character is created, on top of these base scores.</p>
    </div>`;
  }
  const background = srdBackground(draft.background, '2024');
  if (!background) {
    return '<p class="hint">SRD 5.2.1 backgrounds raise two or three scores. Choose one in step 1 to add its increase.</p>';
  }
  const origin = isObject(draft.origin) ? draft.origin : {};
  const mode = origin.mode === 'three' ? 'three' : 'two';
  const plan = originGains(draft);
  const select = (which, label) => `<label>${label}
      <select data-origin-ability="${which}" aria-label="${label}">
        <option value="">Choose…</option>
        ${ABILITIES.map((ability) => `<option value="${ability.key}" ${origin[which] === ability.key ? 'selected' : ''}>${esc(ability.label)}</option>`).join('')}
      </select>
    </label>`;
  return `<div class="builder-origin">
    <h3>${esc(background.name)} increase</h3>
    <div class="build-methods" role="group" aria-label="Background ability increase">
      ${[['two', '+2 and +1'], ['three', '+1, +1, +1']].map(([value, label]) => `<button type="button" class="chip ${mode === value ? 'active' : ''}"
        data-origin-mode="${value}" aria-pressed="${mode === value}">${label}</button>`).join('')}
    </div>
    <div class="builder-origin-picks">
      ${select('first', mode === 'three' ? 'First +1' : '+2 to')}
      ${select('second', mode === 'three' ? 'Second +1' : '+1 to')}
      ${mode === 'three' ? select('third', 'Third +1') : ''}
    </div>
    ${plan.error ? `<p class="hint builder-origin-error">${esc(plan.error)}</p>` : ''}
    ${!plan.error && Object.keys(plan.gains).length ? `<p class="builder-origin-line">${esc(asiSummary(plan.gains, draft.abilities.scores))}</p>` : ''}
    <p class="hint">Added when the character is created, on top of these base scores.</p>
  </div>`;
}

/* ----------------------------- steps ----------------------------- */

/** The species options for a draft, keeping a homebrew or imported value as one. */
function builderRaceOptions(draft) {
  const current = String(draft.race || '').trim();
  const races = speciesOptions(draft.ruleset);
  const options = !current || races.includes(current) ? races : [...races, current];
  return `${current ? '' : '<option value="" selected>Choose a species…</option>'}`
    + options.map((name) => `<option value="${esc(name)}" ${name === current ? 'selected' : ''}>${esc(name)}</option>`).join('')
    + '<option value="__other">Other…</option>';
}

/** The SRD backgrounds for a draft's edition, keeping a typed or imported one. */
function builderBackgroundOptions(draft) {
  const current = String(draft.background || '').trim();
  const names = srdBackgrounds(draft.ruleset).map((entry) => entry.name);
  const options = !current || names.includes(current) ? names : [...names, current];
  return `<option value="" ${current ? '' : 'selected'}>— none —</option>`
    + options.map((name) => `<option value="${esc(name)}" ${name === current ? 'selected' : ''}>${esc(name)}</option>`).join('')
    + '<option value="__other">Other…</option>';
}

/** The homebrew subclasses for a draft's class, keeping a typed value. */
function builderSubclassOptions(draft) {
  const current = String(draft.subclass || '').trim();
  const timing = subclassTiming(draft.className, draft.level, draft.ruleset);
  if (!timing.ready && !current) return `<option value="">— at ${esc(ordinal(timing.at))} level —</option>`;
  const names = subclassNames(draft.className, draft.ruleset);
  const options = !current || names.includes(current) ? names : [...names, current];
  return `<option value="" ${current ? '' : 'selected'}>— none —</option>`
    + options.map((name) => `<option value="${esc(name)}" ${name === current ? 'selected' : ''}>${esc(name)}</option>`).join('')
    + '<option value="__other">Other…</option>';
}

/** The alignment options for a draft, with a homebrew or imported value kept as one. */
function builderAlignmentOptions(draft) {
  const current = String(draft.alignment || '').trim();
  const options = !current || SRD_ALIGNMENTS.includes(current) ? SRD_ALIGNMENTS : [...SRD_ALIGNMENTS, current];
  return `${current ? '' : '<option value="" selected>Choose an alignment…</option>'}`
    + options.map((name) => `<option value="${esc(name)}" ${name === current ? 'selected' : ''}>${esc(name)}</option>`).join('')
    + '<option value="__other">Other…</option>';
}

function builderSpeciesNote(draft) {
  const name = String(draft.race || '').trim();
  if (!name || homebrewIdentityEntry('species', name)) return '';
  const entry = srdSpecies(name, draft.ruleset);
  if (!entry) return '';
  const traits = entry.traits.map((trait) => trait.name);
  const choice = speciesChoice(entry.name, draft.speciesChoice, draft.ruleset);
  return `<p class="ruleset-note builder-species">${esc(speciesStatsLine(entry))}${choice ? ` · ${esc(choice.name)}` : ''}${traits.length ? ` · ${esc(traits.join(', '))}` : ' · no named traits'}</p>`;
}

/** The subrace, lineage or ancestry picker for the builder's chosen species. */
function builderSpeciesChoiceField(draft) {
  const entry = srdSpecies(draft.race, draft.ruleset);
  const choices = entry ? speciesChoices(entry.name, draft.ruleset) : [];
  if (!choices.length) return '';
  const current = String(draft.speciesChoice || '').trim();
  return `<label class="field"><span class="label">${speciesChoiceLabel(draft.ruleset)}</span>
    <select data-builder-field="speciesChoice" aria-label="${speciesChoiceLabel(draft.ruleset)}">
      <option value="" ${current ? '' : 'selected'}>— none —</option>
      ${choices.map((choice) => `<option value="${esc(choice.name)}" ${choice.name === current ? 'selected' : ''}>${esc(choice.name)}</option>`).join('')}
    </select>
  </label>`;
}

function builderCharacterStep(draft) {
  const info = classBuild(draft.className);
  const con = abilityMod(builderScores(draft).con);
  return `
    <div class="builder-fields">
      <label class="field"><span class="label">Character name</span>
        <input type="text" data-builder-field="name" value="${esc(draft.name)}" placeholder="Name your adventurer" aria-label="Character name">
      </label>
      <label class="field"><span class="label">Species</span>
        <select data-builder-field="race" aria-label="Species">
          ${builderRaceOptions(draft)}
        </select>
      </label>
      ${builderSpeciesChoiceField(draft)}
      <label class="field"><span class="label">Background</span>
        <select data-builder-field="background" aria-label="Background">
          ${builderBackgroundOptions(draft)}
        </select>
      </label>
      <label class="field"><span class="label">Alignment</span>
        <select data-builder-field="alignment" aria-label="Alignment">
          ${builderAlignmentOptions(draft)}
        </select>
      </label>
      <label class="field"><span class="label">Subclass</span>
        <select data-builder-field="subclass" aria-label="Subclass"${subclassTiming(draft.className, draft.level, draft.ruleset).ready || String(draft.subclass || '').trim() ? '' : ' disabled'}>
          ${builderSubclassOptions(draft)}
        </select>
      </label>
      <label class="field"><span class="label">Level</span>
        <input type="number" min="1" max="20" step="1" data-builder-field="level" value="${esc(draft.level)}" aria-label="Level">
      </label>
      <label class="field"><span class="label">Rules</span>
        <select data-builder-field="ruleset" aria-label="Rules edition">
          ${Object.entries(RULESETS).map(([value, ruleset]) => `<option value="${value}" ${draft.ruleset === value ? 'selected' : ''}>${ruleset.label}</option>`).join('')}
        </select>
      </label>
    </div>
    ${subclassTiming(draft.className, draft.level, draft.ruleset).ready ? '' : `<p class="hint builder-subclass-note">${esc(subclassTiming(draft.className, draft.level, draft.ruleset).note)}</p>`}
    ${builderSpeciesNote(draft)}
    <section class="builder-section">
      <h3>Class</h3>
      <div class="builder-classes">
        ${SRD_CLASSES.map((name) => `<button type="button" class="chip ${draft.className === name ? 'active' : ''}"
          data-builder-class="${name}" aria-pressed="${draft.className === name}">${name}</button>`).join('')}
      </div>
      <p class="hint">${esc(draft.className)} · ${esc(info.die)} hit die · ${info.saves.length ? `saves ${info.saves.map((key) => key.toUpperCase()).join(' and ')}` : 'no SRD saves'} · ${info.choose} skills · ${info.spellAbility ? `${info.spellAbility.toUpperCase()} spellcasting` : 'no SRD spell list'}</p>
    </section>
    <section class="builder-section">
      <h3>At a glance</h3>
      <div class="builder-summary-list">
        <div class="builder-summary-row"><span>Hit points</span><strong>${builderMaxHp(info.die, con, draft.level)}</strong></div>
        <div class="builder-summary-row"><span>Proficiency bonus</span><strong>${fmt(profBonus(draft.level))}</strong></div>
        <div class="builder-summary-row"><span>Hit dice</span><strong>${clamp(num(draft.level, 1), 1, 20)}${esc(info.die)}</strong></div>
      </div>
      <p class="hint">The species list is the SRD's own — nine races in 5.1, nine species in 5.2.1 — plus any homebrew species. A species' walking speed fills the Speed box, its darkvision and traits come with it, and its skill proficiencies are applied automatically; a homebrew species keeps its traits in its description. Subclass options are the homebrew subclasses for the chosen class and work the same way. A background applies its two skills and tool proficiency; a language it leaves you to choose is added on the sheet.</p>
    </section>`;
}

function builderAbilitiesStep(draft) {
  return `
    <div class="build-methods" role="group" aria-label="Score generation method">
      ${BUILD_METHODS.map((method) => `<button type="button" class="chip ${draft.abilities.method === method.id ? 'active' : ''}"
        data-build-action="method" data-method="${method.id}" aria-pressed="${draft.abilities.method === method.id}">${method.label}</button>`).join('')}
    </div>
    <p class="hint build-summary ${buildOverBudget(draft.abilities) ? 'is-over' : ''}" id="build-summary">${esc(buildSummary(draft.abilities))}</p>
    <div class="build-rows">${ABILITIES.map((ability) => buildRow(ability, draft.abilities)).join('')}</div>
    <p class="hint" id="build-error">${buildValid(draft.abilities) ? '' : esc(buildError(draft.abilities))}</p>
    ${builderOriginMarkup(draft)}`;
}

function builderSkillsStep(draft) {
  const info = classBuild(draft.className);
  const classSkills = SKILLS.filter((skill) => info.skills.includes(skill.key));
  const otherSkills = SKILLS.filter((skill) => !info.skills.includes(skill.key));
  const chosen = classSkills.filter((skill) => draft.skills[skill.key]).length;
  const row = (skill) => {
    const on = Boolean(draft.skills[skill.key]);
    const ability = ABILITIES.find((entry) => entry.key === skill.ability);
    const grantedBy = builderSkillSource(draft, skill.key);
    const detail = [ability ? ability.short : '',
      grantedBy === 'species' ? 'Species' : grantedBy === 'subclass' ? 'Subclass' : ''].filter(Boolean).join(' · ');
    const bonus = abilityMod(builderScores(draft)[skill.ability]) + (on ? profBonus(draft.level) : 0);
    return `<button type="button" class="builder-skill ${on ? 'on' : ''}" data-builder-skill="${skill.key}" aria-pressed="${on}">
      <span>${esc(skill.label)}<small>${esc(detail)}</small></span>
      <strong>${on ? '●' : '○'} ${fmt(bonus)}</strong>
    </button>`;
  };
  return `
    <p class="hint">${esc(draft.className)} chooses ${info.choose} skills. Pick ${info.choose}; extra picks from a background, species or subclass are allowed and are counted separately.</p>
    <div class="builder-skills">${classSkills.map(row).join('')}</div>
    <p class="hint">${chosen} of ${info.choose} class skills chosen${chosen > info.choose ? ` · ${chosen - info.choose} extra` : ''}</p>
    <details class="builder-other">
      <summary>Other skills</summary>
      <div class="builder-skills">${otherSkills.map(row).join('')}</div>
    </details>`;
}

function builderPickRow(kind, name, title, detail, available, magic) {
  return `<div class="builder-pick">
    <span class="builder-pick-name"><strong>${esc(title)}</strong><small>${esc(detail)}</small></span>
    ${kind === 'weapon' ? `<label class="builder-magic" title="Magic bonus — +1 for a +1 sword">+<input type="number" min="0" max="10" step="1" data-builder-magic="weapon" value="${esc(magic || 0)}" aria-label="Magic bonus for ${esc(title)}"></label>` : ''}
    <button type="button" class="btn small" data-builder-${available ? 'add' : 'remove'}="${kind}" data-name="${esc(name)}">${available ? 'Add' : 'Remove'}</button>
  </div>`;
}

function builderWeaponPicks(draft, data) {
  if (!data) return '<p class="hint">SRD data is still loading…</p>';
  const query = String(draft.wq || '').trim().toLowerCase();
  const weapons = data.weapons.filter((weapon) => !query || weapon.name.toLowerCase().includes(query));
  if (!weapons.length) return '<p class="hint">No weapon matches that search.</p>';
  return weapons.slice(0, 40).map((weapon) => {
    const added = draft.attacks.some((attack) => attack.srd === weapon.name);
    return builderPickRow('weapon', weapon.name, weapon.name,
      `${weapon.dmg || '—'} ${String(weapon.dtype || '').toLowerCase()} · ${weapon.category || ''}${weapon.homebrew ? ' · Homebrew' : ''}`, !added);
  }).join('');
}

function builderWeaponSection(draft, data) {
  return `
    <section class="builder-section">
      <h3>Weapons <span class="builder-count">${draft.attacks.length} added</span></h3>
      <input type="search" class="builder-search" data-builder-field="wq" value="${esc(draft.wq)}" placeholder="Search weapons" aria-label="Search weapons">
      <div class="builder-picks" data-builder-list="wq">${builderWeaponPicks(draft, data)}</div>
      <p class="hint">Set the magic bonus before adding a +1 sword — it is rolled with the attack and the damage.</p>
    </section>`;
}

function builderArmorSection(draft, data) {
  const armor = data ? data.armor : [];
  const ac = armorClassFor(draft.armor, abilityMod(builderScores(draft).dex));
  return `
    <section class="builder-section">
      <h3>Armour &amp; shields <span class="builder-count">AC ${ac}</span></h3>
      <div class="builder-picks">
        ${armor.length ? armor.map((item) => {
    const added = draft.armor.some((worn) => worn.name === item.name);
    return builderPickRow('armor', item.name, item.name,
      `${item.ac} · ${item.category || ''}${item.homebrew ? ' · Homebrew' : ''}`, !added);
  }).join('') : '<p class="hint">SRD data is still loading…</p>'}
      </div>
    </section>`;
}

function builderGearPicks(draft, data) {
  if (!data) return '<p class="hint">SRD data is still loading…</p>';
  const query = String(draft.gq || '').trim().toLowerCase();
  const gear = data.gear.filter((item) => !query || item.name.toLowerCase().includes(query));
  if (!gear.length) return '<p class="hint">No gear matches that search.</p>';
  const rows = gear.slice(0, 40).map((item) => {
    const added = draft.inventory.some((entry) => entry.name === item.name);
    return builderPickRow('gear', item.name, item.name,
      `${item.category || ''} · ${formatCost(item.cost)}${item.homebrew ? ' · Homebrew' : ''}`, !added);
  }).join('');
  return `${rows}${gear.length > 40 ? `<p class="hint">Showing 40 of ${gear.length} — narrow the search.</p>` : ''}`;
}

function builderGearSection(draft, data) {
  return `
    <section class="builder-section">
      <h3>Gear <span class="builder-count">${draft.inventory.length} items</span></h3>
      <input type="search" class="builder-search" data-builder-field="gq" value="${esc(draft.gq)}" placeholder="Search gear — rope, torch, rations" aria-label="Search gear">
      <div class="builder-picks" data-builder-list="gq">${builderGearPicks(draft, data)}</div>
    </section>`;
}

function builderSpellPicks(draft, data) {
  if (!data) return '<p class="hint">SRD data is still loading…</p>';
  const query = String(draft.sq || '').trim().toLowerCase();
  const level = String(draft.sl === undefined ? 'all' : draft.sl);
  const spells = data.spells.filter((spell) => {
    const classes = Array.isArray(spell.classes) ? spell.classes : [];
    // A homebrew spell that names no class is offered to every spellcaster.
    const forClass = classes.length
      ? classes.some((name) => String(name).toLowerCase() === String(draft.className).toLowerCase())
      : Boolean(spell.homebrew);
    const byLevel = level === 'all' || num(spell.level) === num(level);
    return forClass && byLevel && (!query || spell.name.toLowerCase().includes(query));
  });
  if (!spells.length) return '<p class="hint">No spells match that filter.</p>';
  const shown = spells.slice(0, 40);
  const rows = shown.map((spell) => {
    const added = draft.spells.some((known) => known.name === spell.name);
    return builderPickRow('spell', spell.name, spell.name,
      `${num(spell.level) === 0 ? 'Cantrip' : `Level ${num(spell.level)}`} · ${spell.school || ''}${spell.homebrew ? ' · Homebrew' : ''}`, !added);
  }).join('');
  return `${rows}${spells.length > shown.length ? `<p class="hint">Showing ${shown.length} of ${spells.length} — narrow the filter.</p>` : ''}`;
}

function builderSpellSection(draft, data) {
  const level = String(draft.sl === undefined ? 'all' : draft.sl);
  return `
    <section class="builder-section">
      <h3>Spells <span class="builder-count">${draft.spells.length} known</span></h3>
      <div class="builder-search-row">
        <input type="search" class="builder-search" data-builder-field="sq" value="${esc(draft.sq)}" placeholder="Search ${esc(draft.className)} spells" aria-label="Search spells">
        <select data-builder-field="sl" aria-label="Spell level">
          <option value="all" ${level === 'all' ? 'selected' : ''}>All levels</option>
          <option value="0" ${level === '0' ? 'selected' : ''}>Cantrips</option>
          ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((number) => `<option value="${number}" ${level === String(number) ? 'selected' : ''}>Level ${number}</option>`).join('')}
        </select>
      </div>
      <div class="builder-picks" data-builder-list="sq">${builderSpellPicks(draft, data)}</div>
    </section>`;
}

function builderFeatureSection(draft) {
  const on = draft.features.filter((entry) => entry.on).length;
  return `
    <section class="builder-section">
      <h3>Features <span class="builder-count" data-builder-feature-count>${on} of ${draft.features.length}</span></h3>
      ${draft.features.length ? `<div class="builder-picks">${draft.features.map((entry, index) => `
        <label class="builder-pick builder-feature">
          <input type="checkbox" data-builder-feature="${index}" ${entry.on ? 'checked' : ''} aria-label="${esc(entry.feature.name)}">
          <span class="builder-pick-name"><strong>${esc(entry.feature.name)}</strong><small>Level ${num(entry.feature.level)}${entry.feature.subclass ? ` · ${esc(entry.feature.subclass)}` : ''} · ${esc(String(entry.feature.desc || '').slice(0, 120))}${String(entry.feature.desc || '').length > 120 ? '…' : ''}</small></span>
        </label>`).join('')}</div>`
    : '<p class="hint">No class features at or below this level in the SRD.</p>'}
      <p class="hint">${String(draft.subclass || '').trim()
    ? `Subclass features are limited to ${esc(String(draft.subclass).trim())} — untick any you have not taken.`
    : 'Subclass features appear here once a subclass is chosen in step 1.'}</p>
    </section>`;
}

function builderKitStep(draft) {
  const data = builderData();
  const key = `${draft.className}|${draft.level}|${draft.ruleset}|${draft.subclass || ''}`;
  if (draft.featureKey !== key) {
    draft.featureKey = key;
    draft.features = data
      ? classFeaturesUpTo(featureLibrary(data.features), draft.className, draft.level, draft.subclass)
        .map((feature) => ({ feature, on: true }))
      : [];
  }
  const info = classBuild(draft.className);
  return `
    ${builderWeaponSection(draft, data)}
    ${builderArmorSection(draft, data)}
    ${builderGearSection(draft, data)}
    ${info.spellAbility
    ? builderSpellSection(draft, data)
    : `<section class="builder-section"><h3>Spells</h3><p class="hint">The SRD gives ${esc(draft.className)} no spell list.</p></section>`}
    ${builderFeatureSection(draft)}
    <p class="hint">Homebrew spells, weapons, armour, gear and features sit alongside the SRD's here and on the sheet. Homebrew species and subclasses are chosen in step 1. Import packs from the Homebrew library.</p>`;
}

function builderReviewStep(draft) {
  const info = classBuild(draft.className);
  const scores = builderScores(draft);
  const hp = builderMaxHp(info.die, abilityMod(scores.con), draft.level);
  const ac = armorClassFor(draft.armor, abilityMod(scores.dex));
  const slot = slotProposal(draft.className, draft.level, draft.ruleset);
  const skills = SKILLS.filter((skill) => draft.skills[skill.key]).map((skill) => skill.label);
  const features = draft.features.filter((entry) => entry.on);
  const origin = originGains(draft);
  const originLine = origin.error
    ? origin.error
    : (Object.keys(origin.gains).length ? asiSummary(origin.gains, draft.abilities.scores) : '—');
  const speciesEntry = homebrewIdentityEntry('species', draft.race) ? null : srdSpecies(draft.race, draft.ruleset);
  const row = (label, value) => `<div class="builder-summary-row"><span>${label}</span><strong>${value}</strong></div>`;
  return `
    <div class="builder-summary-list">
      ${row('Name', esc(draft.name || 'New Adventurer'))}
      ${row('Class &amp; level', `${esc(draft.className)} ${clamp(num(draft.level, 1), 1, 20)}`)}
      ${row('Subclass', esc(draft.subclass || '—'))}
      ${row('Species', esc(draft.race || '—'))}
      ${row('Species choice', esc(draft.speciesChoice || '—'))}
      ${row('Speed &amp; senses', speciesEntry ? esc(speciesStatsLine(speciesEntry)) : '—')}
      ${row('Background', esc(draft.background || '—'))}
      ${row('Alignment', esc(draft.alignment || '—'))}
      ${row('Scores', ABILITIES.map((ability) => `${ability.short} ${num(scores[ability.key])} (${fmt(abilityMod(scores[ability.key]))})`).join(' · '))}
      ${row('Origin increase', esc(originLine))}
      ${row('Hit points', String(hp))}
      ${row('Armour Class', String(ac))}
      ${row('Proficiency', fmt(profBonus(draft.level)))}
      ${row('Skills', skills.length ? esc(skills.join(', ')) : '—')}
      ${row('Tools', draft.tools.length ? esc(draft.tools.join(', ')) : '—')}
      ${row('Languages', draft.languages.length ? esc(draft.languages.join(', ')) : '—')}
      ${row('Attacks', draft.attacks.length ? esc(draft.attacks.map((attack) => `${attack.name} ${fmt(attackTotal(attack))}`).join(' · ')) : '—')}
      ${row('Features', String(features.length))}
      ${row('Spells', String(draft.spells.length))}
      ${row('Spell slots', esc(slotSummary(slot.slots) || '—'))}
      ${row('Pact Magic', esc(slot.pact ? `${slot.pact} slots` : '—'))}
    </div>
    <p class="hint">Hit points are the full hit die at level 1 and the average after that. Spell slots and Pact Magic are filled from the class table for this class, level and edition. Creating replaces the current sheet, which is kept under History.</p>`;
}

/* ----------------------------- render ----------------------------- */

function renderBuilder() {
  if (!builderDraft) {
    builderOverlay.innerHTML = '';
    return;
  }
  const draft = builderDraft;
  builderSyncAttacks(draft);
  const step = clamp(num(draft.step), 0, BUILDER_STEPS.length - 1);
  const canNext = step !== 1 || buildValid(draft.abilities);
  const scrollTop = builderOverlay.querySelector('.builder-body')?.scrollTop || 0;
  const steps = [builderCharacterStep, builderAbilitiesStep, builderSkillsStep, builderKitStep, builderReviewStep];
  builderOverlay.innerHTML = `
    <div class="history-panel builder-panel" role="dialog" aria-modal="true" aria-labelledby="builder-title">
      <div class="builder-head">
        <div>
          <p class="builder-step-label">Step ${step + 1} of ${BUILDER_STEPS.length}</p>
          <h2 id="builder-title">${esc(BUILDER_STEPS[step])}</h2>
        </div>
        <button type="button" class="icon-btn" data-builder-action="close" aria-label="Close builder">×</button>
      </div>
      <ol class="builder-progress">
        ${BUILDER_STEPS.map((label, index) => `<li class="${index <= step ? 'on' : ''}" title="${esc(label)}"></li>`).join('')}
      </ol>
      <div class="builder-body">${steps[step](draft)}</div>
      <div class="levelup-foot">
        <button type="button" class="btn small" data-builder-action="close">Cancel</button>
        ${step > 0 ? '<button type="button" class="btn small" data-builder-action="back">Back</button>' : ''}
        ${step < BUILDER_STEPS.length - 1
    ? `<button type="button" class="btn primary" data-builder-action="next" ${canNext ? '' : 'disabled'}>Next</button>`
    : `<button type="button" class="btn primary" data-builder-action="create" ${canNext ? '' : 'disabled'}>Create character</button>`}
      </div>
    </div>`;
  const body = builderOverlay.querySelector('.builder-body');
  if (body) body.scrollTop = scrollTop;
  if (builderFocus) {
    const target = builderOverlay.querySelector(builderFocus);
    if (target) {
      target.focus();
      if (typeof target.value === 'string' && target.setSelectionRange) {
        const end = target.value.length;
        try { target.setSelectionRange(end, end); } catch (error) { /* not a text field */ }
      }
    }
  }
}

/* ----------------------------- actions ----------------------------- */

function openBuilder() {
  builderDraft = builderDraftSheet();
  builderFocus = '';
  renderBuilder();
  builderOverlay.hidden = false;
  document.body.style.overflow = 'hidden';
  loadSrdData(builderDraft.ruleset).then(() => {
    if (!builderDraft) return;
    builderDraft.featureKey = '';
    renderBuilder();
  }).catch(() => {});
}

function closeBuilder() {
  if (builderOverlay.hidden) return;
  builderOverlay.hidden = true;
  document.body.style.overflow = '';
  builderDraft = null;
  builderFocus = '';
  const trigger = document.querySelector('[data-action="new-character"]');
  if (trigger) trigger.focus();
}

function builderGo(delta) {
  if (!builderDraft) return;
  builderDraft.step = clamp(num(builderDraft.step) + delta, 0, BUILDER_STEPS.length - 1);
  builderFocus = '';
  renderBuilder();
}

function builderSetClass(name) {
  if (!builderDraft || !CLASS_BUILD[name] || builderDraft.className === name) return;
  builderDraft.className = name;
  builderDraft.featureKey = '';
  builderDraft.skills = {};
  builderDraft.spells = [];
  // A subclass belongs to its class, so changing class starts that choice again.
  builderDraft.subclass = '';
  builderApplyIdentityGrants(builderDraft, 'subclass', null);
  // Class skills reset, but a species and background belong to the character.
  builderApplyIdentityGrants(builderDraft, 'species', homebrewIdentityEntry('species', builderDraft.race));
  builderFocus = `[data-builder-class="${name}"]`;
  renderBuilder();
}

/** The identity whose granted skill is currently marked, for the skills list. */
function builderSkillSource(draft, key) {
  if (!draft || !isObject(draft.skillGrants)) return '';
  if ((draft.skillGrants.background || []).includes(key)) return 'background';
  if ((draft.skillGrants.species || []).includes(key)) return 'species';
  if ((draft.skillGrants.subclass || []).includes(key)) return 'subclass';
  return '';
}

/** Mirrors applyIdentitySkills against a builder draft instead of the saved sheet. */
function builderApplyIdentitySkills(draft, source, entry) {
  if (!draft) return;
  if (!isObject(draft.skillGrants)) draft.skillGrants = emptyGrantMap();
  const previous = Array.isArray(draft.skillGrants[source]) ? draft.skillGrants[source] : [];
  const others = GRANT_SOURCES.filter((key) => key !== source)
    .flatMap((key) => (Array.isArray(draft.skillGrants[key]) ? draft.skillGrants[key] : []));
  const next = entrySkillKeys(entry);

  previous.forEach((key) => {
    if (next.includes(key) || others.includes(key)) return;
    if (draft.skills[key]) draft.skills[key] = 0;
  });

  const kept = [];
  next.forEach((key) => {
    const wasOff = !draft.skills[key];
    if (wasOff) draft.skills[key] = 1;
    if (wasOff || previous.includes(key) || others.includes(key)) kept.push(key);
  });
  draft.skillGrants[source] = kept;
}

/** Mirrors applyNameGrants against a builder draft's plain name lists. */
function builderApplyNameGrants(draft, kind, source, names) {
  if (!draft) return;
  const grantMap = kind === 'toolGrants' ? 'toolGrants' : 'languageGrants';
  const listKey = grantMap === 'toolGrants' ? 'tools' : 'languages';
  if (!isObject(draft[grantMap])) draft[grantMap] = emptyGrantMap();
  const previous = Array.isArray(draft[grantMap][source]) ? draft[grantMap][source] : [];
  const others = GRANT_SOURCES.filter((key) => key !== source)
    .flatMap((key) => (Array.isArray(draft[grantMap][key]) ? draft[grantMap][key] : []));
  const next = (Array.isArray(names) ? names : [])
    .map((name) => String(name || '').trim().slice(0, 60))
    .filter(Boolean)
    .filter((name, index, all) => all.findIndex((other) => grantNameKey(other) === grantNameKey(name)) === index);
  if (!Array.isArray(draft[listKey])) draft[listKey] = [];

  previous.forEach((name) => {
    const key = grantNameKey(name);
    if (next.some((item) => grantNameKey(item) === key) || others.some((item) => grantNameKey(item) === key)) return;
    draft[listKey] = draft[listKey].filter((item) => grantNameKey(item) !== key);
  });

  const kept = [];
  next.forEach((name) => {
    const had = draft[listKey].some((item) => grantNameKey(item) === grantNameKey(name));
    if (!had) draft[listKey].push(name);
    if (!had || previous.some((item) => grantNameKey(item) === grantNameKey(name))
      || others.some((item) => grantNameKey(item) === grantNameKey(name))) kept.push(name);
  });
  draft[grantMap][source] = kept;
}

/** Applies every proficiency a draft's identity grants. */
function builderApplyIdentityGrants(draft, source, entry) {
  builderApplyIdentitySkills(draft, source, entry);
  builderApplyNameGrants(draft, 'toolGrants', source, entry && entry.tools);
  builderApplyNameGrants(draft, 'languageGrants', source, entry && entry.languages);
}

function clearBuilderSkillGrant(draft, key) {
  if (!draft || !isObject(draft.skillGrants)) return;
  GRANT_SOURCES.forEach((source) => {
    const list = Array.isArray(draft.skillGrants[source]) ? draft.skillGrants[source] : [];
    draft.skillGrants[source] = list.filter((item) => item !== key);
  });
}

function builderSwitchMethod(method) {
  if (!builderDraft || builderDraft.abilities.method === method) return;
  if (!BUILD_METHODS.some((entry) => entry.id === method)) return;
  builderDraft.abilities.method = method;
  builderDraft.abilities.scores = buildDraftFor(method, builderDraft.abilities.scores);
  builderFocus = `[data-build-action="method"][data-method="${method}"]`;
  renderBuilder();
}

function builderToggleSkill(key) {
  if (!builderDraft || !SKILLS.some((skill) => skill.key === key)) return;
  // A manual change takes the skill back from whichever identity granted it.
  clearBuilderSkillGrant(builderDraft, key);
  builderDraft.skills[key] = builderDraft.skills[key] ? 0 : 1;
  builderFocus = `[data-builder-skill="${key}"]`;
  renderBuilder();
}

function builderAdd(kind, name, magic) {
  const draft = builderDraft;
  const data = builderData();
  if (!draft || !data) return;
  if (kind === 'weapon') {
    const weapon = data.weapons.find((item) => item.name === name);
    if (!weapon || draft.attacks.some((attack) => attack.srd === weapon.name)) return;
    draft.attacks.push({ id: uid(), ...builderAttackFor(builderScores(draft), draft.level, weapon, magic) });
    builderFocus = '[data-builder-field="wq"]';
  } else if (kind === 'armor') {
    const item = data.armor.find((entry) => entry.name === name);
    if (!item || draft.armor.some((worn) => worn.name === item.name)) return;
    const id = uid();
    draft.armor.push({ id, name: item.name, category: item.category, ac: item.ac, srd: item.name });
    draft.inventory.push({ id, name: item.name, qty: 1, weight: num(item.weight), srd: item.name });
  } else if (kind === 'gear') {
    const item = data.gear.find((entry) => entry.name === name);
    if (!item || draft.inventory.some((entry) => entry.name === item.name)) return;
    draft.inventory.push({
      id: uid(), name: item.name, qty: Math.max(1, num(item.qty, 1) || 1), weight: num(item.weight), srd: item.name,
    });
    builderFocus = '[data-builder-field="gq"]';
  } else if (kind === 'spell') {
    const spell = data.spells.find((entry) => entry.name === name);
    if (!spell || draft.spells.some((known) => known.name === spell.name)) return;
    draft.spells.push({ id: uid(), name: spell.name, level: num(spell.level), prepared: true, srd: spell.name });
    builderFocus = '[data-builder-field="sq"]';
  }
  renderBuilder();
}

function builderRemove(kind, name) {
  const draft = builderDraft;
  if (!draft) return;
  if (kind === 'weapon') draft.attacks = draft.attacks.filter((attack) => attack.srd !== name);
  else if (kind === 'armor') {
    draft.armor = draft.armor.filter((item) => item.name !== name);
    draft.inventory = draft.inventory.filter((item) => item.name !== name);
  } else if (kind === 'gear') {
    const index = draft.inventory.findIndex((item) => item.name === name);
    if (index !== -1) draft.inventory.splice(index, 1);
  } else if (kind === 'spell') {
    draft.spells = draft.spells.filter((spell) => spell.name !== name);
  }
  renderBuilder();
}

function builderSearchRefresh(key) {
  if (!builderDraft) return;
  const data = builderData();
  const container = builderOverlay.querySelector(`[data-builder-list="${key}"]`);
  if (!container || !data) return;
  if (key === 'wq') container.innerHTML = builderWeaponPicks(builderDraft, data);
  else if (key === 'gq') container.innerHTML = builderGearPicks(builderDraft, data);
  else if (key === 'sq') container.innerHTML = builderSpellPicks(builderDraft, data);
}

function updateBuilderStatus() {
  if (!builderDraft) return;
  const draft = builderDraft.abilities;
  const valid = buildValid(draft);
  const summary = builderOverlay.querySelector('#build-summary');
  if (summary) {
    summary.textContent = buildSummary(draft);
    summary.classList.toggle('is-over', buildOverBudget(draft));
  }
  const error = builderOverlay.querySelector('#build-error');
  if (error) error.textContent = valid ? '' : buildError(draft);
  const next = builderOverlay.querySelector('[data-builder-action="next"]');
  if (next) next.disabled = !valid;
  ABILITIES.forEach((ability) => {
    const node = builderOverlay.querySelector(`[data-build-mod="${ability.key}"]`);
    if (node) node.textContent = fmt(abilityMod(num(draft.scores[ability.key])));
  });
}

function applyBuilder() {
  const draft = builderDraft;
  if (!draft) return;
  // A character saved by another tab while this draft was open is still on the
  // sheet: creating this one replaces it, so it is named and kept.
  adoptSavedCharacter();
  if (!buildValid(draft.abilities)) {
    toast('Fix the ability scores', buildError(draft.abilities));
    return;
  }
  const origin = originGains(draft);
  if (origin.error) {
    toast('Choose the background increase', origin.error);
    return;
  }
  const overCap = asiOverCap(origin.gains, draft.abilities.scores);
  if (overCap.length) {
    toast('Ability score cap', `${overCap.map(abilityLabel).join(', ')} would go above 20 with the origin increase.`);
    return;
  }
  builderSyncAttacks(draft);
  const info = classBuild(draft.className);
  const scores = builderScores(draft);
  const hp = builderMaxHp(info.die, abilityMod(scores.con), draft.level);
  const name = draft.name.trim() || 'New Adventurer';
  // On the first character there is nothing to replace, so there is nothing to
  // ask about; on a sheet the existing character is named and kept.
  if (hasCharacter) {
    const who = String(state.meta.name || '').trim() || 'Your current character';
    const confirmed = window.confirm(`Create ${name} — ${draft.className} ${clamp(num(draft.level, 1), 1, 20)}?\n\n${who} is kept under History.`);
    if (!confirmed) return;
  }

  const sheet = defaultState();
  sheet.meta.name = name;
  sheet.meta.className = draft.className;
  sheet.meta.level = clamp(num(draft.level, 1), 1, 20);
  sheet.meta.race = draft.race;
  sheet.meta.speciesChoice = String(draft.speciesChoice || '').trim();
  sheet.meta.background = String(draft.background || '').trim();
  sheet.meta.subclass = String(draft.subclass || '').trim();
  // A draft opened before alignment was asked for has no value: leave the
  // sheet's own blank rather than writing "undefined" into the field.
  sheet.meta.alignment = String(draft.alignment || '').trim();
  sheet.meta.ruleset = RULESETS[draft.ruleset] ? draft.ruleset : '2014';
  sheet.abilities = scores;
  ABILITIES.forEach((ability) => {
    sheet.saveProfs[ability.key] = info.saves.includes(ability.key);
  });
  SKILLS.forEach((skill) => {
    sheet.skillProfs[skill.key] = draft.skills[skill.key] ? 1 : 0;
  });
  sheet.meta.skillGrants = {
    background: (draft.skillGrants.background || []).filter((key) => sheet.skillProfs[key]),
    species: (draft.skillGrants.species || []).filter((key) => sheet.skillProfs[key]),
    subclass: (draft.skillGrants.subclass || []).filter((key) => sheet.skillProfs[key]),
  };
  sheet.combat.hitDie = info.die;
  // A species' walking speed is part of its SRD entry; a homebrew one leaves
  // the sheet's own 30 ft in place.
  sheet.combat.speed = (homebrewIdentityEntry('species', draft.race)
    ? 0 : speciesSpeed(draft.race, draft.ruleset)) || 30;
  sheet.combat.hitDiceTotal = clamp(num(draft.level, 1), 1, 20);
  sheet.combat.maxHp = hp;
  sheet.combat.curHp = hp;
  sheet.combat.ac = armorClassFor(draft.armor, abilityMod(scores.dex));
  sheet.combat.acParts = armorClassParts(draft.armor, abilityMod(scores.dex));
  sheet.attacks = draft.attacks.map((attack) => ({ ...attack }));
  sheet.inventory = draft.inventory.map((item) => ({ ...item }));
  sheet.tools = (draft.tools || [])
    .map((name) => ({ id: uid(), name: String(name || '').trim().slice(0, 60) }))
    .filter((item) => item.name);
  sheet.languages = (draft.languages || [])
    .map((name) => ({ id: uid(), name: String(name || '').trim().slice(0, 60) }))
    .filter((item) => item.name);
  const grantedNames = (names, list) => (Array.isArray(names) ? names : []).filter((name) => listHasName(list, name));
  sheet.meta.toolGrants = {
    background: grantedNames(draft.toolGrants && draft.toolGrants.background, sheet.tools),
    species: grantedNames(draft.toolGrants && draft.toolGrants.species, sheet.tools),
    subclass: grantedNames(draft.toolGrants && draft.toolGrants.subclass, sheet.tools),
  };
  sheet.meta.languageGrants = {
    background: grantedNames(draft.languageGrants && draft.languageGrants.background, sheet.languages),
    species: grantedNames(draft.languageGrants && draft.languageGrants.species, sheet.languages),
    subclass: grantedNames(draft.languageGrants && draft.languageGrants.subclass, sheet.languages),
  };
  sheet.spellcasting.ability = info.spellAbility || 'int';
  // A new character has no hand-set slots, so the class table fills them.
  applySlotProposal(sheet, slotProposal(sheet.meta.className, sheet.meta.level, sheet.meta.ruleset));
  sheet.spellcasting.spells = draft.spells.map((spell) => ({ ...spell }));
  sheet.features = draft.features.filter((entry) => entry.on).map((entry) => ({
    id: uid(),
    name: entry.feature.name,
    notes: [`${entry.feature.className} ${entry.feature.level}`.trim(), entry.feature.subclass, entry.feature.desc]
      .filter(Boolean).join(' · '),
    srd: entry.feature.name,
  }));

  if (hasCharacter) pushRestorePoint('Before character build', state);
  lastEditAt = Date.now();
  state = sheet;
  rolls = [];
  hasCharacter = true;
  startPrompt = false;
  commit();
  closeBuilder();
  toast(`${name} created`, `${sheet.meta.className} ${sheet.meta.level} · ${hp} HP · ${sheet.attacks.length} attack${sheet.attacks.length === 1 ? '' : 's'}`);
}

/* ----------------------------- events ----------------------------- */

builderOverlay.addEventListener('click', (event) => {
  const button = event.target.closest('[data-builder-action], [data-builder-class], [data-builder-skill], [data-builder-add], [data-builder-remove], [data-build-action], [data-origin-mode]');
  if (!button) {
    if (event.target === builderOverlay) closeBuilder();
    return;
  }
  const draft = builderDraft;
  if (!draft) return;

  if (button.dataset.builderAction === 'close') closeBuilder();
  else if (button.dataset.builderAction === 'back') builderGo(-1);
  else if (button.dataset.builderAction === 'next') {
    if (draft.step === 1 && !buildValid(draft.abilities)) return;
    builderGo(1);
  } else if (button.dataset.builderAction === 'create') applyBuilder();
  else if (button.dataset.builderClass) builderSetClass(button.dataset.builderClass);
  else if (button.dataset.builderSkill) builderToggleSkill(button.dataset.builderSkill);
  else if (button.dataset.builderAdd) {
    const row = button.closest('.builder-pick');
    const magic = row ? row.querySelector('[data-builder-magic]') : null;
    builderAdd(button.dataset.builderAdd, button.dataset.name, magic ? num(magic.value) : 0);
  } else if (button.dataset.builderRemove) builderRemove(button.dataset.builderRemove, button.dataset.name);
  else if (button.dataset.originMode && draft.step === 1) {
    draft.origin.mode = button.dataset.originMode === 'three' ? 'three' : 'two';
    if (draft.origin.mode !== 'three') draft.origin.third = '';
    builderFocus = `[data-origin-mode="${draft.origin.mode}"]`;
    renderBuilder();
  } else if (button.dataset.buildAction === 'method' && draft.step === 1) builderSwitchMethod(button.dataset.method);
  else if (button.dataset.buildAction === 'step' && draft.step === 1) {
    const ability = button.dataset.ability;
    const delta = num(button.dataset.delta);
    draft.abilities.scores[ability] = clamp(num(draft.abilities.scores[ability]) + delta, POINT_BUY_MIN, POINT_BUY_MAX);
    builderFocus = `[data-build-action="step"][data-ability="${ability}"][data-delta="${delta}"]`;
    renderBuilder();
  }
});

builderOverlay.addEventListener('input', (event) => {
  const draft = builderDraft;
  if (!draft) return;
  const field = event.target.closest('[data-builder-field]');
  if (field) {
    const key = field.dataset.builderField;
    if (key === 'name') {
      draft[key] = field.value;
      return;
    }
    if (key === 'race') {
      draft.origin = { mode: 'two', first: '', second: '', third: '' };
      draft.speciesChoice = '';
      if (field.value !== '__other') {
        draft.race = field.value;
        builderApplyIdentityGrants(draft, 'species', homebrewIdentityEntry('species', draft.race));
        // The species can bring a subrace/lineage picker with it.
        renderBuilder();
        return;
      }
      const entered = window.prompt('Species', draft.race || '');
      const name = String(entered || '').trim();
      if (name) draft.race = name;
      builderApplyIdentityGrants(draft, 'species', homebrewIdentityEntry('species', draft.race));
      // Re-render so the select shows the typed name instead of "Other…".
      builderFocus = '[data-builder-field="race"]';
      renderBuilder();
      return;
    }
    if (key === 'background') {
      draft.origin = { mode: 'two', first: '', second: '', third: '' };
      if (field.value !== '__other') {
        draft.background = field.value;
        builderApplyIdentityGrants(draft, 'background', srdBackground(draft.background, draft.ruleset));
        return;
      }
      const entered = window.prompt('Background', draft.background || '');
      const name = String(entered || '').trim();
      if (name) draft.background = name;
      builderApplyIdentityGrants(draft, 'background', srdBackground(draft.background, draft.ruleset));
      // Re-render so the select shows the typed name instead of "Other…".
      builderFocus = '[data-builder-field="background"]';
      renderBuilder();
      return;
    }
    if (key === 'alignment') {
      if (field.value !== '__other') {
        draft.alignment = field.value;
        return;
      }
      const entered = window.prompt('Alignment', draft.alignment || '');
      const name = String(entered || '').trim();
      if (name) draft.alignment = name;
      // Re-render so the select shows the typed alignment instead of "Other…".
      builderFocus = '[data-builder-field="alignment"]';
      renderBuilder();
      return;
    }
    if (key === 'subclass') {
      if (field.value !== '__other') {
        draft.subclass = field.value;
        builderApplyIdentityGrants(draft, 'subclass', homebrewIdentityEntry('subclass', draft.subclass));
        return;
      }
      const entered = window.prompt('Subclass', draft.subclass || '');
      const name = String(entered || '').trim();
      if (name) draft.subclass = name;
      builderApplyIdentityGrants(draft, 'subclass', homebrewIdentityEntry('subclass', draft.subclass));
      // Re-render so the select shows the typed subclass instead of "Other…".
      builderFocus = '[data-builder-field="subclass"]';
      renderBuilder();
      return;
    }
    if (key === 'speciesChoice') {
      draft.speciesChoice = field.value;
      builderFocus = '[data-builder-field="speciesChoice"]';
      renderBuilder();
      return;
    }
    if (key === 'wq' || key === 'gq' || key === 'sq' || key === 'sl') {
      draft[key] = field.value;
      // Only the results list is rebuilt: replacing the field mid-typing would
      // drop focus and could swallow the characters still being typed.
      builderSearchRefresh(key === 'sl' ? 'sq' : key);
      return;
    }
    if (key === 'level') {
      draft.level = clamp(Math.round(num(field.value, 1)), 1, 20);
      draft.featureKey = '';
      builderFocus = '[data-builder-field="level"]';
      renderBuilder();
      return;
    }
    if (key === 'ruleset') {
      draft.ruleset = field.value;
      draft.featureKey = '';
      draft.speciesChoice = '';
      draft.origin = { mode: 'two', first: '', second: '', third: '' };
      // Background grants differ between printings, so re-read the chosen one.
      builderApplyIdentityGrants(draft, 'background', srdBackground(draft.background, draft.ruleset));
      builderFocus = '[data-builder-field="ruleset"]';
      renderBuilder();
      loadSrdData(draft.ruleset).then(() => {
        if (!builderDraft || builderDraft.ruleset !== field.value) return;
        builderDraft.featureKey = '';
        renderBuilder();
      }).catch(() => {});
      return;
    }
  }
  const ability = event.target.closest('[data-build-ability]');
  if (ability && draft.step === 1 && draft.abilities.method === 'manual') {
    const key = ability.dataset.buildAbility;
    draft.abilities.scores[key] = ability.value === '' ? '' : num(ability.value);
    updateBuilderStatus();
  }
});

builderOverlay.addEventListener('change', (event) => {
  const draft = builderDraft;
  if (!draft) return;
  const originAbility = event.target.closest('[data-origin-ability]');
  if (originAbility && draft.step === 1) {
    draft.origin[originAbility.dataset.originAbility] = originAbility.value;
    builderFocus = `[data-origin-ability="${originAbility.dataset.originAbility}"]`;
    renderBuilder();
    return;
  }
  const ability = event.target.closest('[data-build-ability]');
  if (ability && draft.step === 1 && draft.abilities.method === 'array') {
    const key = ability.dataset.buildAbility;
    draft.abilities.scores[key] = ability.value === '' ? '' : num(ability.value);
    builderFocus = `[data-build-ability="${key}"]`;
    renderBuilder();
    return;
  }
  const feature = event.target.closest('[data-builder-feature]');
  if (feature) {
    const index = num(feature.dataset.builderFeature);
    if (draft.features[index]) draft.features[index].on = feature.checked;
    const count = builderOverlay.querySelector('[data-builder-feature-count]');
    if (count) count.textContent = `${draft.features.filter((entry) => entry.on).length} of ${draft.features.length}`;
  }
});

/* ------------------------------------------------------------------ */
/* Levelling up                                                       */
/* ------------------------------------------------------------------ */

const levelOverlay = document.createElement('div');
levelOverlay.className = 'history-overlay levelup-overlay';
levelOverlay.hidden = true;
document.body.append(levelOverlay);

const asiOverlay = document.createElement('div');
asiOverlay.className = 'history-overlay asi-overlay';
asiOverlay.hidden = true;
document.body.append(asiOverlay);

let levelDraft = null;
let asiDraft = null;

function hitDieFaces(die) {
  const faces = Number(String(die || '').replace(/[^0-9]/g, ''));
  return [4, 6, 8, 10, 12].includes(faces) ? faces : 10;
}

function hitDieAverage(die) {
  return Math.floor(hitDieFaces(die) / 2) + 1;
}

/** Hit points gained per level: the die's average plus the Constitution modifier, never below 1. */
function levelUpHp(die, conModifier) {
  return Math.max(1, hitDieAverage(die) + Math.round(num(conModifier)));
}

/** The class feature and feat that hand out a score increase. */
function isAsiFeature(feature) {
  return /ability score improvement/i.test(String(feature && feature.name || '').trim());
}

/** An ability's full name, for the level-up dialog and its toasts. */
function abilityLabel(key) {
  const ability = ABILITIES.find((entry) => entry.key === key);
  return ability ? ability.label : String(key || '').toUpperCase();
}

/**
 * The score increases an Ability Score Improvement asks for: +2 to one ability,
 * or +1 to two. A missing choice is "not now", not an error, so the dialog lets
 * a reader apply the feature later; an incomplete choice is an error it shows
 * before anything is written.
 */
function asiGains(asi) {
  const choice = isObject(asi) ? asi : {};
  const first = String(choice.first || '').trim();
  const second = String(choice.second || '').trim();
  const mode = choice.mode === 'two' ? 'two' : choice.mode === 'one' ? 'one' : 'none';
  if (mode === 'none') return { gains: {}, error: '' };
  if (mode === 'one') {
    if (!first) return { gains: {}, error: 'Choose the ability to raise by 2.' };
    return { gains: { [first]: 2 }, error: '' };
  }
  if (!first || !second) return { gains: {}, error: 'Choose two different abilities.' };
  if (first === second) return { gains: {}, error: 'Choose two different abilities.' };
  return { gains: { [first]: 1, [second]: 1 }, error: '' };
}

/** The abilities an ASI would push past 20; the class feature caps a score there. */
function asiOverCap(gains, scores, cap = 20) {
  return Object.keys(gains || {})
    .filter((key) => num(scores && scores[key]) + num(gains[key]) > num(cap));
}

function asiAbilityOptions(selected) {
  return ABILITIES.map((ability) => `<option value="${ability.key}" ${ability.key === selected ? 'selected' : ''}>${esc(ability.label)} ${num(state.abilities[ability.key])}</option>`).join('');
}

/** "Strength 15 → 17 · Dexterity 13 → 14" for the dialog and the toast. */
function asiSummary(gains, scores) {
  return Object.entries(gains || {})
    .map(([key, add]) => `${abilityLabel(key)} ${num(scores && scores[key])} → ${num(scores && scores[key]) + num(add)}`)
    .join(' · ');
}

/**
 * Whether a feature belongs to the subclass the sheet picked. A feature with no
 * subclass is the class's own and always applies; a feature tagged with one is
 * offered only to that subclass, so a Champion is not offered another
 * archetype's features. A homebrew subclass matches none of the SRD's tags.
 */
function featureInSubclass(feature, subclass) {
  const own = String((feature || {}).subclass || '').trim().toLowerCase();
  if (!own) return true;
  const chosen = String(subclass || '').trim().toLowerCase();
  return !!chosen && own === chosen;
}

/** The SRD class features for one class at one level, minus other subclasses'. */
function classFeaturesAt(features, className, level, subclass) {
  const wanted = String(className || '').trim().toLowerCase();
  if (!wanted) return [];
  return (features || []).filter((feature) => String(feature.className || '').trim().toLowerCase() === wanted
    && num(feature.level) === num(level)
    && featureInSubclass(feature, subclass));
}

/** Every SRD feature for one class at or below a level, oldest first. */
function classFeaturesUpTo(features, className, level, subclass) {
  const wanted = String(className || '').trim().toLowerCase();
  if (!wanted) return [];
  return (features || [])
    .filter((feature) => String(feature.className || '').trim().toLowerCase() === wanted
      && num(feature.level) <= num(level)
      && featureInSubclass(feature, subclass))
    .sort((a, b) => num(a.level) - num(b.level) || String(a.name).localeCompare(String(b.name)));
}

/** A loose name key, so "Action  Surge" and "action surge" are the same feature. */
function featureNameKey(value) {
  return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/*
 * Features the SRD renamed between printings. 5.2.1 spells the scaling rows
 * out — "Action Surge (one use)", "Indomitable (one use)", "Mystic Arcanum
 * (level 6 spell)" — where 5.1 leaves the first tier unqualified. A sheet
 * saved before the rename still records the short name, so both spellings key
 * to the same feature; each later tier keeps its own key, so a Fighter still
 * meets Indomitable (two uses) at level 13.
 */
const FEATURE_NAME_ALIASES = {
  'action surge': 'action surge (1 use)',
  'action surge (one use)': 'action surge (1 use)',
  'action surge (two uses)': 'action surge (2 uses)',
  indomitable: 'indomitable (1 use)',
  'indomitable (one use)': 'indomitable (1 use)',
  'indomitable (two uses)': 'indomitable (2 uses)',
  'indomitable (three uses)': 'indomitable (3 uses)',
  'mystic arcanum': 'mystic arcanum (level 6 spell)',
  'mystic arcanum (6th level)': 'mystic arcanum (level 6 spell)',
  'mystic arcanum (7th level)': 'mystic arcanum (level 7 spell)',
  'mystic arcanum (8th level)': 'mystic arcanum (level 8 spell)',
  'mystic arcanum (9th level)': 'mystic arcanum (level 9 spell)',
};

/** Name key for matching a sheet's features against the SRD data. */
function featureMatchKey(value) {
  const key = featureNameKey(value);
  return FEATURE_NAME_ALIASES[key] || key;
}

/**
 * SRD features at or below a level that the sheet does not record yet.
 * Repeats (Ability Score Improvement, Expertise) are listed once, at the level
 * they first appear, and option groups such as "Fighting Style: Archery" or
 * "Eldritch Invocation: Agonizing Blast" collapse to one entry — the base
 * feature when the SRD has one, otherwise the first option — so a catch-up
 * list stays short and applying it doesn't add every choice at once.
 */
function featureGroupKey(name) {
  const key = featureNameKey(name);
  const cut = key.indexOf(':');
  return cut > 0 ? key.slice(0, cut).trim() : key;
}

function missingClassFeatures(features, className, level, known, subclass) {
  const seen = new Set();
  (known || []).forEach((name) => {
    const key = featureMatchKey(name);
    if (key) seen.add(key);
    const group = featureGroupKey(name);
    if (group) seen.add(group);
  });
  const missing = [];
  classFeaturesUpTo(features, className, level, subclass).forEach((feature) => {
    const key = featureMatchKey(feature.name);
    const group = featureGroupKey(feature.name);
    if (!key || seen.has(key) || seen.has(group)) return;
    seen.add(key);
    seen.add(group);
    missing.push(feature);
  });
  return missing;
}

/** Hit Dice total a character of this level should have; levelling repairs drift. */
function hitDiceForLevel(level) {
  return clamp(num(level), 1, 20);
}

function levelUpLabel(meta) {
  const level = clamp(num(meta.level, 1), 1, 20);
  return level >= 20 ? 'Level 20 · maximum' : `Level up to ${level + 1}`;
}

function featureListMarkup(list, group) {
  return list.map((feature, index) => `
    <li>
      <label>
        <input type="checkbox" data-level-feature="${group}:${index}" checked>
        <span>
          <strong>${esc(feature.name)}${feature.subclass ? ` <span class="levelup-level">${esc(feature.subclass)}</span>` : ''}${group === 'catchup' ? ` <span class="levelup-level">L${num(feature.level)}</span>` : ''}</strong>
          <p>${esc(String(feature.desc || '').slice(0, 240))}${String(feature.desc || '').length > 240 ? '…' : ''}</p>
        </span>
      </label>
    </li>`).join('');
}

function renderLevelUp() {
  if (!levelDraft) {
    levelOverlay.innerHTML = '';
    return;
  }
  const { from, to, features, missing, loading } = levelDraft;
  const typed = document.getElementById('levelup-hp');
  const hp = typed ? typed.value : levelDraft.hp;
  const con = abilityMod(state.abilities.con);
  const before = profBonus(from);
  const after = profBonus(to);
  const className = String(state.meta.className || '').trim() || 'your class';
  const subclass = String(state.meta.subclass || '').trim();
  const shownSubclass = subclass || String(levelDraft.subclassChoice || '').trim();
  const subclassChoices = srdSubclasses(className, rulesetKey());
  const offersSubclass = !subclass && to >= subclassLevel(className, rulesetKey()) && subclassChoices.length > 0;
  const hasAsi = features.some((feature) => /ability score improvement/i.test(feature.name));
  const renamed = subclassRename(className, shownSubclass, rulesetKey());
  const diceNow = num(state.combat.hitDiceTotal);
  const diceNext = hitDiceForLevel(to);
  const slotsNow = slotSummary(state.spellcasting.slots);
  const proposal = slotProposal(state.meta.className, to, rulesetKey());
  // Preview what Apply will write rather than the raw table: an edited total is
  // kept, so it must not be shown as changing.
  const plan = slotPlan(state, proposal);
  const slotsNext = slotSummary(plan.slots);
  const pactNow = num((state.spellcasting.pact || {}).total);
  const pactNext = num(plan.pact.total);
  const changeLine = (now, next) => (now === next ? esc(next) : `${esc(now || '—')} → ${esc(next)}`);
  const asi = isObject(levelDraft.asi) ? levelDraft.asi : { mode: 'none', first: '', second: '' };
  const asiPlan = asiGains(asi);
  const asiCap = asiOverCap(asiPlan.gains, state.abilities);
  const asiBlocked = Boolean(asiPlan.error || asiCap.length);
  const scoresAfter = { ...state.abilities };
  Object.entries(asiPlan.gains).forEach(([key, add]) => { scoresAfter[key] = num(scoresAfter[key]) + add; });
  // An ASI that raises the spellcasting ability moves a 2014 allowance too, so
  // the preview reads the modifier the sheet would have after Apply.
  const castingAbility = state.spellcasting.ability || 'int';
  const allowance = spellAllowanceChange(className, from, to, rulesetKey(),
    abilityMod(state.abilities[castingAbility]), abilityMod(scoresAfter[castingAbility]));
  const spellLevelNow = maxSpellLevel(className, from, rulesetKey());
  const spellLevelNext = maxSpellLevel(className, to, rulesetKey());
  const masteryNow = masteryAllowance(className, from, rulesetKey());
  const masteryNext = masteryAllowance(className, to, rulesetKey());

  levelOverlay.innerHTML = `
    <div class="history-panel levelup-panel" role="dialog" aria-modal="true" aria-labelledby="levelup-title">
      <div class="history-head">
        <div>
          <h2 id="levelup-title">Level up</h2>
          <p class="hint">${esc(className)}${shownSubclass ? ` · ${esc(shownSubclass)}` : ''} ${from} → ${to} · ${esc(RULESETS[rulesetKey()].label)}</p>
        </div>
        <button type="button" class="icon-btn" data-level-action="close" aria-label="Close level up">×</button>
      </div>
      <div class="levelup-body">
        <ul class="levelup-changes">
          ${before !== after ? `<li><span>Proficiency bonus</span><strong>${fmt(before)} → ${fmt(after)}</strong></li>` : ''}
          <li><span>Hit dice</span><strong>${diceNow} → ${diceNext}</strong></li>
          ${slotsNext ? `<li><span>Spell slots</span><strong>${changeLine(slotsNow, slotsNext)}</strong></li>` : ''}
          ${pactNext ? `<li><span>Pact Magic</span><strong>${changeLine(pactNow, pactNext)}</strong></li>` : ''}
          ${allowance && allowance.now !== allowance.next ? `<li><span>${esc(allowance.label)}</span><strong>${allowance.now} → ${allowance.next}</strong></li>` : ''}
          ${allowance && allowance.cantripsNow !== allowance.cantripsNext ? `<li><span>Cantrips</span><strong>${allowance.cantripsNow} → ${allowance.cantripsNext}</strong></li>` : ''}
          ${spellLevelNext !== null && spellLevelNext > num(spellLevelNow) ? `<li><span>Spell level</span><strong>${num(spellLevelNow)} → ${spellLevelNext}</strong></li>` : ''}
          ${masteryNext > masteryNow ? `<li><span>Weapon mastery</span><strong>${masteryNow} → ${masteryNext}</strong></li>` : ''}
        </ul>
        ${allowance && allowance.changed ? '<p class="hint levelup-spells">Pick the spells that fill the new allowance on the Spellcasting card — this dialog does not choose them.</p>' : ''}
        ${diceNow === from ? '' : `<p class="hint levelup-fix">This sheet had ${diceNow} Hit ${diceNow === 1 ? 'Die' : 'Dice'} at level ${from}; levelling sets the total to your level, ${diceNext}.</p>`}
        <label class="levelup-hp">
          <span class="label">Hit points gained</span>
          <input type="number" id="levelup-hp" min="1" step="1" value="${esc(hp)}" aria-label="Hit points gained">
          <span class="hint">${esc(state.combat.hitDie || 'd10')} average ${hitDieAverage(state.combat.hitDie)} ${con >= 0 ? '+' : '−'} ${Math.abs(con)} CON — or type what you rolled</span>
        </label>
        <div>
          <h3>New at level ${to}</h3>
          ${offersSubclass ? `<div class="levelup-subclass-pick">
            <label><span class="label">Choose a subclass</span>
              <select data-level-subclass aria-label="Subclass">
                <option value="">Choose later</option>
                ${subclassChoices.map((name) => `<option value="${esc(name)}" ${name === levelDraft.subclassChoice ? 'selected' : ''}>${esc(name)}</option>`).join('')}
              </select>
            </label>
            <p class="hint">This level grants the subclass. Choosing it here adds its features to the list and to the sheet.</p>
          </div>` : ''}
          ${renamed ? `<p class="hint levelup-subclass"><strong>${esc(renamed.from)}</strong> is the ${esc(RULESETS[renamed.fromRuleset].label)} name for this ${esc(className)} subclass. This sheet uses ${esc(RULESETS[renamed.toRuleset].label)}, where it is <strong>${esc(renamed.to)}</strong> — choose that on the identity card to see its features.</p>` : ''}
          ${features.length
    ? `<ul class="levelup-features">${featureListMarkup(features, 'new')}</ul>`
    : `<p class="hint">${loading ? 'Looking up your class features…' : `The SRD has nothing for ${esc(className)} at level ${to} — add anything else on the sheet.`}</p>`}
          ${!subclass && !offersSubclass && !loading && subclassChoices.length
    ? '<p class="hint">Subclass features need a subclass chosen on the identity card.</p>' : ''}
          ${hasAsi ? `
          <div class="levelup-asi">
            <h4>Ability Score Improvement</h4>
            <p class="hint">Raise one ability by 2, or two abilities by 1. Leave it for later to apply it on the Ability Scores card instead.</p>
            <div class="levelup-asi-modes" role="group" aria-label="Ability Score Improvement">
              ${[['none', 'Leave for later'], ['one', '+2 one ability'], ['two', '+1 two abilities']]
    .map(([mode, label]) => `<button type="button" class="chip ${asi.mode === mode ? 'active' : ''}"
                data-level-asi-mode="${mode}" aria-pressed="${asi.mode === mode}">${label}</button>`).join('')}
            </div>
            ${asi.mode === 'one' ? `
              <div class="levelup-asi-picks">
                <label>Ability
                  <select data-level-asi="first" aria-label="Ability to raise by 2">
                    <option value="">Choose…</option>
                    ${asiAbilityOptions(asi.first)}
                  </select>
                </label>
              </div>` : ''}
            ${asi.mode === 'two' ? `
              <div class="levelup-asi-picks">
                <label>First
                  <select data-level-asi="first" aria-label="First ability to raise by 1">
                    <option value="">Choose…</option>
                    ${asiAbilityOptions(asi.first)}
                  </select>
                </label>
                <label>Second
                  <select data-level-asi="second" aria-label="Second ability to raise by 1">
                    <option value="">Choose…</option>
                    ${asiAbilityOptions(asi.second)}
                  </select>
                </label>
              </div>` : ''}
            ${asiPlan.error ? `<p class="hint levelup-asi-error">${esc(asiPlan.error)}</p>` : ''}
            ${asiCap.length ? `<p class="hint levelup-asi-error">${esc(asiCap.map(abilityLabel).join(', '))} would go above 20 — pick another ability.</p>` : ''}
            ${!asiBlocked && Object.keys(asiPlan.gains).length ? `<p class="levelup-asi-summary">${esc(asiSummary(asiPlan.gains, state.abilities))}</p>` : ''}
          </div>` : ''}
        </div>
        ${missing.length
    ? `<div class="levelup-catchup">
          <h3>Catch-up · levels 1–${from}</h3>
          <p class="hint">SRD features for ${esc(className)} you haven't recorded yet. Untick any you don't use.</p>
          <ul class="levelup-features">${featureListMarkup(missing, 'catchup')}</ul>
        </div>`
    : (loading ? '' : `<p class="hint">Nothing missing at or below level ${from}.</p>`)}
      </div>
      <div class="levelup-foot">
        <button type="button" class="btn small" data-level-action="close">Cancel</button>
        <button type="button" class="btn primary" data-level-action="apply" ${asiBlocked ? 'disabled' : ''}>Level up to ${to}</button>
      </div>
    </div>`;
}

/** Fill the dialog's feature lists for a subclass (or none) from the loaded SRD. */
function fillLevelFeatures(subclass) {
  if (!levelDraft) return;
  const data = srdData();
  const libraryFeatures = featureLibrary(data ? data.features : []);
  levelDraft.features = classFeaturesAt(libraryFeatures, state.meta.className, levelDraft.to, subclass);
  // Anything the sheet already records — by SRD tag or typed name — is not a gap.
  // Features arriving at the new level count as known so they are never listed twice.
  const known = [];
  state.features.forEach((feature) => {
    if (feature.srd) known.push(feature.srd);
    if (feature.name) known.push(feature.name);
  });
  levelDraft.features.forEach((feature) => known.push(feature.name));
  levelDraft.missing = missingClassFeatures(libraryFeatures, state.meta.className, levelDraft.from, known, subclass);
  levelDraft.loading = false;
  if (!levelOverlay.hidden) renderLevelUp();
}

function openLevelUp() {
  const from = clamp(num(state.meta.level, 1), 1, 20);
  if (from >= 20) {
    toast('Already level 20', 'There is nowhere left to climb.');
    return;
  }

  levelDraft = {
    from,
    to: from + 1,
    hp: levelUpHp(state.combat.hitDie, abilityMod(state.abilities.con)),
    features: [],
    missing: [],
    asi: { mode: 'none', first: '', second: '' },
    subclassChoice: String(state.meta.subclass || '').trim(),
    loading: true,
  };
  renderLevelUp();
  levelOverlay.hidden = false;
  document.body.style.overflow = 'hidden';

  loadSrdData().then(() => {
    if (levelDraft) fillLevelFeatures(levelDraft.subclassChoice);
  }).catch(() => {
    if (!levelDraft) return;
    levelDraft.loading = false;
    if (!levelOverlay.hidden) renderLevelUp();
  });
}

/* The HP the reader typed survives a dialog re-render, such as an ASI choice. */
function captureLevelHp() {
  const field = document.getElementById('levelup-hp');
  if (field && levelDraft) levelDraft.hp = field.value;
}

function closeLevelUp() {
  if (levelOverlay.hidden) return;
  levelOverlay.hidden = true;
  document.body.style.overflow = '';
  levelDraft = null;
  const trigger = document.querySelector('[data-action="level-up"]');
  if (trigger) trigger.focus();
}

/**
 * The ASI the Feats library and a feature row can apply at any time, separate
 * from levelling. It shares the level-up rules: +2 one ability or +1 to two,
 * two different abilities, and no score above 20.
 */
function renderAsiDialog() {
  if (!asiDraft) return;
  const asi = asiDraft.asi;
  const plan = asiGains(asi);
  const cap = asiOverCap(plan.gains, state.abilities);
  const blocked = Boolean(plan.error || cap.length);
  const pick = (which, label) => `<label>${label}
      <select data-asi-ability="${which}" aria-label="${label}">
        <option value="">Choose…</option>
        ${asiAbilityOptions(asi[which])}
      </select>
    </label>`;
  asiOverlay.innerHTML = `
    <div class="history-panel asi-panel" role="dialog" aria-modal="true" aria-labelledby="asi-title">
      <div class="history-head">
        <div>
          <h2 id="asi-title">Ability Score Improvement</h2>
          <p class="hint">${esc(asiDraft.source)} · raise one ability by 2, or two abilities by 1.</p>
        </div>
        <button type="button" class="icon-btn" data-asi-action="close" aria-label="Close ability increase">×</button>
      </div>
      <div class="levelup-body">
        <div class="build-methods" role="group" aria-label="Ability Score Improvement">
          ${[['one', '+2 one ability'], ['two', '+1 two abilities']].map(([value, label]) => `<button type="button" class="chip ${asi.mode === value ? 'active' : ''}"
            data-asi-mode="${value}" aria-pressed="${asi.mode === value}">${label}</button>`).join('')}
        </div>
        <div class="levelup-asi-picks">
          ${pick('first', asi.mode === 'two' ? 'First +1' : 'Ability')}
          ${asi.mode === 'two' ? pick('second', 'Second +1') : ''}
        </div>
        ${plan.error ? `<p class="hint levelup-asi-error">${esc(plan.error)}</p>` : ''}
        ${cap.length ? `<p class="hint levelup-asi-error">${esc(cap.map(abilityLabel).join(', '))} would go above 20 — pick another ability.</p>` : ''}
        ${!blocked && Object.keys(plan.gains).length ? `<p class="levelup-asi-summary">${esc(asiSummary(plan.gains, state.abilities))}</p>` : ''}
        <p class="hint">This changes the sheet's scores. Apply it once; Undo can reverse it.</p>
      </div>
      <div class="levelup-foot">
        <button type="button" class="btn small" data-asi-action="close">Cancel</button>
        <button type="button" class="btn primary" data-asi-action="apply" ${blocked ? 'disabled' : ''}>Raise scores</button>
      </div>
    </div>`;
}

function openAsiDialog(source) {
  asiDraft = {
    source: String(source || 'Ability Score Improvement'),
    asi: { mode: 'one', first: '', second: '' },
  };
  renderAsiDialog();
  asiOverlay.hidden = false;
  document.body.style.overflow = 'hidden';
  const first = asiOverlay.querySelector('[data-asi-mode]');
  if (first) first.focus();
}

function closeAsiDialog() {
  if (asiOverlay.hidden) return;
  asiOverlay.hidden = true;
  asiDraft = null;
  document.body.style.overflow = srdOverlay.hidden && levelOverlay.hidden ? '' : 'hidden';
}

function applyAsiDialog() {
  if (!asiDraft) return;
  const plan = asiGains(asiDraft.asi);
  if (plan.error) {
    toast('Ability Score Improvement', plan.error);
    return;
  }
  const over = asiOverCap(plan.gains, state.abilities);
  if (over.length) {
    toast('Ability Score Improvement', `${over.map(abilityLabel).join(', ')} can’t go above 20 — lower it on the Ability Scores card, or pick another ability.`);
    return;
  }
  const before = { ...state.abilities };
  pushRestorePoint('Before ability increase', state);
  Object.entries(plan.gains).forEach(([key, add]) => {
    state.abilities[key] = num(state.abilities[key]) + add;
  });
  lastEditAt = Date.now();
  const summary = asiSummary(plan.gains, before);
  commit();
  closeAsiDialog();
  toast('Ability scores raised', summary);
}

asiOverlay.addEventListener('click', (event) => {
  const mode = event.target.closest('[data-asi-mode]');
  if (mode && asiDraft) {
    asiDraft.asi.mode = mode.dataset.asiMode === 'two' ? 'two' : 'one';
    if (asiDraft.asi.mode !== 'two') asiDraft.asi.second = '';
    renderAsiDialog();
    return;
  }
  const action = event.target.closest('[data-asi-action]');
  if (action) {
    if (action.dataset.asiAction === 'apply') applyAsiDialog();
    else closeAsiDialog();
    return;
  }
  if (event.target === asiOverlay) closeAsiDialog();
});

asiOverlay.addEventListener('change', (event) => {
  const field = event.target.closest('[data-asi-ability]');
  if (!field || !asiDraft) return;
  asiDraft.asi[field.dataset.asiAbility] = field.value;
  renderAsiDialog();
});

/** Every ticked feature in the dialog, from the new level and the catch-up list. */
function levelUpPicked() {
  if (!levelDraft) return [];
  const picked = [];
  levelOverlay.querySelectorAll('[data-level-feature]').forEach((box) => {
    if (!box.checked) return;
    const [group, index] = String(box.dataset.levelFeature || '').split(':');
    const list = group === 'catchup' ? levelDraft.missing : levelDraft.features;
    const feature = list[num(index)];
    if (feature) picked.push(feature);
  });
  return picked;
}

function applyLevelUp() {
  if (!levelDraft) return;
  const { to } = levelDraft;
  const asiPlan = asiGains(levelDraft.asi);
  if (asiPlan.error) {
    toast('Ability Score Improvement', asiPlan.error);
    return;
  }
  const overCap = asiOverCap(asiPlan.gains, state.abilities);
  if (overCap.length) {
    toast('Ability Score Improvement', `${overCap.map(abilityLabel).join(', ')} can’t go above 20 — lower it on the Ability Scores card, or pick another ability.`);
    return;
  }
  const hpField = document.getElementById('levelup-hp');
  const hp = Math.max(1, Math.round(num(hpField ? hpField.value : levelDraft.hp, levelDraft.hp)));
  const picked = levelUpPicked();

  pushRestorePoint('Before level up', state);
  lastEditAt = Date.now();
  // A subclass chosen in this dialog becomes the sheet's before its features
  // are added, so the class, the subclass and its features move together.
  const chosenSubclass = String(levelDraft.subclassChoice || '').trim();
  if (!state.meta.subclass && chosenSubclass) {
    state.meta.subclass = chosenSubclass;
    applyIdentityGrants('subclass', homebrewIdentityEntry('subclass', chosenSubclass));
  }
  // Copy the scores: the ASI below changes them, and the attack sync compares
  // against what the sheet had before this level.
  const previousRolls = { scores: { ...state.abilities }, level: state.meta.level };
  state.meta.level = to;
  Object.entries(asiPlan.gains).forEach(([key, add]) => {
    state.abilities[key] = num(state.abilities[key]) + add;
  });
  state.combat.maxHp = Math.max(0, num(state.combat.maxHp) + hp);
  state.combat.curHp = Math.max(0, num(state.combat.curHp) + hp);
  if (num(state.combat.curHp) > 0) clearDeathSaves(state);
  // Hit Dice track character level, so a sheet that drifted is repaired here.
  state.combat.hitDiceTotal = hitDiceForLevel(to);
  state.combat.hitDiceUsed = clamp(num(state.combat.hitDiceUsed), 0, state.combat.hitDiceTotal);
  // Slots follow the class table; a total the reader edited is left alone.
  applySlotProposal(state, slotProposal(state.meta.className, to, rulesetKey()));
  picked.forEach((feature) => {
    state.features.push({
      id: uid(),
      name: feature.name,
      notes: [`${feature.className} ${feature.level}`.trim(), feature.subclass, feature.desc]
        .filter(Boolean).join(' · '),
      srd: feature.name,
    });
  });
  // Proficiency rises at 5th, 9th, 13th and 17th, so attacks follow the level.
  state.attacks = syncedAttacks(state.attacks, previousRolls,
    { scores: state.abilities, level: state.meta.level }, sheetWeapons());
  journalAdd(state, 'level', `Level ${to}: +${hp} HP${
    Object.keys(asiPlan.gains).length ? `, ${asiSummary(asiPlan.gains, previousRolls.scores)}` : ''}${
    picked.length ? `, ${picked.length} feature${picked.length === 1 ? '' : 's'} added` : ''}`);
  commit();
  closeLevelUp();
  const slots = slotSummary(state.spellcasting.slots);
  toast(`Level ${to}`, [
    `+${hp} HP`,
    Object.keys(asiPlan.gains).length ? asiSummary(asiPlan.gains, previousRolls.scores) : '',
    slots ? `slots ${slots}` : '',
    picked.length ? `${picked.length} feature${picked.length === 1 ? '' : 's'} added` : '',
  ].filter(Boolean).join(' · '));
}

levelOverlay.addEventListener('click', (event) => {
  const asiMode = event.target.closest('[data-level-asi-mode]');
  if (asiMode && levelDraft) {
    captureLevelHp();
    levelDraft.asi.mode = asiMode.dataset.levelAsiMode;
    if (levelDraft.asi.mode !== 'two') levelDraft.asi.second = '';
    renderLevelUp();
    return;
  }
  const action = event.target.closest('[data-level-action]');
  if (action) {
    if (action.dataset.levelAction === 'close') closeLevelUp();
    else if (action.dataset.levelAction === 'apply') applyLevelUp();
    return;
  }
  if (event.target === levelOverlay) closeLevelUp();
});

levelOverlay.addEventListener('change', (event) => {
  if (!levelDraft) return;
  const subclassField = event.target.closest('[data-level-subclass]');
  if (subclassField) {
    captureLevelHp();
    levelDraft.subclassChoice = subclassField.value;
    fillLevelFeatures(levelDraft.subclassChoice);
    return;
  }
  const field = event.target.closest('[data-level-asi]');
  if (!field) return;
  captureLevelHp();
  levelDraft.asi[field.dataset.levelAsi] = field.value;
  renderLevelUp();
});

/*
 * Starting a character is one door, whichever way it is done. The start screen
 * is what a browser with no save opens on, and **New character** on the sheet
 * shows the same screen without touching the saved sheet. Every path out of it
 * — guided build, blank sheet, import — ends on the same editable sheet, so
 * there is no separate "create mode" to be in once a character exists.
 */
function openStart() {
  startPrompt = hasCharacter;
  otherTabSheet = false;
  render();
  window.scrollTo(0, 0);
}

function leaveStart() {
  if (!hasCharacter) return;
  startPrompt = false;
  otherTabSheet = false;
  render();
  window.scrollTo(0, 0);
}

/** Replaces the sheet with a new one; an existing character stays under History. */
function startFromScratch(sheet, reason) {
  // The start screen may have been open while another tab made the first
  // character; adopting it here is what turns the silent overwrite into a
  // question and a History entry.
  adoptSavedCharacter();
  if (hasCharacter) {
    const who = String(state.meta.name || '').trim() || 'Your current character';
    if (!window.confirm(`Start a new character? ${who} is kept under History.`)) return false;
    pushRestorePoint(reason, state);
  }
  lastEditAt = Date.now();
  state = sheet;
  clearUndo();
  rolls = [];
  hasCharacter = true;
  startPrompt = false;
  commit();
  return true;
}

function startBlank() {
  if (!startFromScratch(blankState(), 'Before blank sheet')) return;
  toast('Blank sheet', 'Fill in the identity block, then the rest of the sheet.');
}

/** Opens the file picker; nothing is replaced unless the import is confirmed. */
function startImport() {
  const input = document.getElementById('import-file');
  if (input) input.click();
}

/* ------------------------------------------------------------------ */
/* Views                                                              */
/* ------------------------------------------------------------------ */

/** The XP bar toward the next level; the level itself stays a reader's choice. */
function renderXpProgress() {
  const meta = state.meta;
  const progress = xpProgress(meta.level, meta.xp);
  const level = clamp(Math.round(num(meta.level, 1)), 1, 20);
  const detail = progress.atMax
    ? 'Maximum level'
    : progress.enough
      ? `Enough XP for level ${level + 1}`
      : `${Number(progress.into).toLocaleString()} / ${Number(progress.need).toLocaleString()} XP to level ${level + 1}`;
  return `
        <div class="xp-progress${progress.enough ? ' is-ready' : ''}">
          <div class="xp-progress-head">
            <span class="label">Experience</span>
            <span class="hint">${esc(detail)}</span>
          </div>
          <div class="xp-bar" role="img" aria-label="${esc(detail)}">
            <div class="xp-fill" style="width:${progress.pct}%"></div>
          </div>
        </div>`;
}

function renderIdentity(pb) {
  const dexMod = abilityMod(state.abilities.dex);
  const passive = 10 + skillBonus(SKILLS.find((skill) => skill.key === 'perception'));
  const spell = spellStats();
  const meta = state.meta;

  return `
    <section class="card identity" aria-label="Character identity">
      <div class="identity-main">
        <label class="field">
          <span class="label">Character name</span>
          <input class="name-input" type="text" data-path="meta.name" data-focus-key="meta.name"
            value="${esc(meta.name)}" placeholder="Name your adventurer" aria-label="Character name">
        </label>
        <div class="identity-grid">
          <label class="field"><span class="label">Class</span>
            ${classPicker(meta)}
          </label>
          <label class="field"><span class="label">Level</span>
            <input type="number" min="1" max="20" data-path="meta.level" data-focus-key="meta.level" value="${esc(meta.level)}" aria-label="Level">
          </label>
          <label class="field"><span class="label">Species</span>
            ${racePicker(meta)}
          </label>
          ${speciesChoiceField(meta)}
          <label class="field"><span class="label">Subclass</span>
            ${subclassPicker(meta)}
          </label>
          <label class="field"><span class="label">Background</span>
            ${backgroundPicker(meta)}
          </label>
          <label class="field"><span class="label">Alignment</span>
            ${alignmentPicker(meta)}
          </label>
          <label class="field"><span class="label">Experience</span>
            <input type="number" min="0" step="100" data-path="meta.xp" data-focus-key="meta.xp" value="${esc(meta.xp)}" aria-label="Experience points">
          </label>
          <label class="field"><span class="label">Player</span>
            <input type="text" data-path="meta.player" data-focus-key="meta.player" value="${esc(meta.player)}" aria-label="Player name">
          </label>
          <label class="field"><span class="label">Campaign</span>
            <input type="text" data-path="meta.campaign" data-focus-key="meta.campaign" value="${esc(meta.campaign)}" placeholder="Curse of Strahd" aria-label="Campaign">
          </label>
          <label class="field"><span class="label">Rules</span>
            <select data-path="meta.ruleset" data-focus-key="meta.ruleset" aria-label="Rules edition">
              ${Object.entries(RULESETS).map(([value, ruleset]) => `<option value="${value}" ${rulesetKey() === value ? 'selected' : ''}>${ruleset.label}</option>`).join('')}
            </select>
          </label>
        </div>
        ${subclassNote()}
        <div class="identity-actions">
          <button type="button" class="btn small" data-action="level-up">${levelUpLabel(meta)}</button>
        </div>
        ${renderXpProgress()}
        <p class="ruleset-note">${esc(RULESETS[rulesetKey()].note)}</p>
        ${speciesNote()}
        ${backgroundNote()}
        ${identityHomebrewNote()}
      </div>
      <div class="quick-stats">
        <div class="stat"><span class="stat-label">Proficiency</span><span class="stat-value">${fmt(pb)}</span></div>
        <div class="stat"><span class="stat-label">Initiative</span><span class="stat-value">${fmt(dexMod)}</span></div>
        <div class="stat"><span class="stat-label">Passive Perception</span><span class="stat-value">${passive}</span></div>
        <div class="stat"><span class="stat-label">Spell Save DC</span><span class="stat-value">${spell.dc}</span></div>
      </div>
    </section>`;
}

/* The twelve classes in SRD 5.1 and 5.2 — the same list in both editions. */
const SRD_CLASSES = [
  'Barbarian', 'Bard', 'Cleric', 'Druid', 'Fighter', 'Monk',
  'Paladin', 'Ranger', 'Rogue', 'Sorcerer', 'Warlock', 'Wizard',
];

/**
 * A class picker rather than a free-text box: the sheet shipped as "Fighter",
 * which read as if Fighter were the only class on offer. A class that is not
 * one of the twelve (homebrew, or an older import) is kept as an option so
 * switching to the picker can never quietly rename anyone.
 */
function classPicker(meta) {
  const current = String(meta.className || '').trim();
  const options = !current || SRD_CLASSES.includes(current) ? SRD_CLASSES : [...SRD_CLASSES, current];
  return `<select data-class-picker data-focus-key="meta.className" aria-label="Class">
    ${current ? '' : '<option value="" selected>Choose a class…</option>'}
    ${options.map((name) => `<option value="${esc(name)}" ${name === current ? 'selected' : ''}>${esc(name)}</option>`).join('')}
    <option value="__other">Other…</option>
  </select>`;
}

function pickClass(value) {
  if (value === '__other') {
    const entered = window.prompt('Class name', String(state.meta.className || ''));
    const name = String(entered || '').trim();
    // Cancelled or blank: re-render so the picker falls back to the real class
    // instead of sitting on "Other…".
    if (!name) {
      render();
      return;
    }
    state.meta.className = name;
    commit();
    return;
  }
  if (!value) return;
  state.meta.className = value;
  commit();
}

/*
 * Race is the same kind of picker as class, from the SRD's own list: nine races
 * in SRD 5.1, and the nine species SRD 5.2.1 names in their place — Goliath and
 * Orc in, Half-Elf and Half-Orc out, because the 2024 core rules dropped them.
 * A value the list does not know is kept as an option, so switching editions or
 * opening an older import can never quietly rename anyone.
 *
 * Each entry carries what both printings put in a species' stat block: its
 * walking speed, the range of its darkvision (0 for none), and the named traits
 * with their text. The SRD prints no stat block for a homebrew species, and the
 * sheet's own table is the one it reads, so the data files stay class-and-spell
 * payloads.
 */
const SRD_SPECIES = {
  '2014': [
    {
      name: 'Dwarf', speed: 25, darkvision: 60,
      traits: [
        { name: 'Dwarven Resilience', text: 'You have advantage on saving throws against poison, and you have resistance against poison damage.' },
        { name: 'Dwarven Combat Training', text: 'You have proficiency with the battleaxe, handaxe, light hammer, and warhammer.' },
        { name: 'Tool Proficiency', text: 'You gain proficiency with the artisan’s tools of your choice: smith’s tools, brewer’s supplies, or mason’s tools.' },
        { name: 'Stonecunning', text: 'Whenever you make an Intelligence (History) check related to the origin of stonework, you are considered proficient in the History skill and add double your proficiency bonus to the check, instead of your normal proficiency bonus.' },
      ],
    },
    {
      name: 'Elf', speed: 30, darkvision: 60,
      traits: [
        { name: 'Keen Senses', text: 'You have proficiency in the Perception skill.' },
        { name: 'Fey Ancestry', text: 'You have advantage on saving throws against being charmed, and magic can’t put you to sleep.' },
        { name: 'Trance', text: 'Elves don’t need to sleep. Instead, they meditate deeply, remaining semiconscious, for 4 hours a day. (The Common word for such meditation is “trance.”) While meditating, you can dream after a fashion; such dreams are actually mental exercises that have become reflexive through years of practice. After resting in this way, you gain the same benefit that a human does from 8 hours of sleep.' },
      ],
    },
    {
      name: 'Halfling', speed: 25, darkvision: 0,
      traits: [
        { name: 'Lucky', text: 'When you roll a 1 on the d20 for an attack roll, ability check, or saving throw, you can reroll the die and must use the new roll.' },
        { name: 'Brave', text: 'You have advantage on saving throws against being frightened.' },
        { name: 'Halfling Nimbleness', text: 'You can move through the space of any creature that is of a size larger than yours.' },
      ],
    },
    { name: 'Human', speed: 30, darkvision: 0, traits: [] },
    {
      name: 'Dragonborn', speed: 30, darkvision: 0,
      traits: [
        { name: 'Draconic Ancestry', text: 'You have draconic ancestry. Choose one type of dragon from the Draconic Ancestry table. Your breath weapon and damage resistance are determined by the dragon type, as shown in the table.' },
        { name: 'Breath Weapon', text: 'You can use your action to exhale destructive energy. Your draconic ancestry determines the size, shape, and damage type of the exhalation. When you use your breath weapon, each creature in the area of the exhalation must make a saving throw, the type of which is determined by your draconic ancestry. The DC for this saving throw equals 8 + your Constitution modifier + your proficiency bonus. A creature takes 2d6 damage on a failed save, and half as much damage on a successful one. The damage increases to 3d6 at 6th level, 4d6 at 11th level, and 5d6 at 16th level. After you use your breath weapon, you can’t use it again until you complete a short or long rest.' },
        { name: 'Damage Resistance', text: 'You have resistance to the damage type associated with your draconic ancestry.' },
      ],
    },
    {
      name: 'Gnome', speed: 25, darkvision: 60,
      traits: [
        { name: 'Gnome Cunning', text: 'You have advantage on all Intelligence, Wisdom, and Charisma saving throws against magic.' },
      ],
    },
    {
      name: 'Half-Elf', speed: 30, darkvision: 60,
      traits: [
        { name: 'Fey Ancestry', text: 'You have advantage on saving throws against being charmed, and magic can’t put you to sleep.' },
        { name: 'Skill Versatility', text: 'You gain proficiency in two skills of your choice.' },
      ],
    },
    {
      name: 'Half-Orc', speed: 30, darkvision: 60,
      traits: [
        { name: 'Menacing', text: 'You gain proficiency in the Intimidation skill.' },
        { name: 'Relentless Endurance', text: 'When you are reduced to 0 hit points but not killed outright, you can drop to 1 hit point instead. You can’t use this feature again until you finish a long rest.' },
        { name: 'Savage Attacks', text: 'When you score a critical hit with a melee weapon attack, you can roll one of the weapon’s damage dice one additional time and add it to the extra damage of the critical hit.' },
      ],
    },
    {
      name: 'Tiefling', speed: 30, darkvision: 60,
      traits: [
        { name: 'Hellish Resistance', text: 'You have resistance to fire damage.' },
        { name: 'Infernal Legacy', text: 'You know the thaumaturgy cantrip. When you reach 3rd level, you can cast the hellish rebuke spell as a 2nd-level spell once with this trait and regain the ability to do so when you finish a long rest. When you reach 5th level, you can cast the darkness spell once with this trait and regain the ability to do so when you finish a long rest. Charisma is your spellcasting ability for these spells.' },
      ],
    },
  ],
  '2024': [
    {
      name: 'Dragonborn', speed: 30, darkvision: 60,
      traits: [
        { name: 'Draconic Ancestry', text: 'Your lineage stems from a dragon progenitor. Choose the kind of dragon from the Draconic Ancestors table. Your choice affects your Breath Weapon and Damage Resistance traits as well as your appearance.' },
        { name: 'Breath Weapon', text: 'When you take the Attack action on your turn, you can replace one of your attacks with an exhalation of magical energy in either a 15-foot Cone or a 30-foot Line that is 5 feet wide (choose the shape each time). Each creature in that area must make a Dexterity saving throw (DC 8 plus your Constitution modifier and Proficiency Bonus). On a failed save, a creature takes 1d10 damage of the type determined by your Draconic Ancestry trait. On a successful save, a creature takes half as much damage. This damage increases by 1d10 when you reach character levels 5 (2d10), 11 (3d10), and 17 (4d10). You can use this Breath Weapon a number of times equal to your Proficiency Bonus, and you regain all expended uses when you finish a Long Rest.' },
        { name: 'Damage Resistance', text: 'You have Resistance to the damage type determined by your Draconic Ancestry trait.' },
        { name: 'Draconic Flight', text: 'When you reach character level 5, you can channel draconic magic to give yourself temporary flight. As a Bonus Action, you sprout spectral wings on your back that last for 10 minutes or until you retract the wings (no action required) or have the Incapacitated condition. During that time, you have a Fly Speed equal to your Speed. Your wings appear to be made of the same energy as your Breath Weapon. Once you use this trait, you can’t use it again until you finish a Long Rest.' },
      ],
    },
    {
      name: 'Dwarf', speed: 30, darkvision: 120,
      traits: [
        { name: 'Dwarven Resilience', text: 'You have Resistance to Poison damage. You also have Advantage on saving throws you make to avoid or end the Poisoned condition.' },
        { name: 'Dwarven Toughness', text: 'Your Hit Point maximum increases by 1, and it increases by 1 again whenever you gain a level.' },
        { name: 'Stonecunning', text: 'As a Bonus Action, you gain Tremorsense with a range of 60 feet for 10 minutes. You must be on a stone surface or touching a stone surface to use this Tremorsense. The stone can be natural or worked. You can use this Bonus Action a number of times equal to your Proficiency Bonus, and you regain all expended uses when you finish a Long Rest.' },
      ],
    },
    {
      name: 'Elf', speed: 30, darkvision: 60,
      traits: [
        { name: 'Elven Lineage', text: 'You are part of a lineage that grants you supernatural abilities. Choose a lineage from the Elven Lineages table. You gain the level 1 benefit of that lineage. When you reach character levels 3 and 5, you learn a higher-level spell, as shown on the table. You always have that spell prepared. You can cast it once without a spell slot, and you regain the ability to cast it in that way when you finish a Long Rest. You can also cast the spell using any spell slots you have of the appropriate level. Intelligence, Wisdom, or Charisma is your spellcasting ability for the spells you cast with this trait (choose the ability when you select the lineage).' },
        { name: 'Fey Ancestry', text: 'You have Advantage on saving throws you make to avoid or end the Charmed condition.' },
        { name: 'Keen Senses', text: 'You have proficiency in the Insight, Perception, or Survival skill.' },
        { name: 'Trance', text: 'You don’t need to sleep, and magic can’t put you to sleep. You can finish a Long Rest in 4 hours if you spend those hours in a trancelike meditation, during which you retain consciousness.' },
      ],
    },
    {
      name: 'Gnome', speed: 30, darkvision: 60,
      traits: [
        { name: 'Gnomish Cunning', text: 'You have Advantage on Intelligence, Wisdom, and Charisma saving throws.' },
        { name: 'Gnomish Lineage', text: 'You are part of a lineage that grants you supernatural abilities. Choose one of the following options; whichever one you choose, Intelligence, Wisdom, or Charisma is your spellcasting ability for the spells you cast with this trait (choose the ability when you select the lineage): Forest Gnome. You know the Minor Illusion cantrip. You also always have the Speak with Animals spell prepared. You can cast it without a spell slot a number of times equal to your Proficiency Bonus, and you regain all expended uses when you finish a Long Rest. You can also use any spell slots you have to cast the spell. Rock Gnome. You know the Mending and Prestidigitation cantrips. In addition, you can spend 10 minutes casting Prestidigitation to create a Tiny clockwork device (AC 5, 1 HP), such as a toy, fire starter, or music box. When you create the device, you determine its function by choosing one effect from Prestidigitation; the device produces that effect whenever you or another creature takes a Bonus Action to activate it with a touch. If the chosen effect has options within it, you choose one of those options for the device when you create it. For example, if you choose the spell’s ignite-extinguish effect, you determine whether the device ignites or extinguishes fire; the device doesn’t do both. You can have three such devices in existence at a time, and each falls apart 8 hours after its creation or when you dismantle it with a touch as a Utilize action.' },
      ],
    },
    {
      name: 'Goliath', speed: 35, darkvision: 0,
      traits: [
        { name: 'Giant Ancestry', text: 'You are descended from Giants. Choose one of the following benefits—a supernatural boon from your ancestry; you can use the chosen benefit a number of times equal to your Proficiency Bonus, and you regain all expended uses when you finish a Long Rest: Cloud’s Jaunt (Cloud Giant). As a Bonus Action, you magically teleport up to 30 feet to an unoccupied space you can see. Fire’s Burn (Fire Giant). When you hit a target with an attack roll and deal damage to it, you can also deal 1d10 Fire damage to that target. Frost’s Chill (Frost Giant). When you hit a target with an attack roll and deal damage to it, you can also deal 1d6 Cold damage to that target and reduce its Speed by 10 feet until the start of your next turn. Hill’s Tumble (Hill Giant). When you hit a Large or smaller creature with an attack roll and deal damage to it, you can give that target the Prone condition. Stone’s Endurance (Stone Giant). When you take damage, you can take a Reaction to roll 1d12. Add your Constitution modifier to the number rolled and reduce the damage by that total. Storm’s Thunder (Storm Giant). When you take damage from a creature within 60 feet of you, you can take a Reaction to deal 1d8 Thunder damage to that creature.' },
        { name: 'Large Form', text: 'Starting at character level 5, you can change your size to Large as a Bonus Action if you’re in a big enough space. This transformation lasts for 10 minutes or until you end it (no action required). For that duration, you have Advantage on Strength checks, and your Speed increases by 10 feet. Once you use this trait, you can’t use it again until you finish a Long Rest.' },
        { name: 'Powerful Build', text: 'You have Advantage on any ability check you make to end the Grappled condition, and you count as one size larger when determining your carrying capacity.' },
      ],
    },
    {
      name: 'Halfling', speed: 30, darkvision: 0,
      traits: [
        { name: 'Brave', text: 'You have Advantage on saving throws you make to avoid or end the Frightened condition.' },
        { name: 'Halfling Nimbleness', text: 'You can move through the space of any creature that is a size larger than you, but you can’t stop in the same space.' },
        { name: 'Luck', text: 'When you roll a 1 on the d20 of a D20 Test, you can reroll the die, and you must use the new roll.' },
        { name: 'Naturally Stealthy', text: 'You can take the Hide action even when you are obscured only by a creature that is at least one size larger than you.' },
      ],
    },
    {
      name: 'Human', speed: 30, darkvision: 0,
      traits: [
        { name: 'Resourceful', text: 'You gain Heroic Inspiration whenever you finish a Long Rest.' },
        { name: 'Skillful', text: 'You gain proficiency in one skill of your choice.' },
        { name: 'Versatile', text: 'You gain an Origin feat of your choice (see “Feats”). Skilled is recommended.' },
      ],
    },
    {
      name: 'Orc', speed: 30, darkvision: 120,
      traits: [
        { name: 'Adrenaline Rush', text: 'You can take the Dash action as a Bonus Action. When you do so, you gain a number of Temporary Hit Points equal to your Proficiency Bonus. You can use this trait a number of times equal to your Proficiency Bonus, and you regain all expended uses when you finish a Short or Long Rest.' },
        { name: 'Relentless Endurance', text: 'When you are reduced to 0 Hit Points but not killed outright, you can drop to 1 Hit Point instead. Once used, you can’t do so again until you finish a Long Rest.' },
      ],
    },
    {
      name: 'Tiefling', speed: 30, darkvision: 60,
      traits: [
        { name: 'Fiendish Legacy', text: 'You are the recipient of a legacy that grants you supernatural abilities. Choose a legacy from the Fiendish Legacies table. You gain the level 1 benefit of the chosen legacy. When you reach character levels 3 and 5, you learn a higher-level spell, as shown on the table. You always have that spell prepared. You can cast it once without a spell slot, and you regain the ability to cast it in that way when you finish a Long Rest. You can also cast the spell using any spell slots you have of the appropriate level. Intelligence, Wisdom, or Charisma is your spellcasting ability for the spells you cast with this trait (choose the ability when you select the legacy).' },
        { name: 'Otherworldly Presence', text: 'You know the Thaumaturgy cantrip. When you cast it with this trait, the spell uses the same spellcasting ability you use for your Fiendish Legacy trait.' },
      ],
    },
  ],
};

/** The SRD race list for an edition, in the printing's own order. */
const SRD_RACES = Object.fromEntries(Object.entries(SRD_SPECIES)
  .map(([edition, list]) => [edition, list.map((entry) => entry.name)]));

/** The SRD race list for an edition; an unknown edition falls back to 2014. */
function srdRaces(ruleset) {
  return SRD_RACES[ruleset] || SRD_RACES['2014'];
}

/** One species' SRD entry, or null for a homebrew or unknown name. */
function srdSpecies(name, ruleset) {
  const key = String(name || '').trim().toLowerCase();
  if (!key) return null;
  const table = SRD_SPECIES[ruleset] || SRD_SPECIES['2014'];
  return table.find((entry) => entry.name.toLowerCase() === key) || null;
}

/**
 * The subraces (2014) or lineage/ancestry/legacy options (2024) a species
 * prints. The data is its own file so the SRD text stays out of the app code.
 */
function speciesChoices(species, ruleset) {
  const table = globalThis.SRD_ORIGINS || {};
  const list = table[String(ruleset) === '2024' ? '2024' : '2014'] || [];
  const key = String(species || '').trim().toLowerCase();
  if (!key) return [];
  return list.filter((entry) => String(entry.species || '').toLowerCase() === key);
}

/** One species choice by name, or null. */
function speciesChoice(species, choice, ruleset) {
  const key = String(choice || '').trim().toLowerCase();
  if (!key) return null;
  return speciesChoices(species, ruleset).find((entry) => entry.name.toLowerCase() === key) || null;
}

/** A 2014 subrace's own ability increase, on top of its species'. */
function speciesChoiceAsi(entry) {
  return entry && isObject(entry.asi) ? { ...entry.asi } : {};
}

function speciesChoiceLabel(ruleset) {
  return String(ruleset) === '2024' ? 'Lineage or ancestry' : 'Subrace';
}

/** The identity picker for the species' choice, or nothing when it has none. */
function speciesChoiceField(meta) {
  const entry = srdSpecies(meta.race, rulesetKey());
  const choices = entry ? speciesChoices(entry.name, rulesetKey()) : [];
  if (!choices.length) return '';
  const current = String(meta.speciesChoice || '').trim();
  return `<label class="field"><span class="label">${speciesChoiceLabel(rulesetKey())}</span>
    <select data-species-choice data-focus-key="meta.speciesChoice" aria-label="${speciesChoiceLabel(rulesetKey())}">
      <option value="" ${current ? '' : 'selected'}>— none —</option>
      ${choices.map((choice) => `<option value="${esc(choice.name)}" ${choice.name === current ? 'selected' : ''}>${esc(choice.name)}</option>`).join('')}
    </select>
  </label>`;
}

function pickSpeciesChoice(value) {
  state.meta.speciesChoice = String(value || '').trim();
  commit();
}

/** The choice on the sheet, if it belongs to the species and edition shown. */
function sheetSpeciesChoice() {
  const entry = sheetSpecies();
  return entry ? speciesChoice(entry.name, state.meta.speciesChoice, rulesetKey()) : null;
}

/** The walking speed a species gives, or 0 when the sheet has no SRD entry. */
function speciesSpeed(name, ruleset) {
  const entry = srdSpecies(name, ruleset);
  return entry ? num(entry.speed) : 0;
}

/** "Speed 25 ft · Darkvision 60 ft" — the two numbers a species fixes. */
function speciesStatsLine(entry) {
  if (!entry) return '';
  const darkvision = num(entry.darkvision);
  return [`Speed ${num(entry.speed)} ft`, darkvision ? `Darkvision ${darkvision} ft` : '']
    .filter(Boolean).join(' · ');
}

/**
 * Fills the Speed box from the species while it still holds what the sheet put
 * there — the default 30 ft or the previous species' speed. A number typed in is
 * never overwritten, and a homebrew species supplies none.
 */
function applySpeciesSpeed(previousName, nextName, previousRuleset, nextRuleset, target = state) {
  const next = speciesSpeed(nextName, nextRuleset);
  if (!next || !isObject(target.combat)) return false;
  const before = speciesSpeed(previousName, previousRuleset);
  const current = num(target.combat.speed, 30);
  if (current && current !== 30 && current !== before) return false;
  target.combat.speed = next;
  return true;
}

/*
 * The subclass each SRD class ships in each printing. Both documents carry
 * exactly one per class, and several were renamed between them — the Way of the
 * Open Hand is the Warrior of the Open Hand in 5.2.1, Draconic Bloodline is
 * Draconic Sorcery, the Fiend is the Fiend Patron — so the picker follows the
 * edition on the sheet. The feature rows carry the same names, which is how
 * level-up and the builder know which ones belong to the chosen subclass.
 */
const SRD_SUBCLASSES = {
  '2014': {
    Barbarian: ['Path of the Berserker'],
    Bard: ['College of Lore'],
    Cleric: ['Life Domain'],
    Druid: ['Circle of the Land'],
    Fighter: ['Champion'],
    Monk: ['Way of the Open Hand'],
    Paladin: ['Oath of Devotion'],
    Ranger: ['Hunter'],
    Rogue: ['Thief'],
    Sorcerer: ['Draconic Bloodline'],
    Warlock: ['The Fiend'],
    Wizard: ['School of Evocation'],
  },
  '2024': {
    Barbarian: ['Path of the Berserker'],
    Bard: ['College of Lore'],
    Cleric: ['Life Domain'],
    Druid: ['Circle of the Land'],
    Fighter: ['Champion'],
    Monk: ['Warrior of the Open Hand'],
    Paladin: ['Oath of Devotion'],
    Ranger: ['Hunter'],
    Rogue: ['Thief'],
    Sorcerer: ['Draconic Sorcery'],
    Warlock: ['Fiend Patron'],
    Wizard: ['Evoker'],
  },
};

/** The SRD subclasses one class carries in an edition; none for a homebrew class. */
function srdSubclasses(className, ruleset) {
  const table = SRD_SUBCLASSES[ruleset] || SRD_SUBCLASSES['2014'];
  const wanted = String(className || '').trim().toLowerCase();
  if (!wanted) return [];
  const hit = Object.keys(table).find((name) => name.toLowerCase() === wanted);
  return hit ? table[hit].slice() : [];
}

/**
 * The other printing's name for the sheet's subclass, when the two printings
 * spell one differently. Switching edition keeps the old name, and every
 * tagged feature then stops matching it, so level-up can name the rename
 * instead of quietly offering no subclass features.
 */
function subclassRename(className, subclass, ruleset = rulesetKey()) {
  const here = String(ruleset || '').trim() === '2024' ? '2024' : '2014';
  const there = here === '2024' ? '2014' : '2024';
  const key = String(subclass || '').trim().toLowerCase();
  if (!key) return null;
  const other = srdSubclasses(className, there);
  const index = other.findIndex((name) => name.toLowerCase() === key);
  if (index < 0) return null;
  const renamed = srdSubclasses(className, here)[index];
  return renamed ? { from: other[index], to: renamed, fromRuleset: there, toRuleset: here } : null;
}

/*
 * The backgrounds the SRD actually ships, with the proficiencies each grants.
 * SRD 5.1 carries one (Acolyte); SRD 5.2.1 carries four. A 2024 background also
 * grants an origin feat and equipment, which the sheet leaves on the feature
 * and inventory lists rather than inventing a rule for them.
 */
const SRD_BACKGROUNDS = {
  '2014': [
    { name: 'Acolyte', skills: ['insight', 'religion'], tools: [], languages: 2 },
  ],
  '2024': [
    { name: 'Acolyte', skills: ['insight', 'religion'], tools: ["Calligrapher's Supplies"] },
    { name: 'Criminal', skills: ['sleight-of-hand', 'stealth'], tools: ["Thieves' Tools"] },
    { name: 'Sage', skills: ['arcana', 'history'], tools: ["Calligrapher's Supplies"] },
    { name: 'Soldier', skills: ['athletics', 'intimidation'], tools: ['Gaming set'] },
  ],
};

/** The SRD backgrounds for an edition; an unknown edition falls back to 2014. */
function srdBackgrounds(ruleset) {
  return SRD_BACKGROUNDS[ruleset] || SRD_BACKGROUNDS['2014'];
}

/** One background's grants, or null for a free-text or unknown background. */
function srdBackground(name, ruleset) {
  const key = String(name || '').trim().toLowerCase();
  if (!key) return null;
  return srdBackgrounds(ruleset).find((entry) => entry.name.toLowerCase() === key) || null;
}

/** "Insight, Religion · Calligrapher's Supplies · 2 languages of your choice" */
function backgroundGrantSummary(entry) {
  if (!entry) return '';
  const skills = entrySkillLabels(entry);
  const tools = Array.isArray(entry.tools) ? entry.tools : [];
  const languages = num(entry.languages);
  return [
    skills.length ? skills.join(', ') : '',
    tools.join(', '),
    languages ? `${languages} language${languages === 1 ? '' : 's'} of your choice` : '',
  ].filter(Boolean).join(' · ');
}

/** Homebrew species names, so the pickers can offer them beside the SRD's. */
function homebrewSpeciesNames() {
  return homebrew.entries
    .filter((entry) => entry.type === 'species')
    .map((entry) => String(entry.name || '').trim())
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));
}

/** The SRD species for an edition plus homebrew species, which shadow by name. */
function speciesOptions(ruleset) {
  const brew = homebrewSpeciesNames();
  const brewKeys = new Set(brew.map((name) => name.toLowerCase()));
  return [...brew, ...srdRaces(ruleset).filter((name) => !brewKeys.has(name.toLowerCase()))];
}

/** Homebrew subclasses for a class; one with no class is offered to every class. */
function homebrewSubclasses(className) {
  const wanted = String(className || '').trim().toLowerCase();
  return homebrew.entries
    .filter((entry) => entry.type === 'subclass'
      && (!wanted || !String(entry.className || '').trim()
        || String(entry.className).trim().toLowerCase() === wanted))
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
}

/** The subclass names to offer: the SRD's for the edition, plus homebrew ones. */
function subclassNames(className, ruleset = rulesetKey()) {
  const brew = homebrewSubclasses(className).map((entry) => String(entry.name || '').trim()).filter(Boolean);
  const brewKeys = new Set(brew.map((name) => name.toLowerCase()));
  return [...brew, ...srdSubclasses(className, ruleset).filter((name) => !brewKeys.has(name.toLowerCase()))];
}

function racePicker(meta) {
  const current = String(meta.race || '').trim();
  const races = speciesOptions(rulesetKey());
  const options = !current || races.includes(current) ? races : [...races, current];
  return `<select data-race-picker data-focus-key="meta.race" aria-label="Species">
    ${current ? '' : '<option value="" selected>Choose a species…</option>'}
    ${options.map((name) => `<option value="${esc(name)}" ${name === current ? 'selected' : ''}>${esc(name)}</option>`).join('')}
    <option value="__other">Other…</option>
  </select>`;
}

function subclassPicker(meta) {
  const current = String(meta.subclass || '').trim();
  const timing = subclassTiming(meta.className, meta.level, rulesetKey());
  const names = subclassNames(meta.className);
  const options = !current || names.includes(current) ? names : [...names, current];
  // Before the level that grants the subclass there is nothing to choose, so
  // the field waits rather than collecting a subclass early. A value already
  // recorded stays editable, so it can be kept or cleared instead of being
  // locked behind a disabled field.
  if (!timing.ready && !current) {
    return `<select data-subclass-picker data-focus-key="meta.subclass" aria-label="Subclass" disabled>
      <option value="">— at ${esc(ordinal(timing.at))} level —</option>
    </select>`;
  }
  return `<select data-subclass-picker data-focus-key="meta.subclass" aria-label="Subclass">
    <option value="" ${current ? '' : 'selected'}>— none —</option>
    ${options.map((name) => `<option value="${esc(name)}" ${name === current ? 'selected' : ''}>${esc(name)}</option>`).join('')}
    <option value="__other">Other…</option>
  </select>`;
}

function pickSubclass(value) {
  if (value === '__other') {
    const entered = window.prompt('Subclass', String(state.meta.subclass || ''));
    const name = String(entered || '').trim();
    // Cancelled or blank: re-render so the picker falls back to the real value.
    if (!name) {
      render();
      return;
    }
    chooseIdentity('subclass', name);
    commit();
    return;
  }
  chooseIdentity('subclass', value || '');
  commit();
}

/** The line under the identity grid while the subclass level is still ahead. */
function subclassNote() {
  const meta = state.meta;
  const timing = subclassTiming(meta.className, meta.level, rulesetKey());
  if (timing.ready) return '';
  const chosen = String(meta.subclass || '').trim();
  return `<p class="hint subclass-note">${chosen
    ? `${esc(chosen)} is granted at ${esc(ordinal(timing.at))} level, and this sheet is ${esc(ordinal(timing.level))}. Its features are not offered until then.`
    : esc(timing.note)}</p>`;
}

/** The description of a homebrew species or subclass chosen on this sheet. */
function identityHomebrewNote() {
  const picks = [['species', state.meta.race], ['subclass', state.meta.subclass]]
    .map(([type, value]) => {
      const key = String(value || '').trim().toLowerCase();
      if (!key) return '';
      const entry = homebrew.entries.find((item) => item.type === type
        && String(item.name || '').trim().toLowerCase() === key);
      if (!entry) return '';
      const desc = String(entry.desc || '');
      const short = desc.length > 180 ? `${desc.slice(0, 180)}…` : desc;
      // Only list the skills currently marked proficient, so unticking one by
      // hand does not leave a stale claim on the identity block.
      const skills = entrySkillKeys(entry)
        .filter((granted) => num(state.skillProfs[granted]) >= 1)
        .map(skillLabel);
      const tools = (Array.isArray(entry.tools) ? entry.tools : []).filter((name) => listHasName(state.tools, name));
      const languages = (Array.isArray(entry.languages) ? entry.languages : []).filter((name) => listHasName(state.languages, name));
      const note = [
        short,
        skills.length ? `Proficient: ${skills.join(', ')}` : '',
        tools.length ? `Tools: ${tools.join(', ')}` : '',
        languages.length ? `Languages: ${languages.join(', ')}` : '',
      ].filter(Boolean).join(' · ');
      return note ? `<span><strong>${esc(entry.name)}</strong> — ${esc(note)}</span>` : '';
    })
    .filter(Boolean);
  return picks.length ? `<p class="ruleset-note identity-brew">${picks.join('<br>')}</p>` : '';
}

function pickRace(value) {
  const previous = state.meta.race;
  if (value === '__other') {
    const entered = window.prompt('Species', String(state.meta.race || ''));
    const name = String(entered || '').trim();
    // Cancelled or blank: re-render so the picker falls back to the real race
    // instead of sitting on "Other…".
    if (!name) {
      render();
      return;
    }
    chooseIdentity('species', name);
    applySpeciesSpeedFor(previous, name);
    commit();
    return;
  }
  if (!value) return;
  chooseIdentity('species', value);
  applySpeciesSpeedFor(previous, value);
  commit();
}

/** Fills Speed from an SRD species unless a homebrew entry of that name shadows it. */
function applySpeciesSpeedFor(previousName, nextName) {
  if (homebrewIdentityEntry('species', nextName)) return false;
  return applySpeciesSpeed(previousName, nextName, rulesetKey(), rulesetKey());
}

/** The SRD species on the sheet, unless a homebrew entry of that name shadows it. */
function sheetSpecies() {
  const name = String(state.meta.race || '').trim();
  if (!name || homebrewIdentityEntry('species', name)) return null;
  return srdSpecies(name, rulesetKey());
}

/** The SRD species' speed, darkvision and trait names, under the identity block. */
function speciesNote() {
  const entry = sheetSpecies();
  if (!entry) return '';
  const choice = sheetSpeciesChoice();
  const traits = entry.traits.map((trait) => trait.name);
  const stats = choice && choice.darkvision
    ? speciesStatsLine({ ...entry, darkvision: choice.darkvision })
    : speciesStatsLine(entry);
  return `<p class="ruleset-note identity-species"><strong>${esc(entry.name)}</strong>${choice ? ` · ${esc(choice.name)}` : ''} — ${esc(stats)}${traits.length ? ` · ${esc(traits.join(', '))}` : ' · no named traits — ability scores and languages only'}</p>`;
}

/** The chosen SRD species' traits, read from the bundled table and never edited. */
function renderSpeciesTraits() {
  const entry = sheetSpecies();
  if (!entry) return '';
  const choice = sheetSpeciesChoice();
  const stats = choice && choice.darkvision
    ? speciesStatsLine({ ...entry, darkvision: choice.darkvision })
    : speciesStatsLine(entry);
  const traitList = (traits) => `<ul>${traits.map((trait) => `<li><strong>${esc(trait.name)}${trait.level && trait.level > 1 ? ` <span class="species-trait-level">L${trait.level}</span>` : ''}.</strong> ${esc(trait.text)}</li>`).join('')}</ul>`;
  return `
    <div class="species-traits" aria-label="${esc(entry.name)} traits">
      <p class="species-traits-head"><strong>${esc(entry.name)}</strong> <span>${esc(stats)}</span></p>
      ${entry.traits.length
    ? traitList(entry.traits)
    : '<p class="species-traits-none">No named traits in the SRD — the species grants ability scores and languages only.</p>'}
      ${choice ? `<p class="species-traits-head species-choice-head"><strong>${esc(choice.name)}</strong>${choice.desc ? ` <span>${esc(choice.desc)}</span>` : ''}</p>${choice.traits && choice.traits.length ? traitList(choice.traits) : ''}` : ''}
    </div>`;
}

/** A background picker: the SRD's short list plus any value already on the sheet. */
function backgroundPicker(meta) {
  const current = String(meta.background || '').trim();
  const names = srdBackgrounds(rulesetKey()).map((entry) => entry.name);
  const options = !current || names.includes(current) ? names : [...names, current];
  return `<select data-background-picker data-focus-key="meta.background" aria-label="Background">
    <option value="" ${current ? '' : 'selected'}>— none —</option>
    ${options.map((name) => `<option value="${esc(name)}" ${name === current ? 'selected' : ''}>${esc(name)}</option>`).join('')}
    <option value="__other">Other…</option>
  </select>`;
}

/** Sets the background and applies the proficiencies its SRD entry grants. */
function pickBackground(value) {
  if (value === '__other') {
    const entered = window.prompt('Background', String(state.meta.background || ''));
    const name = String(entered || '').trim();
    // Cancelled or blank: re-render so the picker falls back to the real value.
    if (!name) {
      render();
      return;
    }
    state.meta.background = name;
  } else {
    state.meta.background = value || '';
  }
  applyIdentityGrants('background', srdBackground(state.meta.background, rulesetKey()));
  commit();
}

/** What the chosen background grants, including any choice it leaves open. */
function backgroundNote() {
  const entry = srdBackground(state.meta.background, rulesetKey());
  const granted = backgroundGrantSummary(entry);
  return granted
    ? `<p class="ruleset-note identity-background"><strong>${esc(entry.name)}</strong> — ${esc(granted)}</p>`
    : '';
}

/*
 * Alignment is the standard nine in the order the 2014 rules print them, plus
 * Unaligned. SRD 5.2.1 drops alignment as a rule but the field stays, and the
 * same list serves both editions: it records the character rather than driving
 * a 2024 mechanic. As with class and race, a value the list does not know is
 * kept as an option so an import or a homebrew label is never renamed.
 */
const SRD_ALIGNMENTS = [
  'Lawful Good', 'Neutral Good', 'Chaotic Good',
  'Lawful Neutral', 'Neutral', 'Chaotic Neutral',
  'Lawful Evil', 'Neutral Evil', 'Chaotic Evil',
  'Unaligned',
];

function alignmentPicker(meta) {
  const current = String(meta.alignment || '').trim();
  const options = !current || SRD_ALIGNMENTS.includes(current) ? SRD_ALIGNMENTS : [...SRD_ALIGNMENTS, current];
  return `<select data-alignment-picker data-focus-key="meta.alignment" aria-label="Alignment">
    <option value="" ${current ? '' : 'selected'}>— none —</option>
    ${options.map((name) => `<option value="${esc(name)}" ${name === current ? 'selected' : ''}>${esc(name)}</option>`).join('')}
    <option value="__other">Other…</option>
  </select>`;
}

function pickAlignment(value) {
  if (value === '__other') {
    const entered = window.prompt('Alignment', String(state.meta.alignment || ''));
    const name = String(entered || '').trim();
    // Cancelled or blank: re-render so the picker falls back to the real
    // alignment instead of sitting on "Other…".
    if (!name) {
      render();
      return;
    }
    state.meta.alignment = name;
    commit();
    return;
  }
  // "— none —" clears the field: alignment is optional in both editions.
  state.meta.alignment = value || '';
  commit();
}

function renderAbilities(pb) {
  return `
    <section class="card" aria-label="Ability scores">
      <div class="card-head">
        <h2>Ability Scores</h2>
        <div class="head-actions">
          <span class="hint">Click a save to roll · dot sets proficiency</span>
          <button type="button" class="btn small" data-action="build-abilities" title="Point buy, standard array or manual scores">Build scores</button>
        </div>
      </div>
      <div class="ability-grid" id="saving-throws" role="group" aria-label="Ability scores and saving throws" tabindex="-1">
        ${ABILITIES.map((ability) => {
          const score = state.abilities[ability.key];
          const modifier = abilityMod(score);
          const prof = Boolean(state.saveProfs[ability.key]);
          const save = modifier + (prof ? pb : 0);
          return `
            <div class="ability">
              <span class="ability-label">${ability.label}</span>
              <div class="ability-score-row">
                <input class="score-input" type="number" min="1" max="30" step="1"
                  data-path="abilities.${ability.key}" data-focus-key="abilities.${ability.key}"
                  value="${esc(score)}" aria-label="${ability.label} score">
                <span class="mod-badge" title="${ability.label} modifier">${fmt(modifier)}</span>
              </div>
              <div class="save-row">
                <button type="button" class="save-prof ${prof ? 'on' : ''}"
                  data-action="toggle-save" data-ability="${ability.key}" data-focus-key="prof-save-${ability.key}"
                  aria-pressed="${prof}" aria-label="${ability.label} saving throw proficiency: ${prof ? 'proficient' : 'none'}"
                  title="${ability.label} save proficiency: ${prof ? 'proficient' : 'none'} — click to change">
                  <span class="save-dot" aria-hidden="true"></span>
                </button>
                <button type="button" class="save-toggle"
                  data-action="roll-save" data-ability="${ability.key}" data-focus-key="roll-save-${ability.key}"
                  aria-label="Roll a ${ability.label} saving throw, ${fmt(save)}"
                  title="Roll a ${ability.label} save">
                  <span>Save ${fmt(save)}</span>
                </button>
              </div>
            </div>`;
        }).join('')}
      </div>
    </section>`;
}

function renderSkills() {
  return `
    <section class="card" aria-label="Skills">
      <div class="card-head">
        <h2>Skills</h2>
        <span class="hint">Click to roll · ○ ● ★ sets proficiency</span>
      </div>
      <div class="skill-list">
        ${SKILLS.map((skill) => {
          const rank = num(state.skillProfs[skill.key]);
          const mark = rank === 2 ? '★' : rank === 1 ? '●' : '○';
          const bonus = skillBonus(skill);
          const source = rank > 0 ? skillGrantSource(skill.key) : '';
          const rankLabel = `${rank === 2 ? 'expertise' : rank === 1 ? 'proficient' : 'none'}${source ? ` from ${source}` : ''}`;
          return `
            <div class="skill-line prof-${rank}">
              <button type="button" class="skill-prof" data-action="cycle-skill" data-skill="${skill.key}"
                data-focus-key="prof-skill-${skill.key}"
                aria-label="${skill.label} proficiency: ${rankLabel}. Click to change."
                title="${skill.label}: ${rankLabel} — click to change proficiency">
                <span class="skill-mark" aria-hidden="true">${mark}</span>
              </button>
              <button type="button" class="skill-row" data-action="roll-skill" data-skill="${skill.key}"
                data-focus-key="roll-skill-${skill.key}"
                aria-label="Roll ${skill.label}, ${skill.ability.toUpperCase()} ${fmt(bonus)}">
                <span class="skill-name">${skill.label}</span>
                <span class="skill-ability">${skill.ability.toUpperCase()}</span>
                <span class="skill-bonus">${fmt(bonus)}</span>
              </button>
            </div>`;
        }).join('')}
      </div>
      <div class="legend">
        <span>○ none</span><span>● proficient</span><span>★ expertise</span>
        <span>Shift-click advantage · Alt-click disadvantage</span>
      </div>
      <details class="passive-scores">
        <summary>Passive scores</summary>
        <div class="passive-grid">
          ${SKILLS.map((skill) => `<span class="passive-score"><span>${skill.label}</span><strong>${10 + skillBonus(skill)}</strong></span>`).join('')}
        </div>
        <p class="hint">10 + the skill's bonus. Advantage adds 5 and disadvantage subtracts 5.</p>
      </details>
    </section>`;
}

/** One editable column of tools or languages. */
function renderNameRows(list, label, placeholder) {
  const prefix = list === 'tools' ? 'tool' : 'lang';
  return state[list].length ? state[list].map((item) => `
        <div class="prof-row">
          <input type="text" data-list="${list}" data-id="${item.id}" data-field="name"
            data-focus-key="${prefix}-${item.id}-name" value="${esc(item.name)}"
            placeholder="${esc(placeholder)}" aria-label="${label} name">
          <button type="button" class="icon-btn" data-action="remove-row" data-list="${list}" data-id="${item.id}"
            aria-label="Remove ${esc(item.name || label)}">×</button>
        </div>`).join('') : `<p class="empty">No ${label.toLowerCase()}s recorded.</p>`;
}

/** Tools and languages as their own lists, with background grants marked by name. */
function renderProficiencies() {
  const entry = srdBackground(state.meta.background, rulesetKey());
  const granted = backgroundGrantSummary(entry);
  return `
    <section class="card" aria-label="Tools and languages" data-empty="${state.tools.length || state.languages.length ? 'false' : 'true'}">
      <div class="card-head">
        <h2>Tools &amp; Languages</h2>
        <span class="hint">${granted ? `${esc(entry.name)}: ${esc(granted)}` : 'Proficiencies and languages known'}</span>
      </div>
      <div class="prof-grid">
        <div>
          <h3 class="prof-title">Tools</h3>
          <div class="prof-list">${renderNameRows('tools', 'Tool', 'Thieves’ tools')}</div>
          <button type="button" class="link-btn" data-action="add-row" data-list="tools">+ Add tool</button>
        </div>
        <div>
          <h3 class="prof-title">Languages</h3>
          <div class="prof-list">${renderNameRows('languages', 'Language', 'Elvish')}</div>
          <button type="button" class="link-btn" data-action="add-row" data-list="languages">+ Add language</button>
        </div>
      </div>
    </section>`;
}

function renderDice() {
  return `
    <section class="card" aria-label="Dice roller">
      <div class="card-head">
        <h2>Dice</h2>
        <span class="hint">Try 2d6+3, 4d6kh3, 2d20kh1</span>
      </div>
      <div class="dice-controls">
        <input class="dice-input" id="dice-input" type="text" value="${esc(diceExpr)}"
          placeholder="1d20+3" aria-label="Dice formula" autocomplete="off" spellcheck="false">
        <button type="button" class="btn primary" data-action="roll-dice">Roll</button>
      </div>
      <div class="dice-quick">
        ${['d20', 'd12', 'd10', 'd8', 'd6', 'd4', 'd100'].map((die) => `
          <button type="button" class="chip" data-action="quick-roll" data-expr="1${die}">${die}</button>
        `).join('')}
      </div>
      <div class="roll-mode" role="group" aria-label="Advantage for skill and save rolls">
        <span class="roll-mode-label">Checks</span>
        ${[['normal', 'Normal'], ['advantage', 'Advantage'], ['disadvantage', 'Disadvantage']].map(([value, label]) => `
          <button type="button" class="chip ${rollMode === value ? 'active' : ''}" data-action="set-roll-mode"
            data-mode="${value}" data-focus-key="roll-mode-${value}" aria-pressed="${rollMode === value}">${label}</button>
        `).join('')}
      </div>
      <div class="dice-dc">
        <label class="roll-dc-field">
          <span class="roll-mode-label">DC</span>
          <input id="dice-dc" type="number" min="1" max="99" inputmode="numeric" placeholder="—"
            value="${rollDC > 0 ? rollDC : ''}" data-focus-key="dice-dc"
            aria-label="Check DC: the next skill or save roll is read against it">
        </label>
        <span class="hint">Skill and save rolls are read against this DC.</span>
      </div>
      ${rolls.length ? `
        <ul class="roll-log">
          ${rolls.map((roll) => `
            <li>
              <span class="roll-label">${esc(roll.label)}</span>
              <span class="roll-expr">${esc(roll.expr)}</span>
              <span class="roll-total">${roll.total}</span>
              <span class="roll-detail">${esc(roll.detail)}</span>
              ${roll.dc ? `<span class="roll-dc${roll.verdict === 'success' ? ' is-success' : ''}">vs DC ${roll.dc} — ${roll.verdict}</span>` : ''}
              ${roll.apply ? (roll.applied
    ? `<span class="roll-hp is-done">Applied as ${roll.applied}</span>`
    : `<span class="roll-hp">
                  <button type="button" class="mini-btn" data-action="apply-hp" data-id="${roll.id}" data-kind="damage"
                    aria-label="Take ${roll.total} off hit points as damage">− HP</button>
                  <button type="button" class="mini-btn" data-action="apply-hp" data-id="${roll.id}" data-kind="heal"
                    aria-label="Give ${roll.total} back as healing">+ HP</button>
                </span>`) : ''}
            </li>`).join('')}
        </ul>
        <button type="button" class="link-btn" data-action="clear-rolls">Clear rolls</button>
      ` : '<p class="empty">No rolls yet.</p>'}
    </section>`;
}

/** The inline short-rest form: how many Hit Dice to spend, and what comes back. */
function renderShortRestPrompt() {
  const combat = state.combat;
  const available = Math.max(0, num(combat.hitDiceTotal) - num(combat.hitDiceUsed));
  const spend = clamp(shortRestDice, 0, available);
  const con = abilityMod(state.abilities.con);
  const recharged = state.features.filter(featureUsesShort).map((feature) => feature.name || 'Feature');
  const pact = isObject(state.spellcasting.pact) ? state.spellcasting.pact : { total: 0, used: 0 };
  const pactUsed = clamp(num(pact.used), 0, num(pact.total));
  const back = [
    recharged.length ? `recharges ${recharged.join(', ')}` : '',
    pactUsed ? `${pactUsed} Pact ${pactUsed === 1 ? 'slot' : 'slots'}` : '',
  ].filter(Boolean);

  return `
      <div class="short-rest">
        <div class="short-rest-head">
          <span class="label">Hit Dice to spend</span>
          <div class="stepper">
            <button type="button" class="mini-btn" data-action="short-rest-dice" data-delta="-1" aria-label="One fewer Hit Die">−</button>
            <span class="short-rest-count">${spend} / ${available}</span>
            <button type="button" class="mini-btn" data-action="short-rest-dice" data-delta="1" aria-label="One more Hit Die">+</button>
          </div>
          <span class="hint">${esc(combat.hitDie)}${fmt(con)} each</span>
        </div>
        <p class="hint">${back.length ? `Also ${esc(back.join(' · '))}.` : 'No short-rest features or Pact slots to restore.'}</p>
        <div class="short-rest-actions">
          <button type="button" class="btn primary" data-action="short-rest-apply">Take short rest</button>
          <button type="button" class="btn" data-action="short-rest-cancel">Cancel</button>
        </div>
      </div>`;
}

/** The 0 HP block: what the state means, the save pips, and the two ways out. */
function renderDeathSaves() {
  const combat = state.combat;
  const saves = isObject(combat.deathSaves) ? combat.deathSaves : { successes: 0, failures: 0 };
  const successes = clamp(num(saves.successes), 0, 3);
  const failures = clamp(num(saves.failures), 0, 3);
  const now = lifeState(combat);
  const label = now === 'dead' ? 'Dead' : now === 'stable' ? 'Stable at 0 HP' : 'Unconscious · dying';
  const note = now === 'dead'
    ? 'Three failed saves. Only magic such as Revivify brings the character back.'
    : now === 'stable'
      ? 'Stable at 0 HP. Any healing brings the character back; until then they stay unconscious.'
      : '10 or higher succeeds. Three successes stabilise, three failures kill. A natural 1 counts twice, a natural 20 returns 1 HP.';
  const pipRow = (kind, title, one, count) => `
        <div class="death-row">
          <span class="death-title" aria-hidden="true">${title}</span>
          <div class="death-pips" role="group" aria-label="${title}: ${count} of 3 marked">
            ${[0, 1, 2].map((index) => `<button type="button" class="death-pip${index < count ? ' on' : ''}"
              data-action="death-pip" data-kind="${kind}" data-index="${index}"
              aria-pressed="${index < count}" aria-label="${one} ${index + 1}, ${index < count ? 'marked' : 'not marked'}"></button>`).join('')}
          </div>
        </div>`;

  return `
      <div class="death-saves ${now}" role="group" aria-label="Death saving throws">
        <div class="death-head">
          <span class="label">Death saves</span>
          <strong class="death-state">${esc(label)}</strong>
        </div>
        ${pipRow('successes', 'Successes', 'Success', successes)}
        ${pipRow('failures', 'Failures', 'Failure', failures)}
        <p class="hint">${esc(note)}</p>
        <div class="death-actions">
          <button type="button" class="btn primary" data-action="roll-death-save"${now === 'dying' ? '' : ' disabled'}>Roll death save</button>
          <button type="button" class="btn" data-action="stabilize"${now === 'dead' ? ' disabled' : ''}>Stabilize</button>
        </div>
      </div>`;
}

/** Roll the save through the normal d20 path, then write what it did. */
function rollDeathSave() {
  const now = lifeState(state.combat);
  if (now !== 'dying') {
    toast(
      now === 'dead' ? 'No saves left' : 'Not dying',
      now === 'dead'
        ? 'Three failed saves. Restore the sheet to undo it.'
        : 'Death saves only happen at 0 HP and still dying.',
    );
    return;
  }
  rollCheck('Death save', 0, null, { kind: 'save' });
  if (!lastRoll) return;
  const die = lastRoll.dice[lastRoll.kept];
  const result = recordDeathSave(state, die, lastRoll.total);
  const saves = state.combat.deathSaves;
  journalAdd(state, 'save', `Death save ${lastRoll.total}: ${result.outcome === 'revived'
    ? 'back on 1 HP'
    : `${result.outcome} ${result.outcome === 'success' ? saves.successes : saves.failures} of 3`}`);
  commit();
  const detail = result.outcome === 'revived'
    ? 'Back on your feet with 1 HP.'
    : result.outcome === 'success'
      ? `Success ${saves.successes} of 3${saves.successes >= 3 ? ' — stable at 0 HP.' : '.'}`
      : `Failure ${saves.failures} of 3${result.state === 'dead' ? ' — the character is dead.' : '.'}`;
  toast(result.outcome === 'revived' ? 'Natural 20' : `Death save: ${lastRoll.total}`, detail);
}

/** Tick a pip by hand when the save was rolled at the table. */
function toggleDeathPip(kind, index) {
  if (!['successes', 'failures'].includes(kind)) return;
  const combat = state.combat;
  const saves = isObject(combat.deathSaves) ? combat.deathSaves : { successes: 0, failures: 0 };
  combat.deathSaves = saves;
  const count = clamp(num(index) + 1, 1, 3);
  saves[kind] = count === clamp(num(saves[kind]), 0, 3) ? count - 1 : count;
  journalAdd(state, 'save', `Death save pips: ${num(saves.successes)} successes, ${num(saves.failures)} failures`);
  commit();
}

/** Selected condition keys, in the SRD's order and only ones the app knows. */
function conditionKeys(value) {
  const stored = Array.isArray(value) ? value.map((key) => String(key || '').toLowerCase()) : [];
  return CONDITIONS.map((condition) => condition.key).filter((key) => stored.includes(key));
}

/** The spell being concentrated on, or '' when none is recorded. */
function concentrationSpell(combat) {
  if (!isObject(combat) || !isObject(combat.concentration)) return '';
  return String(combat.concentration.spell || '').trim().slice(0, 80);
}

/** A concentration save is DC 10 or half the damage taken, whichever is higher. */
function concentrationSaveDC(damage) {
  return Math.max(10, Math.floor(Math.max(0, num(damage)) / 2));
}

/** Drop the concentration record; true when there was one to drop. */
function clearConcentration(sheet) {
  if (!isObject(sheet) || !isObject(sheet.combat)) return false;
  const had = Boolean(concentrationSpell(sheet.combat));
  delete sheet.combat.concentration;
  return had;
}

/** Add or remove one condition. Becoming incapacitated also breaks concentration. */
function toggleCondition(key) {
  const condition = CONDITIONS.find((entry) => entry.key === key);
  if (!condition) return;
  const active = conditionKeys(state.combat.conditionList);
  const on = active.includes(condition.key);
  const next = on ? active.filter((entry) => entry !== condition.key) : [...active, condition.key];
  if (next.length) state.combat.conditionList = next;
  else delete state.combat.conditionList;
  const broke = !on && Boolean(condition.incapacitating) && clearConcentration(state);
  if (broke) concentrationDamage = '';
  journalAdd(state, 'condition', `${on ? 'Condition ended' : 'Condition'}: ${condition.label}${broke ? ' (concentration ended)' : ''}`);
  commit();
  toast(
    on ? `${condition.label} removed` : `${condition.label} added`,
    broke ? 'Concentration ends when you are incapacitated.' : conditionEffect(condition, rulesetKey()),
  );
}

/** Roll the CON save a damaging hit forces while a spell is held. */
function rollConcentrationSave() {
  const spell = concentrationSpell(state.combat);
  if (!spell) {
    toast('Nothing to concentrate on', 'Name the spell on the Concentration line first.');
    return;
  }
  const input = document.getElementById('concentration-damage');
  if (input) concentrationDamage = input.value;
  const dc = concentrationSaveDC(concentrationDamage);
  const save = abilityMod(state.abilities.con) + (state.saveProfs.con ? profBonus(state.meta.level) : 0);
  rollCheck('Concentration save', save, 'concentration-damage', { kind: 'save' });
  if (!lastRoll) return;
  if (lastRoll.total >= dc) {
    toast(`Concentration save: ${lastRoll.total} vs DC ${dc}`, `${spell} holds.`);
    return;
  }
  clearConcentration(state);
  concentrationDamage = '';
  commit();
  toast(`Concentration save: ${lastRoll.total} vs DC ${dc}`, `${spell} ends — the spell is lost.`);
}

/** One held spell, and the save a hit forces on it. */
function renderConcentration(combat) {
  const spell = concentrationSpell(combat);
  const damage = concentrationDamage === '' ? '' : Math.max(0, Math.round(num(concentrationDamage)));
  return `
    <div class="concentration" data-empty="${spell ? 'false' : 'true'}">
      <div class="concentration-row">
        <label class="field concentration-name">
          <span class="label">Concentration</span>
          <input type="text" data-path="combat.concentration.spell" data-focus-key="combat.concentration.spell"
            value="${esc(spell)}" placeholder="No spell held" aria-label="Spell being concentrated on">
        </label>
        ${spell ? '<button type="button" class="mini-btn" data-action="concentration-end">End</button>' : ''}
      </div>
      ${spell ? `
        <div class="concentration-save">
          <label class="concentration-damage">Damage taken
            <input type="number" inputmode="numeric" min="0" id="concentration-damage" value="${esc(damage)}"
              aria-label="Damage taken while concentrating">
          </label>
          <span class="concentration-dc" id="concentration-dc">CON save DC ${concentrationSaveDC(damage)}</span>
          <button type="button" class="mini-btn" data-action="concentration-save">Roll CON save</button>
        </div>` : ''}
    </div>`;
}

/** The four fields behind the AC box, so no point of the total is unexplained. */
function renderArmorClass(combat) {
  const parts = acPartsOf(combat);
  const recorded = AC_PARTS.some((part) => parts[part.key] !== '');
  const total = acPartsTotal(parts);
  const ac = combat.ac === undefined || combat.ac === null ? '' : String(combat.ac).trim();
  const mismatch = recorded && ac !== '' && total !== num(ac);
  return `
    <div class="ac-breakdown" data-empty="${recorded ? 'false' : 'true'}">
      <span class="ac-breakdown-title">AC from</span>
      <div class="ac-parts">
        ${AC_PARTS.map((part) => `
          <label class="ac-part">
            <span>${part.label}</span>
            <input type="number" inputmode="numeric" data-path="combat.acParts.${part.key}"
              data-focus-key="ac-part-${part.key}" value="${esc(parts[part.key])}"
              placeholder="—" aria-label="AC from ${part.label.toLowerCase()}">
          </label>`).join('')}
      </div>
      <span class="ac-part-sum${mismatch ? ' mismatch' : ''}">${recorded
        ? `= ${total}${mismatch ? ` · AC ${esc(ac)}` : ''}`
        : 'Not broken down yet'}</span>
    </div>`;
}

/** The free-text resistances, immunities and senses a sheet needs at the table. */
function renderDefenses() {
  const defenses = isObject(state.defenses) ? state.defenses : {};
  const hint = speciesDefenseHint();
  const field = (key, label, placeholder) => `<label class="field"><span class="label">${label}</span>
    <input type="text" data-path="defenses.${key}" data-focus-key="defenses.${key}" value="${esc(defenses[key])}"
      placeholder="${placeholder}" aria-label="${label}">
  </label>`;
  return `
      <div class="defenses">
        <div class="defenses-head">
          <span class="label">Defenses &amp; senses</span>
          <span class="hint">What the character resists, ignores or sees</span>
        </div>
        <div class="defenses-grid">
          ${field('resistances', 'Resistances', 'Fire, poison')}
          ${field('immunities', 'Immunities', 'Charmed')}
          ${field('vulnerabilities', 'Vulnerabilities', 'Radiant')}
          ${field('conditions', 'Condition immunities', 'Frightened')}
          ${field('senses', 'Senses', 'Darkvision 60 ft, blindsight 10 ft')}
        </div>
        ${hint ? `<p class="hint defenses-hint">${esc(hint)}</p>` : ''}
      </div>`;
}

/** A reminder of the resistance the SRD species or its choice grants — never auto-filled. */
function speciesDefenseHint() {
  const entry = sheetSpecies();
  if (!entry) return '';
  const choice = sheetSpeciesChoice();
  const hints = [];
  if (choice && choice.damage) hints.push(`${choice.damage.charAt(0).toUpperCase()}${choice.damage.slice(1)} resistance (${choice.name})`);
  else if (entry.name === 'Tiefling') hints.push('Resistance by Fiendish Legacy');
  if (entry.name === 'Dwarf') hints.push('Poison resistance (Dwarven Resilience)');
  if (entry.name === 'Dragonborn' && !(choice && choice.damage)) hints.push('Damage resistance by Draconic Ancestry');
  return hints.length ? `From ${entry.name}${choice ? ` · ${choice.name}` : ''}: ${hints.join(' · ')}` : '';
}

function renderCombat(pb) {
  const combat = state.combat;
  const cur = num(combat.curHp);
  const max = num(combat.maxHp);
  const temp = num(combat.tempHp);
  const pct = max > 0 ? clamp((cur / max) * 100, 0, 100) : 0;
  const hpClass = pct <= 25 ? 'critical' : pct <= 50 ? 'low' : '';
  const initiative = d20Modifier(abilityMod(state.abilities.dex));
  const activeConditions = conditionKeys(combat.conditionList);
  const effects = state.effects || [];
  const expiredEffects = effects.filter((effect) => effectExpired(effect)).length;

  return `
    <section class="card" aria-label="Combat">
      <div class="card-head">
        <h2>Combat</h2>
        <span class="hint">Level ${clamp(num(state.meta.level, 1), 1, 20)} · Proficiency ${fmt(pb)}</span>
      </div>
      <div class="inspiration-row">
        <button type="button" class="condition-chip${state.meta.inspiration ? ' on' : ''}" data-action="toggle-inspiration"
          aria-pressed="${Boolean(state.meta.inspiration)}"
          title="${state.meta.inspiration ? 'Spend it: reroll one d20 (2024) or take it as the DM granted it (2014)' : 'Mark that the character holds inspiration'}">
          ${esc(inspirationLabel())}
        </button>
        <span class="hint">${state.meta.inspiration
          ? (rulesetKey() === '2024' ? 'Held — click to spend it on a reroll.' : 'Held — click to clear it once used.')
          : 'Click to mark it held.'}</span>
      </div>
      <div class="combat-grid">
        <label class="field"><span class="label">Armor Class</span>
          <input type="number" min="0" data-path="combat.ac" data-focus-key="combat.ac" value="${esc(combat.ac)}" aria-label="Armor class">
        </label>
        <div class="field">
          <span class="label">Initiative</span>
          <div class="derived">
            <span>${fmt(initiative)}</span>
            <button type="button" class="mini-btn" data-action="roll-initiative">Roll</button>
          </div>
        </div>
        <label class="field"><span class="label">Speed</span>
          <input type="number" min="0" step="5" data-path="combat.speed" data-focus-key="combat.speed" value="${esc(combat.speed)}" aria-label="Speed in feet">
        </label>
        <label class="field"><span class="label">Hit Die</span>
          <select data-path="combat.hitDie" data-focus-key="combat.hitDie" aria-label="Hit die type">
            ${HIT_DICE.map((die) => `<option value="${die}" ${combat.hitDie === die ? 'selected' : ''}>${die}</option>`).join('')}
          </select>
        </label>
      </div>
      ${renderArmorClass(combat)}

      <div class="hp-numbers" id="combat-hp" role="group" aria-label="Hit points" tabindex="-1">
        <label class="field"><span class="label">Current HP</span>
          <input type="number" data-path="combat.curHp" data-focus-key="combat.curHp" value="${esc(combat.curHp)}" aria-label="Current hit points">
        </label>
        <label class="field"><span class="label">Max HP</span>
          <input type="number" min="0" data-path="combat.maxHp" data-focus-key="combat.maxHp" value="${esc(combat.maxHp)}" aria-label="Maximum hit points">
        </label>
        <label class="field"><span class="label">Temp HP</span>
          <input type="number" min="0" data-path="combat.tempHp" data-focus-key="combat.tempHp" value="${esc(combat.tempHp)}" aria-label="Temporary hit points">
        </label>
      </div>

      <div class="hp-bar" role="img" aria-label="${cur} of ${max} hit points${temp ? `, ${temp} temporary` : ''}">
        <div class="hp-fill ${hpClass}" style="width:${pct}%"></div>
        <span class="hp-text">${cur} / ${max}${temp ? ` (+${temp} temp)` : ''}</span>
      </div>
      ${cur > 0 ? '' : renderDeathSaves()}

      <div class="combat-grid" style="margin-top:14px;margin-bottom:0">
        <label class="field"><span class="label">Hit Dice Total</span>
          <input type="number" min="0" max="20" data-path="combat.hitDiceTotal" data-focus-key="combat.hitDiceTotal" value="${esc(combat.hitDiceTotal)}" aria-label="Total hit dice">
        </label>
        <label class="field"><span class="label">Hit Dice Spent</span>
          <input type="number" min="0" max="20" data-path="combat.hitDiceUsed" data-focus-key="combat.hitDiceUsed" value="${esc(combat.hitDiceUsed)}" aria-label="Spent hit dice">
        </label>
      </div>

      <div class="exhaustion-row">
        <span class="label">Exhaustion</span>
        <div class="stepper">
          <button type="button" class="mini-btn" data-action="exhaustion-step" data-delta="-1" aria-label="Remove one level of exhaustion">−</button>
          <input type="number" min="0" max="6" data-path="combat.exhaustion" data-focus-key="combat.exhaustion"
            value="${esc(combat.exhaustion)}" aria-label="Exhaustion level">
          <button type="button" class="mini-btn" data-action="exhaustion-step" data-delta="1" aria-label="Add one level of exhaustion">+</button>
        </div>
        <span class="exhaustion-effect">${esc(exhaustionText())}</span>
      </div>

      ${renderDefenses()}

      ${renderConcentration(combat)}

      <div class="condition-block">
        <div class="condition-head" data-empty="${activeConditions.length ? 'false' : 'true'}">
          <span class="label">Conditions</span>
          <span class="hint">Exhaustion is tracked above.</span>
        </div>
        <div class="condition-chips" role="group" aria-label="Conditions">
          ${CONDITIONS.map((condition) => {
            const on = activeConditions.includes(condition.key);
            return `<button type="button" class="condition-chip${on ? ' on' : ''}" data-action="toggle-condition"
              data-key="${condition.key}" aria-pressed="${on}" title="${esc(conditionEffect(condition, rulesetKey()))}">${condition.label}</button>`;
          }).join('')}
        </div>
        ${activeConditions.length ? `
          <ul class="condition-active">
            ${activeConditions.map((key) => {
              const condition = CONDITIONS.find((entry) => entry.key === key);
              return `<li><strong>${condition.label}</strong> ${esc(conditionEffect(condition, rulesetKey()))}</li>`;
            }).join('')}
          </ul>` : '<p class="hint condition-empty">None ticked.</p>'}

        <label class="field field-block condition-notes">
          <span class="label">Other conditions &amp; notes</span>
          <textarea rows="2" data-path="combat.conditions" data-focus-key="combat.conditions"
            placeholder="Anything the list misses…" aria-label="Other conditions and notes">${esc(combat.conditions)}</textarea>
        </label>
      </div>

      <div class="effect-block">
        <div class="effect-head">
          <span class="label">Timed effects</span>
          <div class="effect-head-actions">
            ${expiredEffects ? `<button type="button" class="mini-btn" data-action="clear-expired"
              title="Remove the effects that have run out">Clear expired</button>` : ''}
            ${effects.length ? `<button type="button" class="mini-btn" data-action="spend-round"
              title="End of round — one round off every effect">Spend a round</button>` : ''}
            <button type="button" class="mini-btn" data-action="add-row" data-list="effects"
              title="Track a spell or effect that lasts a number of rounds">+ Effect</button>
          </div>
        </div>
        ${effects.length ? `<p class="hint effect-hint">A round is 6 seconds, so a minute is 10 rounds.</p>
          ${effects.map((effect) => {
            const rounds = effectRounds(effect.rounds);
            const expired = rounds === 0;
            return `
            <div class="effect-row${expired ? ' is-expired' : ''}">
              <input type="text" data-list="effects" data-id="${effect.id}" data-field="name"
                data-focus-key="effect-${effect.id}-name" value="${esc(effect.name)}"
                placeholder="Bless, Rage…" aria-label="Effect name">
              <label class="effect-rounds">
                <input type="number" min="0" max="${EFFECT_ROUNDS_MAX}" step="1"
                  data-list="effects" data-id="${effect.id}" data-field="rounds"
                  data-focus-key="effect-${effect.id}-rounds" value="${rounds}"
                  aria-label="Rounds left on ${esc(effect.name || 'this effect')}">
                <span>${expired ? 'expired' : 'rounds'}</span>
              </label>
              <button type="button" class="mini-btn" data-action="spend-effect-round" data-id="${effect.id}"
                ${expired ? 'disabled' : ''} title="Spend one round of this effect">−1</button>
              <button type="button" class="icon-btn" data-action="remove-row" data-list="effects" data-id="${effect.id}"
                aria-label="Remove effect">×</button>
            </div>`;
          }).join('')}` : '<p class="hint effect-empty">Nothing timed. An effect added here counts down a round at a time.</p>'}
      </div>

      <div class="combat-rest">
        <button type="button" class="btn" data-action="short-rest">Short rest</button>
        <button type="button" class="btn" data-action="long-rest">Long rest</button>
      </div>
      ${shortRestOpen ? renderShortRestPrompt() : ''}
    </section>`;
}

function renderAttacks() {
  const weapons = sheetWeapons();
  const drift = state.attacks.map((attack) => attackDrift(attack, state.abilities, state.meta.level, weapons));
  const mastery = masteryAllowance(state.meta.className, state.meta.level, rulesetKey());
  const mastered = masteredCount(state.attacks);
  return `
    <section class="card attacks-card" data-multi="${state.attacks.some((attack) => attackCount(attack) > 1)}" aria-label="Attacks">
      <div class="card-head">
        <h2>Attacks</h2>
        <div class="head-actions">
          ${mastery ? `<span class="hint${mastered > mastery ? ' inv-over' : ''}">Mastery ${mastered} / ${mastery}</span>` : ''}
          <button type="button" class="mini-btn" data-action="open-srd" data-tab="weapons" title="Add a weapon from the SRD">SRD</button>
          <button type="button" class="mini-btn" data-action="add-row" data-list="companions"
            title="Add a familiar, a beast companion or a summon">+ Companion</button>
          <button type="button" class="btn small" data-action="add-row" data-list="attacks">+ Add attack</button>
        </div>
      </div>
      ${state.attacks.length ? state.attacks.map((attack, index) => {
        const weapon = weaponForAttack(attack, weapons);
        const properties = [weapon ? weaponPropertyLine(weapon) : '', attack.mastered && mastery ? 'mastered' : '']
          .filter(Boolean).join(' · ');
        return `
        <div class="attack-entry">
        <div class="attack-row${attack.srd ? ' is-srd' : ''}">
          <input type="checkbox" class="check attack-prof" data-list="attacks" data-id="${attack.id}"
            data-field="proficient" data-focus-key="attack-${attack.id}-proficient"
            ${attackProficient(attack) ? 'checked' : ''}
            title="Proficient with this weapon — its attack bonus includes your proficiency bonus (+${profBonus(state.meta.level)}). Untick a weapon this character is not trained with."
            aria-label="Proficient with ${esc(attack.name || 'this attack')}">
          <input type="text" data-list="attacks" data-id="${attack.id}" data-field="name"
            data-focus-key="attack-${attack.id}-name" value="${esc(attack.name)}" placeholder="Name" aria-label="Attack name">
          <div class="attack-bonus">
            <input type="text" data-list="attacks" data-id="${attack.id}" data-field="bonus"
              data-focus-key="attack-${attack.id}-bonus" value="${esc(attack.bonus)}" placeholder="+0" aria-label="Attack bonus">
            <label class="magic-field" title="Magic bonus — +1 for a +1 sword">
              <span aria-hidden="true">+</span>
              <input type="number" min="0" max="10" step="1" data-list="attacks" data-id="${attack.id}" data-field="magic"
                data-focus-key="attack-${attack.id}-magic" value="${num(attack.magic)}" aria-label="Magic bonus for ${esc(attack.name || 'attack')}">
            </label>
          </div>
          <label class="attack-count"${attackCount(attack) > 1 ? ' data-multi="true"' : ''}
            title="Attacks with one Attack action — 2 for Extra Attack, or a light weapon swung again with two-weapon fighting">
            <span aria-hidden="true">×</span>
            <input type="number" min="1" max="${ATTACKS_PER_ACTION_MAX}" step="1"
              data-list="attacks" data-id="${attack.id}" data-field="count"
              data-focus-key="attack-${attack.id}-count" value="${attackCount(attack)}"
              aria-label="Attacks per action for ${esc(attack.name || 'this attack')}">
          </label>
          <input type="text" class="damage-input" data-list="attacks" data-id="${attack.id}" data-field="damage"
            data-focus-key="attack-${attack.id}-damage" value="${esc(attack.damage)}" placeholder="1d8+2 slashing" aria-label="Damage">
          <div class="row-actions">
            ${mastery ? `<button type="button" class="mini-btn${attack.mastered ? ' on' : ''}" data-action="toggle-mastery" data-id="${attack.id}"
              title="Weapon Mastery — this weapon's mastery property is one you can use" aria-pressed="${attack.mastered === true}">mastery</button>` : ''}
            ${drift[index] ? `<button type="button" class="mini-btn attack-sync" data-action="sync-attack" data-id="${attack.id}"
              title="Your scores give ${esc(drift[index].bonus)} to hit and ${esc(drift[index].damage)} damage — click to use them">sync ${esc(drift[index].bonus)}</button>` : ''}
            <button type="button" class="mini-btn" data-action="roll-attack" data-id="${attack.id}"
              title="Roll ${attackCount(attack) > 1 ? `${attackCount(attack)} attacks` : 'attack'} (${fmt(d20Modifier(attackTotal(attack)))}) — one d20 per attack">d20 ${fmt(d20Modifier(attackTotal(attack)))}${attackCount(attack) > 1 ? ` ×${attackCount(attack)}` : ''}</button>
            <button type="button" class="mini-btn" data-action="roll-damage" data-id="${attack.id}"
              title="${attackCardIsCritical(attack.id) ? 'Roll damage — critical hit, dice doubled' : 'Roll damage'}">dmg</button>
            <button type="button" class="mini-btn" data-action="roll-crit" data-id="${attack.id}"
              title="Roll critical damage — weapon dice doubled, modifiers and magic added once">crit</button>
            <button type="button" class="icon-btn" data-action="remove-row" data-list="attacks" data-id="${attack.id}" aria-label="Remove attack">×</button>
          </div>
        </div>
        ${properties ? `<p class="attack-detail">${esc(properties)}</p>` : ''}
        </div>`;
      }).join('') : '<p class="empty">No attacks yet.</p>'}
    </section>`;
}

function spellFilterActive() {
  return Boolean(spellFilter.query.trim() || spellFilter.level !== 'all' || spellFilter.ritual || spellFilter.concentration);
}

/** A row matches the filters by its name and, when it is an SRD copy, its printed tags. */
function spellFilterMatches(entry) {
  const known = spellForRow(entry);
  if (spellFilter.level !== 'all' && num(entry.level) !== num(spellFilter.level)) return false;
  if (spellFilter.ritual && !(known && known.ritual)) return false;
  if (spellFilter.concentration && !(known && known.concentration)) return false;
  const terms = spellFilter.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return true;
  const haystack = [entry.name, known && known.school, known && known.desc,
    known && (known.classes || []).join(' ')].filter(Boolean).join(' ').toLowerCase();
  return terms.every((term) => haystack.includes(term));
}

function renderSpellFilters(shown, total) {
  const levelOptions = [['all', 'All levels'], ['0', 'Cantrips'], ...Array.from({ length: 9 }, (_, index) => [String(index + 1), `Level ${index + 1}`])];
  return `
      <div class="spell-filters">
        <input type="search" data-spell-filter="query" data-focus-key="spell-filter-query"
          value="${esc(spellFilter.query)}" placeholder="Filter spells…" aria-label="Filter the spell list" autocomplete="off">
        <select data-spell-filter="level" aria-label="Filter by spell level">
          ${levelOptions.map(([value, label]) => `<option value="${value}" ${spellFilter.level === value ? 'selected' : ''}>${label}</option>`).join('')}
        </select>
        <button type="button" class="chip${spellFilter.ritual ? ' active' : ''}" data-spell-filter="ritual"
          aria-pressed="${spellFilter.ritual}" title="Only spells with the ritual tag">Ritual</button>
        <button type="button" class="chip${spellFilter.concentration ? ' active' : ''}" data-spell-filter="concentration"
          aria-pressed="${spellFilter.concentration}" title="Only spells that need concentration">Concentration</button>
        ${spellFilterActive() ? '<button type="button" class="link-btn" data-action="clear-spell-filter">Clear</button>' : ''}
        <span class="hint">${shown} of ${total}</span>
      </div>`;
}

function renderSpells() {
  // The row's attack and damage buttons come from the printed formula, which is
  // only in the bundled data; ask for it once, then draw the buttons.
  ensureSpellData();
  const spell = spellStats();
  const casting = state.spellcasting;
  const pactSource = isObject(casting.pact) ? casting.pact : { total: 0, used: 0 };
  const pactTotal = clamp(Math.round(num(pactSource.total)), 0, 12);
  const pact = { total: pactTotal, used: clamp(Math.round(num(pactSource.used)), 0, pactTotal) };
  const limit = spellLimit(state.meta.className, state.meta.level, rulesetKey(), abilityMod(state.abilities[casting.ability || 'int']));
  // A class with no allowance yet — a 2014 paladin before 2nd level — shows no
  // prepared line rather than a misleading 0 / 0.
  const showsLimit = Boolean(limit && (limit.max > 0 || limit.cantrips > 0));
  const counted = limit ? spellCount(casting.spells, limit.kind) : null;
  const spellsOver = Boolean(limit && counted.chosen > limit.max);
  const cantripsOver = Boolean(limit && limit.cantrips > 0 && counted.cantrips > limit.cantrips);
  const shownSpells = casting.spells.filter(spellFilterMatches);

  return `
    <section class="card" aria-label="Spellcasting">
      <div class="card-head">
        <h2>Spellcasting</h2>
        <div class="head-actions">
          <button type="button" class="mini-btn" data-action="open-srd" data-tab="spells" title="Add a spell from the SRD">SRD</button>
          <label class="inline-field">Ability
            <select data-path="spellcasting.ability" data-focus-key="spellcasting.ability" aria-label="Spellcasting ability">
              ${ABILITIES.map((ability) => `<option value="${ability.key}" ${ability.key === casting.ability ? 'selected' : ''}>${ability.short}</option>`).join('')}
            </select>
          </label>
        </div>
      </div>
      <div class="spell-meta">
        <div><span class="label">Save DC</span><strong>${spell.dc}</strong></div>
        <div><span class="label">Attack Bonus</span><strong>${fmt(spell.attack)}</strong></div>
      </div>
      ${showsLimit ? `
        <div class="spell-limit${spellsOver || cantripsOver ? ' over' : ''}">
          <span>${limit.kind === 'known' ? 'Known' : 'Prepared'}: <strong>${counted.chosen}</strong> / ${limit.max}${spellsOver ? ' — over the limit' : ''}</span>
          ${limit.cantrips ? `<span>Cantrips: <strong>${counted.cantrips}</strong> / ${limit.cantrips}${cantripsOver ? ' — over the limit' : ''}</span>` : ''}
        </div>` : ''}
      ${casting.spells.length ? renderSpellFilters(shownSpells.length, casting.spells.length) : ''}

      <div class="slots" id="spell-slots" role="group" aria-label="Spell slots" tabindex="-1">
        ${casting.slots.map((slot, index) => {
          const total = num(slot.total);
          const used = clamp(num(slot.used), 0, total);
          const pips = Array.from({ length: Math.min(total, 12) }, (_, pipIndex) => `
            <button type="button" class="pip ${pipIndex < used ? 'filled' : ''}"
              data-action="slot-pip" data-level="${index + 1}" data-index="${pipIndex}"
              aria-label="Slot ${pipIndex + 1}, ${pipIndex < used ? 'spent' : 'available'}"
              aria-pressed="${pipIndex < used}"></button>`).join('');
          return `
            <div class="slot-row">
              <span class="slot-level" aria-hidden="true">L${index + 1}</span>
              <input class="slot-total" type="number" min="0" max="12"
                data-list="slots" data-id="${index}" data-field="total" data-focus-key="slot-${index}-total"
                value="${esc(total)}" aria-label="Level ${index + 1} spell slots total">
              <div class="pips" role="group" aria-label="Level ${index + 1} spell slots: ${used} of ${total} spent">${pips || '<span class="muted small" aria-hidden="true">—</span>'}</div>
              <span class="slot-used">${used}/${total}</span>
            </div>`;
        }).join('')}
        ${pact.total > 0 ? `
          <div class="slot-row pact-row">
            <span class="slot-level">Pact</span>
            <input class="slot-total" type="number" min="0" max="12"
              data-path="spellcasting.pact.total" data-focus-key="pact.total"
              value="${esc(pact.total)}" aria-label="Pact Magic slots total">
            <div class="pips" role="group" aria-label="Pact Magic slots: ${pact.used} of ${pact.total} spent">${Array.from({ length: Math.min(pact.total, 12) }, (_, pipIndex) => `
              <button type="button" class="pip ${pipIndex < pact.used ? 'filled' : ''}"
                data-action="pact-pip" data-index="${pipIndex}"
                aria-label="Pact slot ${pipIndex + 1}, ${pipIndex < pact.used ? 'spent' : 'available'}"
                aria-pressed="${pipIndex < pact.used}"></button>`).join('')}</div>
            <span class="slot-used">${pact.used}/${pact.total}</span>
          </div>` : `
          <button type="button" class="link-btn" data-action="pact-add"
            title="Warlock Pact Magic slots, which return on a short rest">+ Pact Magic slots</button>`}
      </div>

      <div class="spell-list" id="spell-list" role="group" aria-label="Spell list" tabindex="-1">
        ${shownSpells.length ? shownSpells.map((entry) => {
          const known = spellForRow(entry);
          const stat = known ? spellStatLine(known) : '';
          return `
          <div class="spell-entry">
          <div class="spell-row${entry.srd ? ' is-srd' : ''}">
            <input type="checkbox" class="check" data-list="spells" data-id="${entry.id}" data-field="prepared"
              data-focus-key="spell-${entry.id}-prepared" ${entry.prepared ? 'checked' : ''} aria-label="Prepared">
            <input type="text" data-list="spells" data-id="${entry.id}" data-field="name"
              data-focus-key="spell-${entry.id}-name" value="${esc(entry.name)}" placeholder="Spell name" aria-label="Spell name">
            <select data-list="spells" data-id="${entry.id}" data-field="level"
              data-focus-key="spell-${entry.id}-level" aria-label="Spell level">
              <option value="0" ${num(entry.level) === 0 ? 'selected' : ''}>Cantrip</option>
              ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((level) => `
                <option value="${level}" ${num(entry.level) === level ? 'selected' : ''}>Level ${level}</option>
              `).join('')}
            </select>
            <div class="row-actions">
              ${known && spellIsAttack(known) ? `<button type="button" class="mini-btn" data-action="spell-attack" data-id="${entry.id}"
                title="Roll a spell attack with this sheet's spell attack bonus"
                aria-label="Roll a spell attack for ${esc(entry.name || 'spell')}">atk</button>` : ''}
              ${known && spellRowFormula(entry, known) ? `<button type="button" class="mini-btn" data-action="spell-damage" data-id="${entry.id}"
                title="Roll the printed damage (${esc(spellRowFormula(entry, known))})"
                aria-label="Roll damage for ${esc(entry.name || 'spell')}">dmg</button>` : ''}
              <button type="button" class="mini-btn" data-action="cast-spell" data-id="${entry.id}"
                title="${known && castAsRitual(entry.level, known) ? 'Cast as a ritual: no slot spent, concentration held and the duration started' : 'Spend a slot, hold concentration and start the duration'}"
                aria-label="Cast ${esc(entry.name || 'spell')}">cast</button>
              <button type="button" class="icon-btn" data-action="remove-row" data-list="spells" data-id="${entry.id}" aria-label="Remove spell">×</button>
            </div>
          </div>
          ${stat ? `<p class="spell-detail" title="${esc(known.desc || '')}">${esc(stat)}</p>` : ''}
          ${entry.notes ? `<details class="item-detail spell-note"><summary>Description</summary><p>${esc(entry.notes)}</p></details>` : ''}
          </div>`;
        }).join('') : `<p class="empty">${casting.spells.length ? 'No spells match these filters.' : 'No spells yet.'}</p>`}
      </div>
      <button type="button" class="btn small" data-action="add-row" data-list="spells">+ Add spell</button>
    </section>`;
}

function renderInventory() {
  const weight = carriedWeight();
  const capacity = Math.max(0, num(state.abilities.str) * 15);
  const over = capacity > 0 && weight > capacity;
  const attuned = attunedCount(state.inventory);
  const tooManyAttuned = attuned > ATTUNEMENT_LIMIT;

  return `
    <section class="card" aria-label="Inventory">
      <div class="card-head">
        <h2>Inventory</h2>
        <div class="head-actions">
          <span class="hint">${state.inventory.length} item${state.inventory.length === 1 ? '' : 's'}</span>
          <button type="button" class="mini-btn" data-action="open-srd" data-tab="gear" title="Add equipment from the SRD">SRD</button>
          <button type="button" class="mini-btn" data-action="open-srd" data-tab="items" title="Add a magic item from the SRD">Magic items</button>
        </div>
      </div>
      <div class="inv-summary ${over || tooManyAttuned ? 'over' : ''}">
        <span>Carried: <strong>${Number(weight.toFixed(1))} lb</strong> / capacity ${capacity} lb</span>
        <span>${over ? 'Encumbered' : 'Unencumbered'}</span>
        <span class="${tooManyAttuned ? 'inv-over' : ''}">Attuned: <strong>${attuned}</strong> / ${ATTUNEMENT_LIMIT}${tooManyAttuned ? ' — over the limit' : ''}</span>
      </div>
      <div class="item-list">
        ${state.inventory.length ? state.inventory.map((item) => `
          <div class="item-entry">
          <div class="item-row${item.srd ? ' is-srd' : ''}">
            <input type="checkbox" class="check item-attuned" data-list="inventory" data-id="${item.id}"
              data-field="attuned" data-focus-key="item-${item.id}-attuned"
              ${item.attuned === true ? 'checked' : ''}
              title="Attuned — one of the three magic items attunement allows"
              aria-label="Attuned to ${esc(item.name || 'this item')}">
            <input type="text" data-list="inventory" data-id="${item.id}" data-field="name"
              data-focus-key="item-${item.id}-name" value="${esc(item.name)}" placeholder="Item" aria-label="Item name">
            <input type="number" min="0" data-list="inventory" data-id="${item.id}" data-field="qty"
              data-focus-key="item-${item.id}-qty" value="${esc(item.qty)}" aria-label="Quantity">
            <input type="number" min="0" step="0.1" data-list="inventory" data-id="${item.id}" data-field="weight"
              data-focus-key="item-${item.id}-weight" value="${esc(item.weight)}" aria-label="Weight each in pounds">
            <div class="row-actions">
              <button type="button" class="mini-btn" data-action="item-qty" data-id="${item.id}" data-delta="-1"
                ${num(item.qty) > 0 ? '' : 'disabled'} title="Use one — an arrow, a potion, a charge"
                aria-label="Use one ${esc(item.name || 'item')}">−1</button>
              <button type="button" class="icon-btn" data-action="remove-row" data-list="inventory" data-id="${item.id}" aria-label="Remove item">×</button>
            </div>
          </div>
          ${item.notes ? `<details class="item-detail"><summary>Description</summary><p>${esc(item.notes)}</p></details>` : ''}
          </div>`).join('') : '<p class="empty">Your pack is empty.</p>'}
      </div>
      <button type="button" class="btn small" data-action="add-row" data-list="inventory">+ Add item</button>
      <div class="currency">
        ${COINS.map((coin) => `
          <label class="coin coin-${coin}">
            <span>${coin.toUpperCase()}</span>
            <input type="number" min="0" data-path="currency.${coin}" data-focus-key="currency.${coin}"
              value="${esc(state.currency[coin])}" aria-label="${coin}">
          </label>`).join('')}
      </div>
    </section>`;
}

/**
 * The class resources the sheet's class and level grant. Their maximum is the
 * class's, so only the spend is a control; a resource the SRD leaves unlimited
 * prints as such instead of offering pips.
 */
function renderClassResources() {
  const resources = classResourceList(state.meta.className, state.meta.level, state.abilities, rulesetKey());
  if (!resources.length) return '';
  return `
      <div class="resource-block">
        <div class="resource-head">
          <span class="label">Class resources</span>
          <span class="hint">${esc(String(state.meta.className || '').trim())} ${num(state.meta.level)} · ${esc(RULESETS[rulesetKey()].short)}</span>
        </div>
        <div class="resource-list">
          ${resources.map((resource) => {
            const used = resourceUsed(state, resource);
            const unlimited = resource.max === null;
            const max = unlimited ? 0 : Math.max(0, Math.round(resource.max));
            const details = [resource.die || '', resource.note || '', resourceRechargeLabel(resource)]
              .filter(Boolean).join(' · ');
            const pips = unlimited ? '' : Array.from({ length: Math.min(max, 20) }, (_, pipIndex) => `
              <button type="button" class="pip ${pipIndex < used ? 'filled' : ''}"
                data-action="resource-pip" data-resource="${esc(resource.key)}" data-index="${pipIndex}"
                aria-label="Use ${pipIndex + 1}, ${pipIndex < used ? 'spent' : 'available'}"
                aria-pressed="${pipIndex < used}"></button>`).join('');
            return `
            <div class="resource-row">
              <div class="resource-name">
                <strong>${esc(resource.name)}</strong>
                <small>${esc(details)}</small>
              </div>
              <div class="pips resource-pips" role="group" aria-label="${esc(resource.name)}: ${unlimited ? 'unlimited' : `${used} of ${max} spent`}">${pips || '<span class="muted small" aria-hidden="true">—</span>'}</div>
              <span class="resource-count">${unlimited ? 'Unlimited' : max === 0 ? 'none' : `${Math.max(0, max - used)} of ${max} left`}</span>
            </div>`;
          }).join('')}
        </div>
      </div>`;
}

function renderFeatures() {
  return `
    <section class="card" aria-label="Features and traits">
      <div class="card-head">
        <h2>Features &amp; Traits</h2>
        <div class="head-actions">
          <button type="button" class="mini-btn" data-action="open-srd" data-tab="features" title="Add a class feature from the SRD">SRD</button>
          <button type="button" class="mini-btn" data-action="open-srd" data-tab="feats" title="Add a feat from the SRD">Feats</button>
          <button type="button" class="btn small" data-action="add-row" data-list="features">+ Add feature</button>
        </div>
      </div>
      ${renderClassResources()}
      ${renderSpeciesTraits()}
      <div class="feature-list">
        ${state.features.length ? state.features.map((feature) => {
          // A counter is opt-in, so a feature without one renders as it always did.
          const uses = isObject(feature.uses) ? feature.uses : null;
          return `
          <div class="feature-row${feature.srd ? ' is-srd' : ''}">
            <div class="feature-head">
              <input type="text" data-list="features" data-id="${feature.id}" data-field="name"
                data-focus-key="feature-${feature.id}-name" value="${esc(feature.name)}" placeholder="Feature name" aria-label="Feature name">
              ${isAsiFeature(feature) ? `<button type="button" class="mini-btn" data-action="apply-asi" data-id="${feature.id}" title="Raise an ability score">apply</button>` : ''}
              ${uses ? '' : `<button type="button" class="mini-btn" data-action="feature-uses-add" data-id="${feature.id}" title="Track uses or charges" aria-label="Track uses for ${esc(feature.name || 'feature')}">uses</button>`}
              <button type="button" class="icon-btn" data-action="remove-row" data-list="features" data-id="${feature.id}" aria-label="Remove feature">×</button>
            </div>
            ${uses ? `
              <div class="feature-uses">
                <span class="label">Uses</span>
                <button type="button" class="mini-btn" data-action="feature-use" data-id="${feature.id}" data-delta="-1" aria-label="Give one use back">−</button>
                <input type="number" min="0" max="99" data-list="features" data-id="${feature.id}" data-field="uses.used"
                  data-focus-key="feature-${feature.id}-used" value="${esc(clamp(num(uses.used), 0, num(uses.max)))}" aria-label="Uses spent">
                <span class="feature-uses-sep">/</span>
                <input type="number" min="0" max="99" data-list="features" data-id="${feature.id}" data-field="uses.max"
                  data-focus-key="feature-${feature.id}-max" value="${esc(clamp(num(uses.max), 0, 99))}" aria-label="Uses maximum">
                <button type="button" class="mini-btn" data-action="feature-use" data-id="${feature.id}" data-delta="1" aria-label="Mark one use spent">+</button>
                <select data-list="features" data-id="${feature.id}" data-field="uses.recharge"
                  data-focus-key="feature-${feature.id}-recharge" aria-label="When uses return">
                  <option value="short" ${uses.recharge === 'short' ? 'selected' : ''}>Short rest</option>
                  <option value="long" ${uses.recharge === 'long' ? 'selected' : ''}>Long rest</option>
                  <option value="none" ${uses.recharge === 'none' ? 'selected' : ''}>Never</option>
                </select>
                <button type="button" class="icon-btn" data-action="feature-uses-remove" data-id="${feature.id}" aria-label="Stop tracking uses">×</button>
              </div>` : ''}
            <textarea rows="2" data-list="features" data-id="${feature.id}" data-field="notes"
              data-focus-key="feature-${feature.id}-notes" placeholder="How it works…" aria-label="Feature description">${esc(feature.notes)}</textarea>
          </div>`;
        }).join('') : '<p class="empty">No features recorded.</p>'}
      </div>
    </section>`;
}

function renderNotes() {
  return `
    <section class="card" aria-label="Notes">
      <div class="card-head">
        <h2>Notes</h2>
        <span class="hint">Backstory, quests, allies</span>
      </div>
      <textarea class="notes-area" data-path="notes" data-focus-key="notes"
        placeholder="Everything else about your adventurer…" aria-label="Character notes">${esc(state.notes)}</textarea>
    </section>`;
}

/**
 * The print pack: spells and features get their own page instead of running
 * past the two-column sheet, so the paper copy has somewhere to read them.
 * It exists only for paper; the screen keeps the editable cards.
 */
function renderPrintPack() {
  const spells = state.spellcasting.spells;
  const features = state.features;
  if (!spells.length && !features.length) return '';
  return `
    <section class="print-pack" aria-hidden="true">
      ${spells.length ? `
        <div class="print-pack-block">
          <h2>Spells</h2>
          <ul class="print-pack-list">
            ${spells.map((entry) => {
              const known = spellForRow(entry);
              return `<li class="print-pack-row">
                <strong>${esc(entry.name || 'Spell')}</strong>
                <span class="print-pack-meta">${num(entry.level) === 0 ? 'Cantrip' : `Level ${num(entry.level)}`}${entry.prepared ? ' · prepared' : ''}</span>
                ${known ? `<span class="print-pack-note">${esc(spellStatLine(known))}</span>` : ''}
                ${entry.notes ? `<span class="print-pack-note">${esc(entry.notes)}</span>` : ''}
              </li>`;
            }).join('')}
          </ul>
        </div>` : ''}
      ${features.length ? `
        <div class="print-pack-block">
          <h2>Features</h2>
          <ul class="print-pack-list">
            ${features.map((feature) => `<li class="print-pack-row">
              <strong>${esc(feature.name || 'Feature')}</strong>
              ${isObject(feature.uses) ? `<span class="print-pack-meta">${num(feature.uses.max)} uses</span>` : ''}
              ${feature.notes ? `<span class="print-pack-note">${esc(feature.notes)}</span>` : ''}
            </li>`).join('')}
          </ul>
        </div>` : ''}
    </section>`;
}

/**
 * The session journal: what happened, newest first, so a table can recap after
 * a reload. It is part of the sheet, so it prints with it; rolls are muted and
 * rests and levels carry a little weight.
 */
function renderJournalFilters(matchCount, total) {
  return `
      <div class="journal-filters">
        <input type="search" data-journal-filter="query" data-focus-key="journal-filter-query"
          value="${esc(journalFilter.query)}" placeholder="Search the journal…" aria-label="Search the journal" autocomplete="off">
        <select data-journal-filter="kind" data-focus-key="journal-filter-kind" aria-label="Filter the journal by kind">
          ${JOURNAL_FILTER_KINDS.map(([value, label]) => `<option value="${value}" ${journalFilter.kind === value ? 'selected' : ''}>${label}</option>`).join('')}
        </select>
        ${journalFilterActive(journalFilter) ? '<button type="button" class="link-btn" data-action="clear-journal-filter">Clear</button>' : ''}
        <span class="hint">${matchCount} of ${total}</span>
      </div>`;
}

function renderJournal() {
  const entries = Array.isArray(state.journal) ? state.journal : [];
  const filtered = journalFilterActive(journalFilter);
  const matches = journalVisibleEntries(entries, journalFilter);
  const shown = matches.slice(0, JOURNAL_SHOWN);
  // The printed journal follows the filter too, oldest first like the sheet;
  // with no filter it is every kept entry rather than the card's window.
  const printed = filtered ? matches.slice().reverse() : entries;
  const recap = journalRecap(journalSession(entries));
  const recapLine = journalRecapText(recap);
  return `
    <section class="card" id="journal" aria-label="Journal" tabindex="-1" data-empty="${entries.length ? 'false' : 'true'}">
      <div class="card-head">
        <h2>Journal</h2>
        <span class="hint">${entries.length ? `Newest first · ${entries.length} kept` : 'Rests, levels, casts, HP, rolls'}</span>
      </div>
      ${entries.length ? renderJournalFilters(matches.length, entries.length) : ''}
      ${entries.length && recap && recapLine
        ? `<p class="journal-recap"><strong>Since ${esc(journalWhen(recap.since))}</strong> · ${esc(recapLine)}</p>`
        : ''}
      ${!entries.length
        ? '<p class="empty">Nothing journaled yet. A rest, a level, a cast, a hit-point change or a roll writes a line here.</p>'
        : shown.length
          ? `<ol class="journal-list">${shown.map((entry) => `
            <li class="journal-entry journal-${esc(entry.kind)}">
              <span class="journal-time">${esc(journalWhen(entry.at))}</span>
              <span class="journal-text">${esc(entry.text)}</span>
            </li>`).join('')}</ol>`
          : '<p class="empty">No journal entries match this filter.</p>'}
      ${printed.length
        ? `${filtered
            ? `<p class="journal-print-note">Filtered journal — ${esc(journalFilterSummary(journalFilter))} · ${matches.length} of ${entries.length} entries</p>`
            : ''}
          <ol class="journal-print" aria-hidden="true">${printed.map((entry) => `
            <li class="journal-entry journal-${esc(entry.kind)}">
              <span class="journal-time">${esc(journalDate(entry.at))}</span>
              <span class="journal-text">${esc(entry.text)}</span>
            </li>`).join('')}</ol>`
        : ''}
      ${matches.length > shown.length
        ? `<p class="journal-note">${filtered
            ? `Newest ${shown.length} of ${matches.length} matches; clear the filter to see the plain list.`
            : `Newest ${shown.length} of ${entries.length}; the oldest are dropped past ${JOURNAL_LIMIT}.`}</p>`
        : ''}
      ${entries.length
        ? `<div class="journal-actions">
            <button type="button" class="link-btn" data-action="journal-session">New session</button>
            <button type="button" class="link-btn" data-action="export-journal">Export journal</button>
            <button type="button" class="link-btn" data-action="clear-journal">Clear journal</button>
          </div>`
        : ''}
    </section>`;
}

/**
 * The creatures the character brings to the fight: a familiar, a beast
 * companion, an animal the druid conjured or the form Wild Shape took. Each row
 * holds the numbers a stat block turns on, so a hit is ticked off here instead
 * of on scrap paper. Nothing is derived from the character: the sheet does not
 * guess at a creature it does not carry. The card is left off while the list is
 * empty, and **+ Companion** in the Attacks card adds the first one.
 */
function renderCompanions() {
  const companions = Array.isArray(state.companions) ? state.companions : [];
  if (!companions.length) return '';
  return `
    <section class="card companions-card" aria-label="Companions and summons">
      <div class="card-head">
        <h2>Companions &amp; Summons</h2>
        <div class="head-actions">
          <button type="button" class="btn small" data-action="add-row" data-list="companions">+ Companion</button>
        </div>
      </div>
      ${companions.map((companion) => {
        const max = companionHpMax(companion.hpMax);
        const cur = clamp(Math.round(num(companion.hpCur, max)), 0, max);
        const down = max > 0 && cur === 0;
        const who = esc(companion.name || 'this companion');
        return `
        <div class="companion-row${down ? ' is-down' : ''}">
          <input type="text" class="companion-name" data-list="companions" data-id="${companion.id}" data-field="name"
            data-focus-key="companion-${companion.id}-name" value="${esc(companion.name)}"
            placeholder="Name" aria-label="Companion name">
          <label class="companion-ac">
            <span class="label">AC</span>
            <input type="number" min="0" max="40" data-list="companions" data-id="${companion.id}" data-field="ac"
              data-focus-key="companion-${companion.id}-ac" value="${esc(companion.ac)}"
              aria-label="Armor class of ${who}">
          </label>
          <div class="companion-hp" role="group" aria-label="Hit points of ${who}: ${cur} of ${max}${down ? ', down' : ''}">
            <span class="label">HP</span>
            <input type="number" min="0" max="${max}" data-list="companions" data-id="${companion.id}" data-field="hpCur"
              data-focus-key="companion-${companion.id}-hpCur" value="${cur}"
              aria-label="Current hit points of ${who}">
            <span aria-hidden="true">/</span>
            <input type="number" min="0" max="999" data-list="companions" data-id="${companion.id}" data-field="hpMax"
              data-focus-key="companion-${companion.id}-hpMax" value="${max}"
              aria-label="Maximum hit points of ${who}">
            <button type="button" class="mini-btn" data-action="companion-damage" data-id="${companion.id}"
              ${down ? 'disabled' : ''} title="Take one hit point off" aria-label="Take one hit point off ${who}">−</button>
            <button type="button" class="mini-btn" data-action="companion-heal" data-id="${companion.id}"
              title="Give one hit point back" aria-label="Give one hit point back to ${who}">+</button>
            ${down ? '<span class="companion-down">down</span>' : ''}
          </div>
          <button type="button" class="icon-btn companion-remove" data-action="remove-row" data-list="companions" data-id="${companion.id}"
            aria-label="Remove ${who}">×</button>
          <input type="text" class="companion-attack" data-list="companions" data-id="${companion.id}" data-field="attack"
            data-focus-key="companion-${companion.id}-attack" value="${esc(companion.attack)}"
            placeholder="Attack: +4 to hit, 1d6+2 piercing" aria-label="Attack of ${who}">
          <textarea rows="2" class="companion-notes" data-list="companions" data-id="${companion.id}" data-field="notes"
            data-focus-key="companion-${companion.id}-notes" placeholder="What it can do…"
            aria-label="Notes on ${who}">${esc(companion.notes)}</textarea>
          ${companion.notes ? `<p class="companion-print-notes">${esc(companion.notes)}</p>` : ''}
        </div>`;
      }).join('')}
    </section>`;
}

/*
 * The start screen: the only place a character begins. It is the whole page on
 * a first visit, and the same screen over an existing sheet when **New
 * character** is pressed. Each path below ends on the ordinary sheet.
 */
function startView() {
  const who = String(state.meta.name || '').trim() || 'this character';
  return `
    <header class="topbar start-topbar">
      <div class="brand">
        <span class="brand-mark" aria-hidden="true">⚔</span>
        <div>
          <h1>Adventurer’s Ledger</h1>
          <p>Solo character sheet</p>
        </div>
      </div>
      ${hasCharacter ? '<div class="topbar-actions"><button type="button" class="btn small" data-action="cancel-start">Back to my character</button></div>' : ''}
    </header>
    <main class="sheet start-sheet">
      ${renderSafetyBanner()}
      <section class="card start-screen" aria-label="Start a character">
        <p class="start-eyebrow">${hasCharacter ? 'New character' : 'Start here'}</p>
        <h2 class="start-title">${hasCharacter ? 'Start a new character' : 'Create your character'}</h2>
        <p class="start-lead">Every character begins here, then lives on one sheet: the same cards for one you build, one you fill in yourself, and one you import. Once you start, you are editing — there is no separate create mode.</p>
        ${otherTabSheet
          ? `<p class="start-notice" role="status">Another tab saved <strong>${esc(who)}</strong> while this screen was open. It is loaded here now, so opening it and starting a new character are both safe: the start asks first and keeps it under History. <button type="button" class="link-btn" data-action="cancel-start">Open it</button></p>`
          : hasCharacter
            ? `<p class="start-current"><strong>${esc(who)}</strong> stays exactly as it is until you choose a starting point, and is kept under History when you do. <button type="button" class="link-btn" data-action="cancel-start">Keep my current character</button></p>`
            : ''}
        <div class="start-paths">
          <button type="button" class="start-path" data-action="start-build">
            <span class="start-path-head"><strong>Guided build</strong><span class="start-path-tag">Five steps</span></span>
            <span>Class and level, ability scores, skills, kit, review — a playable sheet at the end.</span>
          </button>
          <button type="button" class="start-path" data-action="start-blank">
            <span class="start-path-head"><strong>Blank sheet</strong></span>
            <span>Empty fields to fill in yourself, for a homebrew class or a character already written down.</span>
          </button>
          <button type="button" class="start-path" data-action="start-import">
            <span class="start-path-head"><strong>Import a sheet</strong></span>
            <span>A JSON backup, a saved D&D Beyond character (v5), or a CSV from this sheet. Rows a CSV does not mention are kept.</span>
          </button>
        </div>
      </section>
      <footer class="footer">
        <span>${hasCharacter ? 'Your current character is saved in this browser.' : 'Nothing is saved until you choose where to begin.'}</span>
        <span>SRD 5.1 &amp; 5.2 data © Wizards of the Coast, CC BY 4.0.</span>
        <span>Built for a lone adventurer.</span>
        <span class="footer-version" title="Adventurer’s Ledger version">v${APP_VERSION}</span>
      </footer>
      <input type="file" id="import-file" accept="application/json,.json,text/csv,.csv" hidden>
    </main>`;
}

function view() {
  const pb = profBonus(state.meta.level);
  return `
    <nav class="sheet-jumps" aria-label="Sheet sections">
      <span class="sheet-jumps-label">Jump to</span>
      <a href="#combat-hp">Hit points</a>
      <a href="#saving-throws">Saving throws</a>
      <a href="#spell-slots">Spell slots</a>
      <a href="#spell-list">Spells</a>
      <a href="#journal">Journal</a>
    </nav>
    <header class="topbar">
      <div class="brand">
        <span class="brand-mark" aria-hidden="true">⚔</span>
        <div>
          <h1>Adventurer’s Ledger</h1>
          <p>Solo character sheet · ${esc(RULESETS[rulesetKey()].short)}</p>
        </div>
      </div>
      <div class="topbar-actions">
        <span class="save-state ${saveStatus.saving ? 'is-saving' : ''}" id="save-state">${esc(saveStatus.text)}</span>
        <button type="button" class="btn small" data-action="undo">Undo</button>
        <button type="button" class="btn small" data-action="history">History</button>
        <button type="button" class="btn small" data-action="audit"
          title="Everything the sheet thinks is wrong, in one list">Audit</button>
        <button type="button" class="btn small" data-action="print">Print</button>
        <button type="button" class="btn small" data-action="export" title="Download the whole sheet as a JSON backup">Export JSON</button>
        <button type="button" class="btn small" data-action="export-csv"
          title="Download inventory, attacks, spells, tools and languages as a spreadsheet you can edit and import back">Export CSV</button>
        <button type="button" class="btn small" data-action="share-link"
          title="Copy a link that opens this sheet, journal included">Share</button>
        <button type="button" class="btn small" data-action="homebrew"
          title="Import or export homebrew spells, weapons, armour, items, class features, species and subclasses">Homebrew</button>
        <button type="button" class="btn small" data-action="import"
          title="Import a JSON backup, a saved D&D Beyond character, or a CSV of inventory, attacks, spells, tools and languages">Import</button>
        <button type="button" class="btn small" data-action="new-character" title="Start a new character: guided build, blank sheet or import">New character</button>
      </div>
    </header>
    <main class="sheet">
      ${renderSafetyBanner()}
      ${renderIdentity(pb)}
      <div class="columns">
        <div class="col">
          ${renderAbilities(pb)}
          ${renderSkills()}
          ${renderProficiencies()}
          ${renderDice()}
          ${renderInventory()}
        </div>
        <div class="col">
          ${renderCombat(pb)}
          ${renderAttacks()}
          ${renderCompanions()}
          ${renderSpells()}
          ${renderFeatures()}
          ${renderNotes()}
          ${renderJournal()}
        </div>
      </div>
      ${renderPrintPack()}
      <footer class="footer">
        <span>Changes save to this browser automatically.</span>
        <span>SRD 5.1 &amp; 5.2 data © Wizards of the Coast, CC BY 4.0.</span>
        <span>Built for a lone adventurer.</span>
        <span class="footer-version" title="Adventurer’s Ledger version">v${APP_VERSION}</span>
      </footer>
    </main>
    <input type="file" id="import-file" accept="application/json,.json,text/csv,.csv" hidden>
    ${renderRollCard()}
  `;
}

/**
 * One sum written the way it was worked out -- the die, every term that moved
 * it -- ending on the total it added up to. Shared by the pinned card and the
 * Dice log so both lines do their arithmetic in the same order.
 */
function rollSumText(dieText, base, penalty, total) {
  // `fmt` writes a modifier as one token (+3); a sum reads better with the sign
  // held away from its number, so the space goes in here.
  const term = (value) => `${fmt(value).replace(/^([-+])/, '$1 ')}`;
  const terms = [dieText];
  const modifier = Math.round(num(base));
  if (modifier) terms.push(term(modifier));
  const exhaustion = Math.round(num(penalty));
  if (exhaustion) terms.push(`${term(exhaustion)} exhaustion`);
  return `${terms.join(' ')} = ${total}`;
}

/**
 * The sum a pinned roll was added up from: d20 11 + 3 = 14. The kept die is the
 * one that counted; a die thrown away by advantage or disadvantage is left out
 * of a sum it did not join.
 */
function rollMathText(result, base, penalty) {
  return rollSumText(`d20 ${result.dice[result.kept]}`, base, penalty, result.total);
}

/**
 * The log line a d20 test writes. Unlike the card it keeps the die advantage or
 * disadvantage threw away, in brackets, and like the card it ends on the total.
 */
function rollLogText(result, base, penalty) {
  const shown = result.dice.map((value, at) => (at === result.kept ? `${value}` : `(${value})`)).join('/');
  return rollSumText(`d20 ${shown}`, base, penalty, result.total);
}

/** Whether a total clears the DC it was rolled against; no DC means no verdict. */
function dcVerdict(total, dc) {
  const target = Math.round(num(dc));
  if (target <= 0) return '';
  return num(total) >= target ? 'success' : 'failure';
}

/**
 * A rolled total taken off the character: temporary hit points go first, and
 * current HP never drops below zero. Returns the pools after the hit so the
 * caller can write them down and say what absorbed what.
 */
function damageHp(combat, amount) {
  const total = Math.max(0, Math.round(num(amount)));
  const temp = Math.max(0, Math.round(num(combat && combat.tempHp)));
  const cur = Math.max(0, Math.round(num(combat && combat.curHp)));
  const absorbed = Math.min(temp, total);
  const taken = Math.min(cur, total - absorbed);
  return { absorbed, taken, tempHp: temp - absorbed, curHp: cur - taken };
}

/** A rolled total given back: healing stops at maximum HP and never touches temp. */
function healHp(combat, amount) {
  const total = Math.max(0, Math.round(num(amount)));
  const cur = Math.max(0, Math.round(num(combat && combat.curHp)));
  const max = Math.max(0, Math.round(num(combat && combat.maxHp)));
  const curHp = Math.max(cur, Math.min(max, cur + total));
  return { healed: curHp - cur, curHp };
}

/**
 * The dice the pinned card draws, in the order they were thrown, and how many
 * it leaves out. A four-attack row with advantage throws eight; the card draws
 * the first four and the sums beside them still name every roll that counted.
 */
function rollDiceFaces(results, cap = ROLL_DICE_MAX) {
  const faces = results.flatMap((result) => result.dice
    .map((value, at) => ({ value, dropped: at !== result.kept })));
  const limit = Math.max(0, Math.round(num(cap)));
  return { faces: faces.slice(0, limit), hidden: Math.max(0, faces.length - limit) };
}

/**
 * One die drawn as the hexagon d20 every player pictures: the outline, the
 * icosahedron inner triangle and the face that came up. The drawing is
 * decoration, so the value is written again in the sum beside it and the total
 * stays in type -- a die too small to read never hides the result.
 */
function renderDieFace(value, dropped, index = 0) {
  return `
          <svg class="roll-die${dropped ? ' is-dropped' : ''}" style="--i:${index}" viewBox="0 0 60 66" aria-hidden="true" focusable="false">
            <polygon class="roll-die-shell" points="30,2 56,17 56,49 30,64 4,49 4,17" />
            <polygon class="roll-die-facet" points="30,2 56,49 4,49" />
            <text class="roll-die-value" x="30" y="34" text-anchor="middle" dominant-baseline="central">${value}</text>
            ${dropped ? '<line class="roll-die-strike" x1="12" y1="54" x2="48" y2="12" />' : ''}
          </svg>`;
}

/** The pinned result of the last skill, save, attack or initiative roll. */
function renderRollCard() {
  if (!lastRoll) return '';
  const { label, base, penalty, mode, conditions = [], advantages = [], caveats = [], autoFail = false } = lastRoll;
  // One result per attack: a row with Extra Attack rolls two d20s and holds both.
  const results = Array.isArray(lastRoll.results) && lastRoll.results.length
    ? lastRoll.results
    : [{ dice: lastRoll.dice, kept: lastRoll.kept, total: lastRoll.total, note: lastRoll.note }];
  const many = results.length > 1;
  // The card redraws on every keystroke elsewhere on the sheet, so the tumble
  // plays only on the render that followed a roll.
  const fresh = rollAnimates;
  rollAnimates = false;
  // Dice are drawn in the order they were thrown and capped, because the sums
  // below carry every roll that counted.
  const { faces: drawnFaces, hidden: hiddenFaces } = rollDiceFaces(results);
  const mathLine = (result, index) => {
    const text = rollMathText(result, base, penalty);
    const at = text.lastIndexOf(' = ');
    const sum = `<span class="roll-math">${esc(text.slice(0, at))} <span class="roll-math-eq">=</span> <strong>${esc(text.slice(at + 3))}</strong></span>`;
    return many ? `<span class="roll-math-row">${index + 1}. ${sum}</span>` : sum;
  };
  const totalText = autoFail ? 'Fail' : results.map((result) => `${result.total}`).join(' · ');
  const readout = autoFail ? 'failed' : results.map((result) => rollMathText(result, base, penalty)).join(' / ');
  const notes = [mode === 'normal' ? '' : mode,
    ...results.map((result, index) => (result.note ? `${many ? `${index + 1}: ` : ''}${result.note}` : '')),
    ...conditions, ...advantages]
    .filter(Boolean).join(' · ');
  // The DC the roll was made against, read as success or failure.
  const dc = Math.round(num(lastRoll.dc));
  const verdict = !autoFail && results.length === 1 ? dcVerdict(results[0].total, dc) : '';
  const spoken = verdict ? `${readout} — ${verdict} against DC ${dc}` : readout;
  return `
    <div class="roll-card${fresh ? ' is-rolling' : ''}" role="status" aria-live="polite" aria-label="${esc(label)}: ${esc(spoken)}">
      <div class="roll-card-head">
        <span class="roll-card-label">${esc(label)}</span>
        <button type="button" class="icon-btn" data-action="dismiss-roll"
          title="Dismiss" aria-label="Dismiss the roll result">×</button>
      </div>
      <div class="roll-card-main">
        ${autoFail ? '' : `<div class="roll-card-dice">${drawnFaces
    .map((face, index) => renderDieFace(face.value, face.dropped, index)).join('')}${hiddenFaces
    ? `<span class="roll-die-more">+${hiddenFaces} more</span>` : ''}</div>`}
        <div class="roll-card-read">
          <span class="roll-card-total${many ? ' is-many' : ''}">${totalText}</span>
          <span class="roll-card-break">${autoFail ? 'no roll' : results.map(mathLine).join('')}</span>
          ${verdict ? `<span class="roll-card-dc${verdict === 'success' ? ' is-success' : ''}">vs DC ${dc} — ${verdict}</span>` : ''}
          ${notes ? `<span class="roll-card-note">${esc(notes)}</span>` : ''}
          ${caveats.length ? `<span class="roll-card-note">${esc(caveats.join(' · '))}</span>` : ''}
        </div>
      </div>
    </div>`;
}

/* ------------------------------------------------------------------ */
/* Render (preserves focus + caret across full re-renders)            */
/* ------------------------------------------------------------------ */

function render() {
  const active = document.activeElement;
  const focusKey = active && active.dataset ? active.dataset.focusKey : null;
  const selectionStart = focusKey && typeof active.selectionStart === 'number' ? active.selectionStart : null;
  const selectionEnd = focusKey && typeof active.selectionEnd === 'number' ? active.selectionEnd : null;
  const requested = pendingFocus || focusKey;
  const isNewRow = Boolean(pendingFocus);
  pendingFocus = null;

  app.innerHTML = hasCharacter && !startPrompt ? view() : startView();

  if (!requested) return;
  const target = Array.from(app.querySelectorAll('[data-focus-key]'))
    .find((element) => element.dataset.focusKey === requested);
  if (!target) return;

  // A freshly added row should scroll into view, unlike a re-render mid-typing.
  target.focus({ preventScroll: !isNewRow });
  if (target.type === 'number') {
    // Number inputs expose no selection API, and a freshly focused one keeps the
    // caret at position 0. Re-assigning the value moves it to the end.
    const value = target.value;
    target.value = '';
    target.value = value;
  }
  if (!isNewRow && selectionStart !== null && typeof target.setSelectionRange === 'function') {
    try {
      target.setSelectionRange(selectionStart, selectionEnd);
    } catch (error) {
      /* Some input types do not support selection ranges. */
    }
  }
}

/* ------------------------------------------------------------------ */
/* Events                                                             */
/* ------------------------------------------------------------------ */

app.addEventListener('input', (event) => {
  const target = event.target;
  if (target.id === 'dice-input') {
    diceExpr = target.value;
    return;
  }
  // The DC is read when the next roll is made, so typing one redraws nothing:
  // the card and log keep the DC their own roll was made against.
  if (target.id === 'dice-dc') {
    rollDC = clamp(Math.round(num(target.value)), 0, 99);
    return;
  }
  // The damage behind a concentration save is a moment, not saved state, so it
  // updates the DC in place instead of re-rendering the card.
  if (target.id === 'concentration-damage') {
    concentrationDamage = target.value;
    const dc = document.getElementById('concentration-dc');
    if (dc) dc.textContent = `CON save DC ${concentrationSaveDC(concentrationDamage)}`;
    return;
  }
  if (target.dataset && target.dataset.spellFilter === 'query') {
    spellFilter.query = target.value;
    render();
    return;
  }
  if (target.dataset && target.dataset.journalFilter === 'query') {
    journalFilter.query = target.value;
    render();
    return;
  }
  if (target.tagName === 'SELECT' || target.type === 'checkbox') return;
  handleField(target);
});

app.addEventListener('change', (event) => {
  const target = event.target;
  if (target.dataset && target.dataset.classPicker !== undefined) {
    pickClass(target.value);
    return;
  }
  if (target.dataset && target.dataset.racePicker !== undefined) {
    pickRace(target.value);
    return;
  }
  if (target.dataset && target.dataset.speciesChoice !== undefined) {
    pickSpeciesChoice(target.value);
    return;
  }
  if (target.dataset && target.dataset.backgroundPicker !== undefined) {
    pickBackground(target.value);
    return;
  }
  if (target.dataset && target.dataset.alignmentPicker !== undefined) {
    pickAlignment(target.value);
    return;
  }
  if (target.dataset && target.dataset.subclassPicker !== undefined) {
    pickSubclass(target.value);
    return;
  }
  if (target.dataset && target.dataset.spellFilter === 'level') {
    spellFilter.level = target.value;
    render();
    return;
  }
  if (target.dataset && target.dataset.journalFilter === 'kind') {
    journalFilter.kind = target.value;
    render();
    return;
  }
  if (target.tagName !== 'SELECT' && target.type !== 'checkbox') return;
  handleField(target);
});

app.addEventListener('click', (event) => {
  const filterChip = event.target.closest('button[data-spell-filter]');
  if (filterChip) {
    const key = filterChip.dataset.spellFilter;
    if (key === 'ritual' || key === 'concentration') {
      spellFilter[key] = !spellFilter[key];
      render();
    }
    return;
  }
  const trigger = event.target.closest('[data-action]');
  // Remember the sheet before the action runs; Ctrl/Cmd+Z walks back one at a
  // time. Undo itself is not an action to undo.
  if (trigger && !UNDO_SKIP.has(trigger.dataset.action)) rememberUndo(trigger.dataset.action);
  if (!trigger) return;
  const { action, list, id, ability, skill, level, index, expr, resource } = trigger.dataset;

  switch (action) {
    case 'toggle-save':
      toggleSave(ability);
      break;
    case 'cycle-skill':
      cycleSkill(skill);
      break;
    case 'roll-skill':
      rollSkill(skill, { advantage: event.shiftKey, disadvantage: event.altKey });
      break;
    case 'roll-save':
      rollSave(ability, { advantage: event.shiftKey, disadvantage: event.altKey });
      break;
    case 'set-roll-mode':
      rollMode = ['advantage', 'disadvantage'].includes(trigger.dataset.mode) ? trigger.dataset.mode : 'normal';
      render();
      break;
    case 'dismiss-roll':
      lastRoll = null;
      render();
      break;
    case 'level-up':
      openLevelUp();
      break;
    case 'audit':
      openAudit();
      break;
    case 'reload-version':
      reloadForUpdate();
      break;
    case 'build-abilities':
      openBuild();
      break;
    case 'new-character':
      openStart();
      break;
    case 'cancel-start':
      leaveStart();
      break;
    case 'start-build':
      openBuilder();
      break;
    case 'start-blank':
      startBlank();
      break;
    case 'start-import':
      startImport();
      break;
    case 'add-row':
      addRow(list);
      break;
    case 'remove-row':
      removeRow(list, id);
      break;
    case 'roll-initiative':
      rollInitiative();
      break;
    case 'roll-attack':
      rollAttack(id);
      break;
    case 'roll-damage':
      rollDamage(id);
      break;
    case 'roll-crit':
      rollDamage(id, { critical: true });
      break;
    case 'sync-attack': {
      const attack = state.attacks.find((item) => item.id === id);
      const derived = attack && attackDerivation(attack, state.abilities, state.meta.level, sheetWeapons());
      if (derived) {
        attack.bonus = derived.bonus;
        attack.damage = derived.damage;
        commit();
        toast('Attack synced', `${attack.name || 'Attack'}: d20 ${fmt(attackTotal(attack))} · ${derived.damage}`);
      }
      break;
    }
    case 'slot-pip':
      clickSlotPip(num(level), num(index));
      break;
    case 'cast-spell':
      castSpell(id);
      break;
    case 'spell-attack':
      rollSpellAttack(id);
      break;
    case 'spell-damage':
      rollSpellDamage(id);
      break;
    case 'roll-death-save':
      rollDeathSave();
      break;
    case 'stabilize':
      if (stabilizeCharacter(state)) {
        journalAdd(state, 'save', 'Stabilized at 0 HP');
        commit();
        toast('Stable', '0 HP, but no longer dying. Any healing brings the character back.');
      }
      break;
    case 'death-pip':
      toggleDeathPip(String(trigger.dataset.kind || ''), num(trigger.dataset.index));
      break;
    case 'long-rest':
      longRest();
      break;
    case 'spend-round':
      spendRound();
      break;
    case 'spend-effect-round':
      stepEffectRound(id);
      break;
    case 'companion-damage':
    case 'companion-heal': {
      const companion = (state.companions || []).find((entry) => entry.id === id);
      if (!companion) break;
      const heal = action === 'companion-heal';
      const result = heal ? companionHeal(companion, 1) : companionDamage(companion, 1);
      if (heal && !result.healed) break;
      if (!heal && !result.taken) break;
      companion.hpCur = result.hpCur;
      commit();
      if (!heal && result.down) toast(`${companion.name || 'Companion'} is down`, '0 HP.');
      break;
    }
    case 'item-qty':
      stepItemQty(id, num(trigger.dataset.delta));
      break;
    case 'clear-expired':
      clearExpiredEffects();
      break;
    case 'short-rest':
      shortRestOpen = !shortRestOpen;
      shortRestDice = 0;
      render();
      break;
    case 'short-rest-dice':
      shortRestDice = Math.max(0, shortRestDice + num(trigger.dataset.delta));
      render();
      break;
    case 'short-rest-apply':
      takeShortRest();
      break;
    case 'short-rest-cancel':
      shortRestOpen = false;
      shortRestDice = 0;
      render();
      break;
    case 'pact-pip':
      clickPactPip(num(index));
      break;
    case 'pact-add':
      state.spellcasting.pact.total = Math.max(1, num(state.spellcasting.pact.total));
      state.spellcasting.pact.used = 0;
      commit();
      break;
    case 'toggle-mastery': {
      const attack = state.attacks.find((item) => item.id === id);
      if (attack) {
        attack.mastered = attack.mastered !== true;
        commit();
      }
      break;
    }
    case 'apply-asi':
      openAsiDialog('Ability Score Improvement');
      break;
    case 'feature-uses-add':
      addFeatureUses(id);
      break;
    case 'feature-uses-remove':
      removeFeatureUses(id);
      break;
    case 'feature-use':
      stepFeatureUse(id, num(trigger.dataset.delta));
      break;
    case 'resource-pip':
      clickResourcePip(String(resource || ''), num(index));
      break;
    case 'apply-hp': {
      const roll = rolls.find((entry) => entry.id === id);
      if (!roll || !roll.apply || roll.applied) break;
      const heal = trigger.dataset.kind === 'heal';
      if (heal) {
        const mend = healHp(state.combat, roll.total);
        if (!mend.healed) {
          toast('No healing applied', 'Hit points are already at their maximum.');
          break;
        }
        state.combat.curHp = mend.curHp;
        // Coming back up clears the pips that only mean anything at 0 HP.
        clearDeathSaves(state);
        roll.applied = 'healing';
        journalAdd(state, 'hp', `Healed ${mend.healed} HP (${mend.curHp} / ${num(state.combat.maxHp)})`);
        commit();
        toast(`+${mend.healed} HP`, `${mend.curHp} / ${num(state.combat.maxHp)} HP`);
        break;
      }
      const hit = damageHp(state.combat, roll.total);
      if (!hit.absorbed && !hit.taken) break;
      state.combat.tempHp = hit.tempHp;
      state.combat.curHp = hit.curHp;
      roll.applied = 'damage';
      journalAdd(state, 'hp', `Took ${hit.taken} damage${hit.absorbed ? `, ${hit.absorbed} absorbed by temporary HP` : ''} (${hit.curHp} / ${num(state.combat.maxHp)} HP)`);
      commit();
      toast(`−${roll.total} HP`, [
        hit.absorbed ? `${hit.absorbed} absorbed by temporary HP` : '',
        `${hit.curHp} / ${num(state.combat.maxHp)} HP`,
      ].filter(Boolean).join(' · '));
      break;
    }
    case 'clear-rolls':
      rolls = [];
      render();
      break;
    case 'clear-journal':
      if (!Array.isArray(state.journal) || !state.journal.length) break;
      if (!window.confirm('Clear the journal? The roll log is not affected.')) break;
      state.journal = [];
      commit();
      toast('Journal cleared', 'The roll log is still there until you clear it.');
      break;
    case 'journal-session':
      journalAdd(state, 'session', 'New session');
      commit();
      toast('New session', 'The recap now starts here; earlier entries stay in the journal.');
      break;
    case 'export-journal': {
      const text = journalMarkdown(state.journal, state.meta.name);
      downloadBlob(`${fileSlug()}-journal-${dateStamp()}.md`, new Blob([text], { type: 'text/markdown;charset=utf-8' }));
      toast('Journal exported', `${(Array.isArray(state.journal) ? state.journal : []).length} entries as Markdown.`);
      break;
    }
    case 'share-link':
      shareSheetLink();
      break;
    case 'roll-dice': {
      const input = document.getElementById('dice-input');
      const formula = (input ? input.value : diceExpr).trim();
      if (!formula) {
        toast('Enter a dice formula', 'For example: 1d20+3');
        break;
      }
      diceExpr = formula;
      addRoll('Roll', formula);
      break;
    }
    case 'quick-roll':
      addRoll(expr.toUpperCase(), expr);
      break;
    case 'open-srd':
      openSrd(trigger.dataset.tab);
      break;
    case 'exhaustion-step': {
      const before = num(state.combat.exhaustion);
      state.combat.exhaustion = clamp(before + num(trigger.dataset.delta), 0, 6);
      const next = state.combat.exhaustion;
      if (next !== before) {
        journalAdd(state, 'condition', next === 0 ? 'Exhaustion cleared' : `Exhaustion ${next}`);
        commit();
      }
      break;
    }
    case 'toggle-condition':
      toggleCondition(String(trigger.dataset.key || ''));
      break;
    case 'toggle-inspiration':
      state.meta.inspiration = state.meta.inspiration !== true;
      journalAdd(state, 'condition', `${inspirationLabel()} ${state.meta.inspiration ? 'gained' : 'spent'}`);
      commit();
      toast(state.meta.inspiration ? `${inspirationLabel()} gained` : `${inspirationLabel()} spent`,
        state.meta.inspiration
          ? (rulesetKey() === '2024' ? 'Reroll one d20 when you need it.' : 'Use it on one attack roll, ability check or saving throw.')
          : 'Mark it again when the table grants another.');
      break;
    case 'clear-spell-filter':
      spellFilter.query = '';
      spellFilter.level = 'all';
      spellFilter.ritual = false;
      spellFilter.concentration = false;
      render();
      break;
    case 'clear-journal-filter':
      journalFilter.query = '';
      journalFilter.kind = 'all';
      render();
      break;
    case 'concentration-end': {
      const held = concentrationSpell(state.combat);
      if (clearConcentration(state)) {
        concentrationDamage = '';
        journalAdd(state, 'cast', `Concentration ended: ${held || 'the spell'}`);
        commit();
        toast('Concentration ended', 'The spell is no longer held.');
      }
      break;
    }
    case 'concentration-save':
      rollConcentrationSave();
      break;
    case 'undo':
      undoLast();
      break;
    case 'history':
      openHistory();
      break;
    case 'print':
      window.print();
      break;
    case 'export':
      exportSheet();
      break;
    case 'safety-dismiss':
      if (externalChange) {
        // This tab wins. Keep the version it is about to overwrite under
        // History, then let its pending save go through.
        externalChange = false;
        snapshotSheetRaw('Before keeping this tab');
        claimSheet();
        if (saveBlocked) saveNow();
      } else {
        backupDismissed = true;
      }
      render();
      break;
    case 'safety-load': {
      const next = loadState();
      pushRestorePoint('Before loading the other tab', state);
      lastEditAt = Date.now();
      state = next;
      externalChange = false;
      claimSheet();
      commit();
      toast('Other version loaded', 'This tab now matches the other tab. The old version is under History.');
      break;
    }
    case 'export-csv':
      exportCsv();
      break;
    case 'import': {
      const fileInput = document.getElementById('import-file');
      if (fileInput) fileInput.click();
      break;
    }
    case 'homebrew':
      openHomebrew();
      break;
    default:
      break;
  }
});

window.addEventListener('pagehide', () => {
  if (!saveTimer) return;
  clearTimeout(saveTimer);
  saveTimer = null;
  saveNow();
});

/* Another tab is the one writer this page cannot see, so it is warned about. */
window.addEventListener('storage', (event) => {
  if (event.key !== STORAGE_KEY || !event.newValue) return;
  // A character created in another tab while this one sat on the start screen
  // is adopted before anything can replace it, and the start screen says so.
  if (adoptSavedCharacter()) {
    startPrompt = true;
    otherTabSheet = true;
    render();
    return;
  }
  // The adopted copy is on the start screen, so it follows the tab that is
  // still editing it: a name typed after the first save shows up here too.
  if (startPrompt && otherTabSheet) {
    state = loadState();
    clearUndo();
    restorePoints = readRestorePoints();
    claimSheet();
    render();
    return;
  }
  externalChange = true;
  render();
});

window.addEventListener('beforeunload', (event) => {
  if (!saveTimer && !saveFailed && !saveBlocked) return;
  event.preventDefault();
  event.returnValue = '';
});

document.addEventListener('change', (event) => {
  const target = event.target;
  if (!target || target.id !== 'import-file') return;
  const file = target.files && target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = () => {
    const text = String(reader.result || '');
    const isCsv = /\.csv$/i.test(file.name) || !/^\s*\{/.test(text.replace(/^\uFEFF/, ''));
    if (isCsv) {
      importCsv(text, file.name);
      target.value = '';
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (error) {
      toast('Import failed', 'That file is not valid JSON.');
      return;
    }
    if (ddbCharacterData(parsed)) {
      importDdbFile(parsed, file.name).catch(() => toast('Import failed', 'The D&D Beyond file could not be read.'));
      return;
    }
    if (!looksLikeSheet(parsed)) {
      toast('Import failed', 'That file is not a character sheet.');
      return;
    }
    const { sheet: imported, carried: carriedHomebrew } = splitSheetPayload(parsed);
    const who = String((imported.meta && imported.meta.name) || file.name);
    const carriedNote = carriedHomebrew.entries.length
      ? `\n\n${carriedHomebrew.entries.length} homebrew ${carriedHomebrew.entries.length === 1 ? 'entry' : 'entries'} will join your library.`
      : '';
    adoptSavedCharacter();
    const confirmed = hasCharacter
      ? window.confirm(`Import ${who}? Your current sheet is kept under History.${carriedNote}`)
      : window.confirm(`Import ${who}?${carriedNote}`);
    if (!confirmed) return;
    if (hasCharacter) pushRestorePoint('Before import', state);
    lastEditAt = Date.now();
    state = normalize(mergeDefaults(defaultState(), imported));
    clearUndo();
    hasCharacter = true;
    startPrompt = false;
    let mergedHomebrew = null;
    if (carriedHomebrew.entries.length) {
      mergedHomebrew = mergeHomebrewEntries(homebrew.entries, carriedHomebrew.entries);
      setHomebrewPack({ ...homebrew, entries: mergedHomebrew.entries });
    }
    commit();
    toast('Sheet imported', [
      file.name,
      mergedHomebrew ? `${mergedHomebrew.added} homebrew added · ${mergedHomebrew.updated} updated` : '',
      carriedHomebrew.problems.length ? `${carriedHomebrew.problems.length} homebrew entries skipped` : '',
    ].filter(Boolean).join(' · '));
  };
  reader.onerror = () => toast('Import failed', 'The file could not be read.');
  reader.readAsText(file);
  target.value = '';
});

/* ------------------------------------------------------------------ */
/* Start                                                              */
/* ------------------------------------------------------------------ */

render();
setSaveBadge('Ready', false);
watchForUpdates();
adoptSheetLink();
