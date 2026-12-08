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
const FEAT_CATEGORIES = ['Origin', 'General', 'Fighting Style', 'Epic Boon'];

// Every feat each printing carries, by name, with the category and
// prerequisite its stat block prints. SRD 5.1 carries only Grappler and gives
// feats no category; SRD 5.2.1 splits them into the four categories below.
const FEATS = {
  2014: {
    Grappler: { category: '', prerequisite: 'Strength 13 or higher' },
  },
  2024: {
    Alert: { category: 'Origin', prerequisite: '' },
    'Magic Initiate': { category: 'Origin', prerequisite: '' },
    'Savage Attacker': { category: 'Origin', prerequisite: '' },
    Skilled: { category: 'Origin', prerequisite: '' },
    'Ability Score Improvement': { category: 'General', prerequisite: 'Level 4+' },
    Grappler: { category: 'General', prerequisite: 'Level 4+, Strength or Dexterity 13+' },
    Archery: { category: 'Fighting Style', prerequisite: 'Fighting Style Feature' },
    Defense: { category: 'Fighting Style', prerequisite: 'Fighting Style Feature' },
    'Great Weapon Fighting': { category: 'Fighting Style', prerequisite: 'Fighting Style Feature' },
    'Two-Weapon Fighting': { category: 'Fighting Style', prerequisite: 'Fighting Style Feature' },
    'Boon of Combat Prowess': { category: 'Epic Boon', prerequisite: 'Level 19+' },
    'Boon of Dimensional Travel': { category: 'Epic Boon', prerequisite: 'Level 19+' },
    'Boon of Fate': { category: 'Epic Boon', prerequisite: 'Level 19+' },
    'Boon of Irresistible Offense': { category: 'Epic Boon', prerequisite: 'Level 19+' },
    'Boon of Spell Recall': { category: 'Epic Boon', prerequisite: 'Level 19+, Spellcasting Feature' },
    'Boon of the Night Spirit': { category: 'Epic Boon', prerequisite: 'Level 19+' },
    'Boon of Truesight': { category: 'Epic Boon', prerequisite: 'Level 19+' },
  },
};

/** Names compared without case, padding or the curly apostrophes in the PDFs. */
const nameKey = (value) => String(value || '').toLowerCase()
  .replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').trim();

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

// Signature class features, with the levels the SRD prints them at. Option
// groups (fighting styles, invocations, subclass picks, Wild Shape tiers) are
// left out on purpose: the point is to catch a whole row going missing, which
// the app only shows as a gap in the level-up list. Rogue Expertise at level 6
// disappeared from the 2024 data exactly that way, so both editions assert it.
// Both editions were audited row by row against their printed class tables
// (SRD 5.1 and 5.2.1); the scaling rows — Brutal Critical, Destroy Undead,
// Indomitable, Mystic Arcanum — are listed at every level the table prints them.
const CLASS_FEATURES = {
  2014: {
    Barbarian: {
      Rage: [1], 'Unarmored Defense': [1], 'Danger Sense': [2], 'Reckless Attack': [2], 'Primal Path': [3],
      'Extra Attack': [5], 'Fast Movement': [5], 'Feral Instinct': [7], 'Brutal Critical (1 die)': [9],
      'Relentless Rage': [11], 'Brutal Critical (2 dice)': [13], 'Persistent Rage': [15],
      'Brutal Critical (3 dice)': [17], 'Indomitable Might': [18], 'Primal Champion': [20],
    },
    Bard: {
      'Bardic Inspiration (d6)': [1], 'Spellcasting: Bard': [1], 'Jack of All Trades': [2], 'Song of Rest (d6)': [2],
      'Bard College': [3], Expertise: [3, 10], 'Font of Inspiration': [5], 'Bardic Inspiration (d8)': [5],
      'Countercharm': [6], 'Song of Rest (d8)': [9], 'Bardic Inspiration (d10)': [10],
      'Song of Rest (d10)': [13], 'Bardic Inspiration (d12)': [15], 'Song of Rest (d12)': [17],
      'Magical Secrets': [10, 14, 18], 'Superior Inspiration': [20],
    },
    Cleric: {
      'Divine Domain': [1], 'Spellcasting: Cleric': [1], 'Channel Divinity (1/rest)': [2],
      'Destroy Undead (CR 1/2 or below)': [5], 'Channel Divinity (2/rest)': [6],
      'Destroy Undead (CR 1 or below)': [8], 'Divine Intervention': [10],
      'Destroy Undead (CR 2 or below)': [11], 'Destroy Undead (CR 3 or below)': [14],
      'Destroy Undead (CR 4 or below)': [17], 'Supreme Healing': [17],
      'Channel Divinity (3/rest)': [18], 'Divine Intervention Improvement': [20],
    },
    Druid: {
      Druidic: [1], 'Spellcasting: Druid': [1], 'Druid Circle': [2],
      'Wild Shape (CR 1/4 or below, no flying or swim speed)': [2],
      'Wild Shape (CR 1/2 or below, no flying speed)': [4], 'Wild Shape (CR 1 or below)': [8],
      "Land's Stride": [6], "Nature's Ward": [10],
      'Beast Spells': [18], 'Timeless Body': [18], Archdruid: [20],
    },
    Fighter: {
      'Fighting Style': [1], 'Second Wind': [1], 'Action Surge (1 use)': [2], 'Martial Archetype': [3],
      'Extra Attack': [5], 'Indomitable (1 use)': [9], 'Extra Attack (2)': [11],
      'Indomitable (2 uses)': [13], 'Action Surge (2 uses)': [17], 'Indomitable (3 uses)': [17],
      Survivor: [18], 'Extra Attack (3)': [20],
    },
    Monk: {
      'Martial Arts': [1], 'Unarmored Defense': [1], Ki: [2], 'Unarmored Movement': [2, 9],
      'Deflect Missiles': [3], 'Slow Fall': [4], 'Extra Attack': [5], 'Stunning Strike': [5],
      'Ki Empowered Strikes': [6], Evasion: [7], 'Stillness of Mind': [7], 'Purity of Body': [10],
      'Tongue of the Sun and Moon': [13], 'Diamond Soul': [14], 'Timeless Body': [15],
      'Empty Body': [18], 'Perfect Self': [20],
    },
    Paladin: {
      'Divine Sense': [1], 'Lay on Hands': [1], 'Divine Smite': [2], 'Spellcasting: Paladin': [2],
      'Channel Divinity': [3], 'Divine Health': [3], 'Sacred Oath': [3], 'Extra Attack': [5],
      'Aura of Protection': [6], 'Aura of Courage': [10], 'Improved Divine Smite': [11],
      'Cleansing Touch': [14], 'Aura improvements': [18], 'Holy Nimbus': [20],
    },
    Ranger: {
      'Favored Enemy (1 type)': [1], 'Natural Explorer (1 terrain type)': [1], 'Spellcasting: Ranger': [2],
      'Ranger Archetype': [3], 'Primeval Awareness': [3], 'Extra Attack': [5],
      'Favored Enemy (2 types)': [6], 'Natural Explorer (2 terrain types)': [6],
      "Land's Stride": [8], 'Natural Explorer (3 terrain types)': [10], 'Hide in Plain Sight': [10],
      'Favored Enemy (3 enemies)': [14], Vanish: [14], 'Feral Senses': [18], 'Foe Slayer': [20],
    },
    Rogue: {
      Expertise: [1, 6], 'Sneak Attack': [1], "Thieves' Cant": [1], 'Cunning Action': [2],
      'Roguish Archetype': [3], 'Uncanny Dodge': [5], Evasion: [7], 'Reliable Talent': [11],
      Blindsense: [14], 'Slippery Mind': [15], Elusive: [18], 'Stroke of Luck': [20],
    },
    Sorcerer: {
      'Draconic Resilience': [1], 'Sorcerous Origin': [1], 'Spellcasting: Sorcerer': [1], 'Font of Magic': [2],
      Metamagic: [3, 10, 17], 'Elemental Affinity': [6], 'Dragon Wings': [14], 'Draconic Presence': [18],
      'Sorcerous Restoration': [20],
    },
    Warlock: {
      'Otherworldly Patron': [1], 'Pact Magic': [1], 'Eldritch Invocations': [2], 'Pact Boon': [3],
      "Dark One's Own Luck": [6], 'Mystic Arcanum (6th level)': [11], 'Mystic Arcanum (7th level)': [13],
      'Mystic Arcanum (8th level)': [15], 'Mystic Arcanum (9th level)': [17],
      'Eldritch Master': [20],
    },
    Wizard: {
      'Arcane Recovery': [1], 'Spellcasting: Wizard': [1], 'Arcane Tradition': [2], 'Potent Cantrip': [6],
      'Empowered Evocation': [10], Overchannel: [14], 'Spell Mastery': [18], 'Signature Spell': [20],
    },
  },
  2024: {
    Barbarian: {
      Rage: [1], 'Unarmored Defense': [1], 'Weapon Mastery': [1], 'Danger Sense': [2], 'Reckless Attack': [2],
      'Primal Knowledge': [3], 'Extra Attack': [5], 'Fast Movement': [5], 'Brutal Strike': [9],
      'Relentless Rage': [11], 'Persistent Rage': [15], 'Primal Champion': [20],
    },
    Bard: {
      'Bardic Inspiration': [1], Spellcasting: [1], Expertise: [2, 9], 'Jack of All Trades': [2],
      'Bard Subclass': [3], 'Font of Inspiration': [5], 'Magical Discoveries': [6], Countercharm: [7],
      'Magical Secrets': [10], 'Peerless Skill': [14], 'Superior Inspiration': [18], 'Words of Creation': [20],
    },
    Cleric: {
      'Divine Order': [1], Spellcasting: [1], 'Channel Divinity': [2], 'Cleric Subclass': [3],
      'Sear Undead': [5], 'Blessed Healer': [6], 'Blessed Strikes': [7], 'Improved Blessed Strikes': [14],
      'Supreme Healing': [17], 'Greater Divine Intervention': [20],
    },
    Druid: {
      Druidic: [1], 'Primal Order': [1], Spellcasting: [1], 'Wild Shape': [2], 'Wild Companion': [2],
      'Druid Subclass': [3], 'Wild Resurgence': [5], 'Elemental Fury': [7], "Nature's Ward": [10],
      "Nature's Sanctuary": [14], 'Improved Elemental Fury': [15], 'Beast Spells': [18], Archdruid: [20],
    },
    Fighter: {
      'Fighting Style': [1], 'Second Wind': [1], 'Weapon Mastery': [1], 'Action Surge (one use)': [2],
      'Tactical Mind': [2], 'Fighter Subclass': [3], 'Extra Attack': [5], 'Tactical Shift': [5],
      'Additional Fighting Style': [7], 'Indomitable (one use)': [9], 'Tactical Master': [9], 'Two Extra Attacks': [11],
      'Indomitable (two uses)': [13], 'Studied Attacks': [13], 'Superior Critical': [15], Survivor: [18],
      'Action Surge (two uses)': [17], 'Indomitable (three uses)': [17], 'Three Extra Attacks': [20],
    },
    Monk: {
      'Martial Arts': [1], 'Unarmored Defense': [1], "Monk's Focus": [2], 'Unarmored Movement': [2],
      'Uncanny Metabolism': [2], 'Deflect Attacks': [3], 'Extra Attack': [5], 'Stunning Strike': [5],
      'Empowered Strikes': [6], Evasion: [7], 'Acrobatic Movement': [9], 'Fleet Step': [11],
      'Deflect Energy': [13], 'Perfect Focus': [15], 'Superior Defense': [18], 'Body and Mind': [20],
    },
    Paladin: {
      'Lay On Hands': [1], Spellcasting: [1], 'Weapon Mastery': [1], 'Fighting Style': [2],
      "Paladin's Smite": [2], 'Channel Divinity': [3], 'Paladin Subclass': [3], 'Extra Attack': [5],
      'Faithful Steed': [5], 'Aura of Protection': [6], 'Abjure Foes': [9], 'Aura of Courage': [10],
      'Radiant Strikes': [11], 'Restoring Touch': [14], 'Aura Expansion': [18], 'Holy Nimbus': [20],
    },
    Ranger: {
      'Favored Enemy': [1], Spellcasting: [1], 'Weapon Mastery': [1], 'Deft Explorer': [2],
      'Fighting Style': [2], "Hunter's Lore": [3], 'Extra Attack': [5], Roving: [6], 'Defensive Tactics': [7],
      Expertise: [9], Tireless: [10], "Superior Hunter's Prey": [11], "Nature's Veil": [14],
      "Superior Hunter's Defense": [15], 'Foe Slayer': [20],
    },
    Rogue: {
      Expertise: [1, 6], 'Sneak Attack': [1], "Thieves' Cant": [1], 'Weapon Mastery': [1],
      'Cunning Action': [2], 'Rogue Subclass': [3], 'Steady Aim': [3], 'Cunning Strike': [5],
      'Uncanny Dodge': [5], Evasion: [7], 'Reliable Talent': [7], 'Improved Cunning Strike': [11],
      'Devious Strikes': [14], 'Slippery Mind': [15], Elusive: [18], 'Stroke of Luck': [20],
    },
    Sorcerer: {
      'Innate Sorcery': [1], Spellcasting: [1], 'Font of Magic': [2], Metamagic: [2, 10, 17],
      'Draconic Resilience': [3], 'Sorcerer Subclass': [3], 'Sorcerous Restoration': [5],
      'Elemental Affinity': [6], 'Sorcery Incarnate': [7], 'Dragon Wings': [14],
      'Dragon Companion': [18], 'Arcane Apotheosis': [20],
    },
    Warlock: {
      'Eldritch Invocations': [1], 'Pact Magic': [1], 'Magical Cunning': [2], "Dark One's Blessing": [3],
      'Warlock Subclass': [3], "Dark One's Own Luck": [6], 'Contact Patron': [9], 'Fiendish Resilience': [10],
      'Mystic Arcanum (level 6 spell)': [11], 'Mystic Arcanum (level 7 spell)': [13],
      'Mystic Arcanum (level 8 spell)': [15], 'Mystic Arcanum (level 9 spell)': [17],
      'Hurl Through Hell': [14], 'Eldritch Master': [20],
    },
    Wizard: {
      'Arcane Recovery': [1], 'Ritual Adept': [1], Spellcasting: [1], Scholar: [2],
      'Evocation Savant': [3], 'Wizard Subclass': [3], 'Memorize Spell': [5], 'Sculpt Spells': [6],
      'Empowered Evocation': [10], Overchannel: [14], 'Spell Mastery': [18], 'Signature Spells': [20],
    },
  },
};

// Every spell whose SRD text prints a damage or healing step for a higher
// slot: the printed dice, and how many slot levels one step covers (two for
// 5.1's flame blade and spiritual weapon). The sheet rolls a levelled spell's
// damage at the slot it was cast from, read from that sentence, so a
// regenerated data file that loses one would quietly roll the base formula
// from every slot. Kept by name because names survive a reprint; the wording
// changes between 5.1 and 5.2.1, so the count and steps are what is checked.
const UPCAST_STEPS = {
  2014: {
    'Acid Arrow': ['1d4'], 'Arcane Hand': ['2d8'], 'Blight': ['1d8'], 'Branding Smite': ['1d6'],
    'Burning Hands': ['1d6'], 'Call Lightning': ['1d10'], 'Circle of Death': ['2d6'],
    'Cloudkill': ['1d8'], 'Cone of Cold': ['1d8'], 'Cure Wounds': ['1d8'],
    'Delayed Blast Fireball': ['1d6'], 'Disintegrate': ['3d6'], 'Fireball': ['1d6'],
    'Flame Blade': ['1d6', 2], 'Flame Strike': ['1d6'], 'Flaming Sphere': ['1d6'],
    'Freezing Sphere': ['1d6'], 'Glyph of Warding': ['1d8'], 'Guiding Bolt': ['1d6'],
    'Healing Word': ['1d4'], 'Heat Metal': ['1d8'], 'Hellish Rebuke': ['1d10'],
    'Ice Storm': ['1d8'], 'Inflict Wounds': ['1d10'], 'Insect Plague': ['1d10'],
    'Lightning Bolt': ['1d6'], 'Mass Cure Wounds': ['1d8'], 'Mass Healing Word': ['1d4'],
    'Moonbeam': ['1d10'], 'Phantasmal Killer': ['1d10'], 'Prayer of Healing': ['1d8'],
    'Shatter': ['1d8'], 'Spirit Guardians': ['1d8'], 'Spiritual Weapon': ['1d8', 2],
    'Thunderwave': ['1d8'], 'Vampiric Touch': ['1d6'], 'Wall of Fire': ['1d8'],
    'Wall of Ice': ['2d6'], 'Wall of Thorns': ['1d8'],
  },
  2024: {
    'Acid Arrow': ['1d4'], 'Blight': ['1d8'], 'Burning Hands': ['1d6'], 'Circle of Death': ['2d8'],
    'Cone of Cold': ['1d8'], 'Conjure Minor Elementals': ['1d8'], 'Cure Wounds': ['2d8'],
    "Dragon's Breath": ['1d6'], 'Dissonant Whispers': ['1d6'], 'Divine Smite': ['1d8'],
    'Fireball': ['1d6'], 'Flame Blade': ['1d6'], 'Flame Strike': ['1d6'], 'Guiding Bolt': ['1d6'],
    'Healing Word': ['2d4'], 'Hellish Rebuke': ['1d10'], 'Ice Knife': ['1d6'],
    'Ice Storm': ['1d10'], 'Inflict Wounds': ['1d10'], 'Lightning Bolt': ['1d6'],
    'Mass Cure Wounds': ['1d8'], 'Mass Healing Word': ['1d4'], 'Prayer of Healing': ['1d8'],
    'Ray of Sickness': ['1d8'], 'Searing Smite': ['1d6'], 'Shatter': ['1d8'],
    'Shining Smite': ['1d6'], 'Thunderwave': ['1d8'], 'Vampiric Touch': ['1d6'],
    'Vitriolic Sphere': ['2d4'],
  },
};

// Every 5.1 spell whose stat block prints an "At Higher Levels" paragraph.
// 1.60.0 carried the damage and healing steps; this list is the whole set, so a
// regenerated data file that drops a paragraph that raises targets, durations,
// summons or a flat value is caught instead of quietly reading short. 5.2.1
// words the same rule differently and is not checked here.
const HIGHER_LEVELS = {
  2014: [
    "Acid Arrow", "Aid", "Animal Friendship", "Animal Messenger", "Animate Dead",
    "Animate Objects", "Arcane Hand", "Bane", "Banishment", "Bestow Curse", "Bless",
    "Blight", "Blindness/Deafness", "Branding Smite", "Burning Hands",
    "Call Lightning", "Chain Lightning", "Charm Person", "Circle of Death",
    "Cloudkill", "Color Spray", "Command", "Cone of Cold", "Confusion",
    "Conjure Animals", "Conjure Celestial", "Conjure Elemental", "Conjure Fey",
    "Conjure Minor Elementals", "Conjure Woodland Beings", "Counterspell",
    "Create or Destroy Water", "Create Undead", "Creation", "Cure Wounds",
    "Delayed Blast Fireball", "Disintegrate", "Dispel Magic", "Dominate Beast",
    "Dominate Monster", "Dominate Person", "Enhance Ability", "Etherealness",
    "False Life", "Fireball", "Flame Blade", "Flame Strike", "Flaming Sphere", "Fly",
    "Fog Cloud", "Freezing Sphere", "Geas", "Globe of Invulnerability",
    "Glyph of Warding", "Guiding Bolt", "Heal", "Healing Word", "Heat Metal",
    "Hellish Rebuke", "Heroism", "Hold Monster", "Hold Person", "Hunter's Mark",
    "Ice Storm", "Inflict Wounds", "Insect Plague", "Invisibility", "Lightning Bolt",
    "Longstrider", "Magic Circle", "Magic Missile", "Magic Weapon", "Major Image",
    "Mass Cure Wounds", "Mass Healing Word", "Mass Suggestion", "Modify Memory",
    "Moonbeam", "Phantasmal Killer", "Planar Binding", "Prayer of Healing",
    "Private Sanctum", "Scorching Ray", "Shatter", "Sleep", "Spirit Guardians",
    "Spiritual Weapon", "Thunderwave", "Vampiric Touch", "Wall of Fire",
    "Wall of Ice", "Wall of Thorns",
  ],
};

// Two of those paragraphs are broken in the printed document itself: SRD 5.1
// drops “for each slo” from *animal friendship*, and prints “3nd” in *animal
// messenger*. The wording stays exactly as printed and each carries a bracketed
// editorial note with the intended reading, so a reader can tell the source's
// slip from this sheet's. Exactly these two carry a note, checked both ways.
const SIC_NOTES = {
  2014: ["Animal Friendship", "Animal Messenger"],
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
    // The sheet prints components from their initials, so a material component's
    // words must not share this field: a stray "S" in "a small piece" would read
    // as a somatic component the spell does not have.
    if (!/^[VSM](?:[,\s]*[VSM])*$/.test(spell.comp)) {
      fail(where, `component string is not plain V, S, M: ${JSON.stringify(spell.comp)}`);
    }
    // `dice` is usually NdM+mod, but a few spells (Guardian of Faith) deal flat damage.
    if (spell.dice !== undefined && !/^(\d+d\d+|\d+)/.test(String(spell.dice))) fail(where, `unreadable dice ${JSON.stringify(spell.dice)}`);
  });

  // The upcast steps, checked both ways: every sentence in the data is one this
  // file knows, and every step on the list is still printed in the data.
  const upcast = /(?:damage|healing)[^.]{0,90}?\b(?:increases?|increase)\s+by\s+(\d+d\d+)[^.]*?for (each|every)\s+(?:(\w+)\s+)?(?:spell\s+)?slot levels?\s+above\s+(\d+)/i;
  let upcasts = 0;
  for (const spell of spells) {
    const match = spell.desc.match(upcast);
    if (!match) continue;
    upcasts += 1;
    const where = `${edition} spells ${spell.name}`;
    const expected = UPCAST_STEPS[edition][spell.name];
    if (!expected) {
      fail(where, `carries an upcast step (${match[1]}) that is not on the checked list`);
      continue;
    }
    const interval = match[2].toLowerCase() === 'each' ? 1 : ({ one: 1, two: 2, three: 3 }[String(match[3] || '').toLowerCase()] || 1);
    if (match[1] !== expected[0]) fail(where, `upcast step ${match[1]}, expected ${expected[0]}`);
    if (interval !== (expected[1] || 1)) fail(where, `upcast step covers ${interval} slot levels, expected ${expected[1] || 1}`);
    if (Number(match[4]) !== spell.level) fail(where, `upcast step starts above level ${match[4]}, but the spell is level ${spell.level}`);
  }
  for (const name of Object.keys(UPCAST_STEPS[edition])) {
    const spell = spells.find((entry) => entry.name === name);
    if (!spell) fail(`${edition} spells`, `upcast list names ${name}, which is not in the data`);
    else if (!upcast.test(spell.desc)) fail(`${edition} spells ${name}`, 'is missing its printed upcast step');
  }

  // The higher-level paragraphs, checked both ways as well: every spell on the
  // list carries one, and no other spell of that edition does.
  let paragraphs = 0;
  if (HIGHER_LEVELS[edition]) {
    const listed = new Set(HIGHER_LEVELS[edition]);
    for (const spell of spells) {
      const carried = /Higher levels:/.test(spell.desc);
      if (carried && !listed.has(spell.name)) {
        fail(`${edition} spells ${spell.name}`, 'carries a higher-level paragraph that is not on the checked list');
      }
      if (!carried && listed.has(spell.name)) {
        fail(`${edition} spells ${spell.name}`, 'is missing its printed higher-level paragraph');
      }
      if (carried) paragraphs += 1;
    }
    if (paragraphs !== listed.size) {
      fail(`${edition} spells`, `${paragraphs} higher-level paragraphs, expected ${listed.size}`);
    }
  }

  // The [sic] notes that mark the source's own garbled lines, checked both ways
  // like the lists above: every one on the list carries a note that says what
  // the line reads, and no other spell carries one.
  if (SIC_NOTES[edition]) {
    const noted = new Set(SIC_NOTES[edition]);
    for (const spell of spells) {
      const where = `${edition} spells ${spell.name}`;
      const note = /\[sic [^\]]*\]/.exec(spell.desc);
      const marked = Boolean(note) && /\bread\b/.test(note[0]);
      if (marked && !noted.has(spell.name)) {
        fail(where, 'carries a [sic] note that is not on the checked list');
      }
      if (!marked && noted.has(spell.name)) {
        fail(where, "is missing the [sic] note that marks the SRD's own garbled line");
      }
    }
    for (const name of noted) {
      if (!spells.some((spell) => spell.name === name)) fail(`${edition} spells`, `[sic] list names ${name}, which is not in the data`);
    }
  }
  return { upcasts, paragraphs };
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

// Every subclass feature in both printings, as name@level under the subclass
// that owns it, read from the subclass sections of SRD 5.1 and 5.2.1. Option
// rows — a dragon ancestor, the Hunter's picks — are listed because the data
// carries them as rows of their own. The app hides a tagged row unless the
// sheet chose that subclass, so a wrong or missing tag changes what level-up
// and the builder offer. Rows not named here must carry no tag at all.
const SUBCLASS_FEATURES = {
  2014: {
    Barbarian: { 'Path of the Berserker': ['Frenzy@3', 'Mindless Rage@6', 'Intimidating Presence@10', 'Retaliation@14'] },
    Bard: { 'College of Lore': ['Bonus Proficiencies@3', 'Cutting Words@3', 'Additional Magical Secrets@6', 'Peerless Skill@14'] },
    Cleric: {
      'Life Domain': [
        'Bonus Proficiency@1', 'Disciple of Life@1', 'Domain Spells@1', 'Domain Spells@3', 'Domain Spells@5',
        'Domain Spells@7', 'Domain Spells@9', 'Channel Divinity: Preserve Life@2', 'Blessed Healer@6',
        'Divine Strike@8', 'Supreme Healing@17',
      ],
    },
    Druid: {
      'Circle of the Land': [
        'Circle of the Land@2', 'Circle of the Land: Arctic@2', 'Circle of the Land: Coast@2',
        'Circle of the Land: Desert@2', 'Circle of the Land: Forest@2', 'Circle of the Land: Grassland@2',
        'Circle of the Land: Mountain@2', 'Circle of the Land: Swamp@2', 'Bonus Cantrip@2', 'Natural Recovery@2',
        'Circle Spells@3', 'Circle Spells@5', 'Circle Spells@7', 'Circle Spells@9',
        "Land's Stride@6", "Nature's Ward@10", "Nature's Sanctuary@14",
      ],
    },
    Fighter: {
      Champion: [
        'Improved Critical@3', 'Remarkable Athlete@7', 'Additional Fighting Style@10',
        'Superior Critical@15', 'Survivor@18',
      ],
    },
    Monk: { 'Way of the Open Hand': ['Open Hand Technique@3', 'Wholeness of Body@6', 'Tranquility@11', 'Quivering Palm@17'] },
    Paladin: {
      'Oath of Devotion': [
        'Channel Divinity: Sacred Weapon@3', 'Channel Divinity: Turn the Unholy@3', 'Oath Spells@3',
        'Aura of Devotion@7', 'Purity of Spirit@15', 'Holy Nimbus@20',
      ],
    },
    Ranger: {
      Hunter: [
        "Hunter's Prey@3", "Hunter's Prey: Colossus Slayer@3", "Hunter's Prey: Giant Killer@3",
        "Hunter's Prey: Horde Breaker@3", 'Defensive Tactics@7', 'Defensive Tactics: Escape the Horde@7',
        'Defensive Tactics: Multiattack Defense@7', 'Defensive Tactics: Steel Will@7', 'Multiattack@11',
        'Multiattack: Volley@11', 'Multiattack: Whirlwind Attack@11', "Superior Hunter's Defense@15",
        "Superior Hunter's Defense: Evasion@15", "Superior Hunter's Defense: Stand Against the Tide@15",
        "Superior Hunter's Defense: Uncanny Dodge@15",
      ],
    },
    Rogue: { Thief: ['Fast Hands@3', 'Second-Story Work@3', 'Supreme Sneak@9', 'Use Magic Device@13', "Thief's Reflexes@17"] },
    Sorcerer: {
      'Draconic Bloodline': [
        'Dragon Ancestor@1', 'Dragon Ancestor: Black - Acid Damage@1', 'Dragon Ancestor: Blue - Lightning Damage@1',
        'Dragon Ancestor: Brass - Fire Damage@1', 'Dragon Ancestor: Bronze - Lightning Damage@1',
        'Dragon Ancestor: Copper - Acid Damage@1', 'Dragon Ancestor: Gold - Fire Damage@1',
        'Dragon Ancestor: Green - Poison Damage@1', 'Dragon Ancestor: Red - Fire Damage@1',
        'Dragon Ancestor: Silver - Cold Damage@1', 'Dragon Ancestor: White - Cold Damage@1',
        'Draconic Resilience@1', 'Elemental Affinity@6', 'Dragon Wings@14', 'Draconic Presence@18',
      ],
    },
    Warlock: { 'The Fiend': ["Dark One's Blessing@1", "Dark One's Own Luck@6", 'Fiendish Resilience@10', 'Hurl Through Hell@14'] },
    Wizard: {
      'School of Evocation': [
        'Evocation Savant@2', 'Sculpt Spells@2', 'Potent Cantrip@6', 'Empowered Evocation@10', 'Overchannel@14',
      ],
    },
  },
  2024: {
    Barbarian: { 'Path of the Berserker': ['Frenzy@3', 'Mindless Rage@6', 'Retaliation@10', 'Intimidating Presence@14'] },
    Bard: { 'College of Lore': ['Bonus Proficiencies@3', 'Cutting Words@3', 'Magical Discoveries@6', 'Peerless Skill@14'] },
    Cleric: {
      'Life Domain': ['Disciple of Life@3', 'Life Domain Spells@3', 'Preserve Life@3', 'Blessed Healer@6', 'Supreme Healing@17'],
    },
    Druid: {
      'Circle of the Land': [
        'Circle of the Land Spells@3', "Land's Aid@3", 'Natural Recovery@6', "Nature's Ward@10", "Nature's Sanctuary@14",
      ],
    },
    Fighter: {
      Champion: [
        'Improved Critical@3', 'Remarkable Athlete@3', 'Additional Fighting Style@7', 'Heroic Warrior@10',
        'Superior Critical@15', 'Survivor@18',
      ],
    },
    Monk: { 'Warrior of the Open Hand': ['Open Hand Technique@3', 'Wholeness of Body@6', 'Fleet Step@11', 'Quivering Palm@17'] },
    Paladin: {
      'Oath of Devotion': [
        'Oath of Devotion Spells@3', 'Sacred Weapon@3', 'Aura of Devotion@7', 'Smite of Protection@15', 'Holy Nimbus@20',
      ],
    },
    Ranger: {
      Hunter: ["Hunter's Lore@3", "Hunter's Prey@3", 'Defensive Tactics@7', "Superior Hunter's Prey@11", "Superior Hunter's Defense@15"],
    },
    Rogue: { Thief: ['Fast Hands@3', 'Second-Story Work@3', 'Supreme Sneak@9', 'Use Magic Device@13', "Thief's Reflexes@17"] },
    Sorcerer: {
      'Draconic Sorcery': ['Draconic Resilience@3', 'Draconic Spells@3', 'Elemental Affinity@6', 'Dragon Wings@14', 'Dragon Companion@18'],
    },
    Warlock: {
      'Fiend Patron': ["Dark One's Blessing@3", 'Fiend Spells@3', "Dark One's Own Luck@6", 'Fiendish Resilience@10', 'Hurl Through Hell@14'],
    },
    Wizard: {
      Evoker: ['Evocation Savant@3', 'Potent Cantrip@3', 'Sculpt Spells@6', 'Empowered Evocation@10', 'Overchannel@14'],
    },
  },
};

function checkFeats(edition, feats) {
  const seen = new Set();
  feats.forEach((feat, index) => {
    const where = `${edition} feats[${index}] ${feat.name || '(unnamed)'}`;
    if (!isText(feat.name)) fail(where, 'missing name');
    if (seen.has(feat.name)) fail(where, 'duplicate name');
    seen.add(feat.name);
    if (!isText(feat.desc)) fail(where, 'missing description');
    if (typeof feat.repeatable !== 'boolean') fail(where, 'repeatable must be boolean');
    if (edition === '2024' && !FEAT_CATEGORIES.includes(feat.category)) {
      fail(where, `bad category ${JSON.stringify(feat.category)}`);
    }
    if (edition === '2014' && feat.category !== '') fail(where, 'the 2014 printing gives feats no category');
    if (typeof feat.prerequisite !== 'string') fail(where, 'prerequisite must be a string');
    // Every category but Origin prints a prerequisite, and so does the 2014 Grappler.
    if ((edition === '2014' || feat.category !== 'Origin') && !isText(feat.prerequisite)) {
      fail(where, 'missing prerequisite');
    }
    for (const field of ['name', 'prerequisite', 'desc']) checkText(where, feat[field]);
    // A truncated benefit is the failure mode worth catching: the text should
    // read as sentences and never trail off.
    if (/\.\.\.$|…$/.test(feat.desc)) fail(where, 'description trails off');
  });

  for (const [name, expected] of Object.entries(FEATS[edition])) {
    const feat = feats.find((entry) => nameKey(entry.name) === nameKey(name));
    if (!feat) {
      fail(`${edition} feats`, `missing ${name}`);
      continue;
    }
    if (feat.category !== expected.category) {
      fail(`${edition} feats ${name}`, `category ${JSON.stringify(feat.category)}, expected ${JSON.stringify(expected.category)}`);
    }
    if (nameKey(feat.prerequisite) !== nameKey(expected.prerequisite)) {
      fail(`${edition} feats ${name}`, `prerequisite ${JSON.stringify(feat.prerequisite)}, expected ${JSON.stringify(expected.prerequisite)}`);
    }
  }
  for (const feat of feats) {
    if (!FEATS[edition][feat.name]) fail(`${edition} feats`, `unexpected feat ${feat.name}`);
  }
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

  // A class whose whole level-1 block is gone would still pass the loops above.
  for (const className of CLASSES) {
    if (!features.some((f) => f.className === className && f.level === 1)) {
      fail(`${edition} features`, `no level 1 features for ${className}`);
    }
  }

  for (const [className, expected] of Object.entries(CLASS_FEATURES[edition])) {
    for (const [name, levels] of Object.entries(expected)) {
      for (const level of levels) {
        const hit = features.some((f) => f.className === className && f.name === name && f.level === level);
        if (!hit) fail(`${edition} features`, `missing ${className} ${name} at level ${level}`);
      }
    }
  }

  // The subclass tags: every listed feature carries the right owner, and
  // nothing else carries one.
  const expectedTags = new Map();
  for (const [className, bySubclass] of Object.entries(SUBCLASS_FEATURES[edition])) {
    for (const [subclass, entries] of Object.entries(bySubclass)) {
      for (const entry of entries) {
        const cut = entry.lastIndexOf('@');
        const name = entry.slice(0, cut);
        const level = Number(entry.slice(cut + 1));
        expectedTags.set(`${className}|${nameKey(name)}|${level}`, subclass);
      }
    }
  }
  const seenTags = new Set();
  features.forEach((feature, index) => {
    if (feature.subclass === undefined) return;
    const where = `${edition} features[${index}] ${feature.name || '(unnamed)'}`;
    if (!isText(feature.subclass)) {
      fail(where, 'subclass must be a non-empty string');
      return;
    }
    const key = `${feature.className}|${nameKey(feature.name)}|${feature.level}`;
    const owner = expectedTags.get(key);
    if (!owner) fail(where, `unexpected subclass tag ${JSON.stringify(feature.subclass)}`);
    else if (nameKey(owner) !== nameKey(feature.subclass)) fail(where, `tagged ${feature.subclass}, expected ${owner}`);
    seenTags.add(key);
  });
  for (const [key, subclass] of expectedTags) {
    if (seenTags.has(key)) continue;
    const [className, name, level] = key.split('|');
    fail(`${edition} features`, `${className} ${name} at level ${level} is not tagged ${subclass}`);
  }
}

function checkEdition(edition) {
  const data = load(edition);
  if (!data) return;

  for (const key of ['spells', 'weapons', 'armor', 'gear', 'features', 'feats']) {
    if (!Array.isArray(data[key])) {
      fail(edition, `missing ${key} array`);
      return;
    }
  }
  const { upcasts, paragraphs } = checkSpells(edition, data.spells);
  checkWeapons(edition, data.weapons);
  checkArmor(edition, data.armor);
  checkGear(edition, data.gear);
  checkFeatures(edition, data.features);
  checkFeats(edition, data.feats);

  const carried = `${upcasts} upcast steps${paragraphs ? `, ${paragraphs} higher-level paragraphs` : ''}`;
  console.log(
    `srd-${edition}.js  ${data.spells.length} spells (${carried}) · ${data.weapons.length} weapons · `
    + `${data.armor.length} armor · ${data.gear.length} gear · ${data.features.length} features · ${data.feats.length} feats`,
  );
}

EDITIONS.forEach(checkEdition);

if (problems.length) {
  console.error(`\n${problems.length} problem${problems.length === 1 ? '' : 's'} found:\n`);
  problems.forEach((problem) => console.error(`  - ${problem}`));
  process.exit(1);
}
console.log('\nSRD data OK.');
