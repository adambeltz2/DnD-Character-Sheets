'use strict';

/* =========================================================
   Four Against Darkness — Party Ledger
   One page for four adventurers: life, gear, XP, light,
   an encounter tracker and a journal. No build step.
   Saves in this browser. Works offline.
   ========================================================= */

const STORAGE_KEY = 'four-against-darkness-v1';
const APP_VERSION = '1.0.0';
const JOURNAL_LIMIT = 200;
const LOG_LIMIT = 60;
const RESURRECTION_COST = 500;

/* The four classes of the base game, plus the four race-classes the same
 * book prints. `life` is the number the rules add the level to; a character
 * therefore has `life + level` points. `peak` is the highest level the class
 * may reach. `attack` says how the class adds its level to an attack roll. */
const CLASSES = {
  Warrior: {
    life: 6, peak: 5, attack: 'level',
    armor: ['light', 'heavy'], shield: true,
    weapons: ['light', 'hand', 'two', 'bow', 'sling'],
    trait: 'Add your level to attack rolls. Any armour and any weapon.',
  },
  Cleric: {
    life: 4, peak: 5, attack: 'half', undead: true,
    armor: ['light', 'heavy'], shield: true,
    weapons: ['hand', 'two', 'sling'],
    trait: 'Half your level on attacks, your full level against undead. Blessing three times an adventure, healing three times a game.',
    counters: ['healing', 'blessing'],
  },
  Rogue: {
    life: 3, peak: 5, attack: 'rogue',
    armor: ['light'], shield: false,
    weapons: ['light', 'hand'],
    trait: 'Add your level to defence rolls and to trap rolls, and to attacks only against a minion the party outnumbers.',
  },
  Wizard: {
    life: 2, peak: 5, attack: 'none',
    armor: [], shield: false,
    weapons: ['light', 'sling'],
    trait: 'Add your level to spell rolls and puzzle rolls. Prepare two spells plus one per level. No armour and no shield.',
    caster: 'wizard',
  },
  Barbarian: {
    life: 7, peak: 5, attack: 'level',
    armor: ['light'], shield: true,
    weapons: ['light', 'hand', 'two', 'bow', 'sling'],
    trait: 'Add your level to attack rolls. Once a game, a rage attack rolls three dice and keeps the best.',
    counters: ['rage'],
  },
  Elf: {
    life: 4, peak: 3, attack: 'level',
    armor: ['light', 'heavy'], shield: true,
    weapons: ['light', 'hand', 'two', 'bow', 'sling'],
    trait: 'Add your level to attacks and to spells. Prepare one spell per level, but no spell in heavy armour or with a shield.',
    caster: 'elf',
  },
  Dwarf: {
    life: 5, peak: 4, attack: 'level',
    armor: ['light', 'heavy'], shield: true,
    weapons: ['light', 'hand', 'two', 'bow', 'sling'],
    trait: 'Add your level to melee attacks, and +1 against goblins. +1 defence against trolls, ogres and giants.',
  },
  Halfling: {
    life: 3, peak: 3, attack: 'none',
    armor: ['light'], shield: false,
    weapons: ['light', 'sling'],
    trait: 'Luck points equal to your level plus one: reroll a failed attack or defence, or slip away from a fight.',
    counters: ['luck'],
  },
};

const ARMORS = {
  none: { label: 'None', bonus: 0 },
  light: { label: 'Light armour', bonus: 1 },
  heavy: { label: 'Heavy armour', bonus: 2 },
};

const WEAPONS = {
  light: { label: 'Light hand weapon', bonus: -1, ranged: false },
  hand: { label: 'Hand weapon', bonus: 0, ranged: false },
  two: { label: 'Two-handed weapon', bonus: 1, ranged: false },
  bow: { label: 'Bow, ranged', bonus: 0, ranged: true },
  sling: { label: 'Sling, ranged', bonus: -1, ranged: true },
};

const SPELLS = ['Blessing', 'Fireball', 'Lightning Bolt', 'Sleep', 'Escape', 'Protect'];
const DEFAULT_CLASSES = ['Warrior', 'Cleric', 'Rogue', 'Wizard'];

/* ------------------------------- state ------------------------------- */

let state = loadParty() || blankParty();
let draftNote = '';
let lastSaved = null;
let focusSelector = null;
let saveTimer = null;

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

function blankCharacter(cls) {
  const info = CLASSES[cls];
  return {
    id: uid(),
    name: '',
    cls,
    level: 1,
    life: info.life + 1,
    armor: info.armor[0] || 'none',
    shield: info.shield,
    weapon: info.weapons.includes('hand') ? 'hand' : info.weapons[0],
    atkExtra: 0,
    defExtra: 0,
    outnumbered: false,
    used: { blessing: 0, healing: 0, rage: 0, luck: 0 },
    prepared: [],
    notes: '',
  };
}

function blankParty() {
  return {
    partyName: 'The Four',
    gold: 0,
    adventure: 1,
    xp: { rolls: 0, minion: false },
    light: { dark: false, sources: [{ id: uid(), label: 'Torch', turns: 6 }] },
    encounter: { name: '', level: 3, life: 1, undead: false },
    journal: [],
    log: [],
    characters: DEFAULT_CLASSES.map((cls) => blankCharacter(cls)),
  };
}

/* ------------------------------- maths ------------------------------- */

/* A function declaration, not a const arrow: the sheet reads its saved party
 * while this file is still being evaluated, before a const would exist. */
function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function clampWhole(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return clamp(Math.round(number), min, max);
}

function maxLifeOf(ch) {
  return CLASSES[ch.cls].life + ch.level;
}

function preparedLimit(ch) {
  if (ch.cls === 'Wizard') return ch.level + 2;
  if (ch.cls === 'Elf') return ch.level;
  return 0;
}

function classAttackOf(ch, undead) {
  const info = CLASSES[ch.cls];
  if (info.attack === 'level') {
    // A dwarf is a poor shot: no level bonus with a bow, crossbow or sling.
    if (ch.cls === 'Dwarf' && WEAPONS[ch.weapon].ranged) return 0;
    return ch.level;
  }
  if (info.attack === 'half') return undead ? ch.level : Math.floor(ch.level / 2);
  if (info.attack === 'rogue') return ch.outnumbered ? ch.level : 0;
  return 0;
}

function attackBonusOf(ch, dark, undead) {
  return classAttackOf(ch, undead) + WEAPONS[ch.weapon].bonus + ch.atkExtra + (dark ? -2 : 0);
}

function defenseBonusOf(ch, dark) {
  let bonus = ARMORS[ch.armor].bonus + (ch.shield ? 1 : 0) + ch.defExtra;
  if (ch.cls === 'Rogue') bonus += ch.level;
  if (dark) bonus -= 2;
  return bonus;
}

function spellBonusOf(ch, dark) {
  if (!CLASSES[ch.cls].caster) return 0;
  return ch.level + (dark ? -2 : 0);
}

function elfSpellsBlocked(ch) {
  return ch.cls === 'Elf' && (ch.armor === 'heavy' || ch.shield);
}

const dark = () => state.light.dark;
const signed = (n) => (n < 0 ? `−${Math.abs(n)}` : `+${n}`);
const nameOf = (ch) => ch.name.trim() || `the ${ch.cls.toLowerCase()}`;
const esc = (value) => String(value).replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

/* ------------------------------- dice ------------------------------- */

const plainDie = () => 1 + Math.floor(Math.random() * 6);

/* Sixes explode: roll again and add, as the game's dice do. */
function rollDie() {
  const faces = [];
  let total = 0;
  let again = true;
  while (again && faces.length < 20) {
    const face = plainDie();
    faces.push(face);
    total += face;
    again = face === 6;
  }
  return { total, faces };
}

const facesText = (faces) => faces.map((face) => String(face)).join(' + ');

/* ------------------------------- log ------------------------------- */

function fmtTime(at) {
  const date = new Date(at);
  const now = new Date();
  const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (date.toDateString() === now.toDateString()) return time;
  return `${date.getDate()} ${date.toLocaleString([], { month: 'short' })} ${time}`;
}

function pushLog(text) {
  state.log.unshift({ at: Date.now(), text });
  state.log = state.log.slice(0, LOG_LIMIT);
}

function pushJournal(kind, text) {
  state.journal.unshift({ at: Date.now(), kind, text });
  state.journal = state.journal.slice(0, JOURNAL_LIMIT);
}

/* ------------------------------- save ------------------------------- */

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 250);
}

function saveNow() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    lastSaved = Date.now();
    updateSaveBadge();
  } catch (error) {
    const badge = document.getElementById('save-state');
    if (badge) badge.textContent = 'Not saved — storage is full';
  }
}

function updateSaveBadge() {
  const badge = document.getElementById('save-state');
  if (!badge) return;
  badge.textContent = lastSaved ? `Saved ${fmtTime(lastSaved)}` : 'Saved';
}

/* ------------------------------- actions ------------------------------- */

function changeLife(ch, delta) {
  const before = ch.life;
  ch.life = clamp(ch.life + delta, 0, maxLifeOf(ch));
  if (ch.life === before) return;
  pushJournal('life', `${nameOf(ch)}: ${before} → ${ch.life} life${ch.life === 0 ? ' (down)' : ''}.`);
}

function setLevel(ch, next) {
  const peak = CLASSES[ch.cls].peak;
  const value = clamp(next, 1, peak);
  const delta = value - ch.level;
  if (!delta) return;
  ch.level = value;
  if (delta > 0) ch.life = clamp(ch.life + delta, 0, maxLifeOf(ch));
  else ch.life = clamp(ch.life, 0, maxLifeOf(ch));
}

function setClass(ch, cls) {
  if (!CLASSES[cls] || ch.cls === cls) return;
  const info = CLASSES[cls];
  ch.cls = cls;
  ch.level = Math.min(ch.level, info.peak);
  ch.life = maxLifeOf(ch);
  ch.armor = info.armor[0] || 'none';
  ch.shield = info.shield;
  if (!info.weapons.includes(ch.weapon)) ch.weapon = info.weapons.includes('hand') ? 'hand' : info.weapons[0];
  ch.prepared = [];
  ch.outnumbered = false;
  Object.keys(ch.used).forEach((key) => { ch.used[key] = 0; });
  pushLog(`${nameOf(ch)} is now a ${cls}.`);
}

function setArmor(ch, armor) {
  if (!ARMORS[armor]) return '';
  const info = CLASSES[ch.cls];
  if (armor !== 'none' && !info.armor.includes(armor)) return `A ${ch.cls.toLowerCase()} cannot wear ${ARMORS[armor].label.toLowerCase()}.`;
  ch.armor = armor;
  return '';
}

function setShield(ch, on) {
  if (on && !CLASSES[ch.cls].shield) return `A ${ch.cls.toLowerCase()} cannot use a shield.`;
  ch.shield = on;
  return '';
}

function setWeapon(ch, weapon) {
  if (!WEAPONS[weapon]) return '';
  if (!CLASSES[ch.cls].weapons.includes(weapon)) return `A ${ch.cls.toLowerCase()} cannot use ${WEAPONS[weapon].label.toLowerCase()}.`;
  ch.weapon = weapon;
  return '';
}

function encounterLevel() {
  return clampWhole(state.encounter.level, 1, 12, 1);
}

function hitMonster(amount) {
  const enc = state.encounter;
  if (enc.life <= 0) return;
  enc.life = Math.max(0, enc.life - amount);
  if (enc.life > 0) return;
  const label = enc.name.trim() || 'The monster';
  pushLog(`${label} is defeated.`);
  pushJournal('encounter', `${label} defeated.`);
}

function rollAttack(ch) {
  if (ch.life <= 0) return `${nameOf(ch)} is down.`;
  const target = encounterLevel();
  const bonus = attackBonusOf(ch, dark(), state.encounter.undead);
  const roll = rollDie();
  const value = roll.total + bonus;
  const hit = value >= target;
  pushLog(`${nameOf(ch)} attacks: d6 [${facesText(roll.faces)}] ${signed(bonus)} = ${value} vs ${target} — ${hit ? 'hit' : 'miss'}.`);
  if (hit) hitMonster(1);
  return '';
}

function rollDefence(ch) {
  if (ch.life <= 0) return `${nameOf(ch)} is down.`;
  const target = encounterLevel();
  const bonus = defenseBonusOf(ch, dark());
  const roll = rollDie();
  const value = roll.total + bonus;
  const dodged = value >= target;
  pushLog(`${nameOf(ch)} defends: d6 [${facesText(roll.faces)}] ${signed(bonus)} = ${value} vs ${target} — ${dodged ? 'dodged' : 'hit taken'}.`);
  if (!dodged) {
    const before = ch.life;
    ch.life = clamp(ch.life - 1, 0, maxLifeOf(ch));
    pushJournal('life', `${nameOf(ch)} is hit: ${before} → ${ch.life} life${ch.life === 0 ? ' (down)' : ''}.`);
  }
  return '';
}

function rollSpell(ch) {
  if (ch.life <= 0) return `${nameOf(ch)} is down.`;
  if (!CLASSES[ch.cls].caster) return `${ch.cls} has no spells.`;
  const target = encounterLevel();
  const bonus = spellBonusOf(ch, dark());
  const roll = rollDie();
  const value = roll.total + bonus;
  const hit = value >= target;
  pushLog(`${nameOf(ch)} casts: d6 [${facesText(roll.faces)}] ${signed(bonus)} = ${value} vs ${target} — ${hit ? 'spell lands' : 'spell fails'}.`);
  if (hit) hitMonster(1);
  return '';
}

function partyAttacks() {
  if (state.encounter.life <= 0) return 'The monster is already down. Clear the encounter first.';
  const living = state.characters.filter((ch) => ch.life > 0);
  if (!living.length) return 'The whole party is down.';
  living.forEach((ch) => rollAttack(ch));
  return '';
}

function monsterAttacks() {
  const living = state.characters.filter((ch) => ch.life > 0);
  if (!living.length) return 'The whole party is down.';
  let taken = 0;
  living.forEach((ch) => {
    const before = ch.life;
    rollDefence(ch);
    if (ch.life < before) taken += 1;
  });
  return `Monsters attack — ${taken} hit${taken === 1 ? '' : 's'}.`;
}

function attemptLevelUp(ch) {
  const info = CLASSES[ch.cls];
  if (ch.level >= info.peak) return `${ch.cls} peaks at level ${info.peak}.`;
  if (state.xp.rolls <= 0) return 'No XP roll earned. Add one with + when a boss falls or ten minion encounters are survived.';
  state.xp.rolls -= 1;
  const face = plainDie();
  const total = face + (state.xp.minion ? -1 : 0);
  const success = total > ch.level;
  pushLog(`XP roll for ${nameOf(ch)}: d6 [${face}]${state.xp.minion ? ' −1' : ''} = ${total} vs level ${ch.level} — ${success ? 'level up' : 'no advance'}.`);
  if (!success) return `${nameOf(ch)} stays at level ${ch.level}.`;
  setLevel(ch, ch.level + 1);
  pushJournal('level', `${nameOf(ch)} reaches level ${ch.level}.`);
  return `${nameOf(ch)} reaches level ${ch.level}.`;
}

function clericHeal(ch) {
  if (ch.cls !== 'Cleric') return '';
  if (ch.life <= 0) return 'The dead cannot be healed here. A temple can try a resurrection.';
  if (ch.used.healing >= 3) return 'No healing left this game.';
  if (ch.life >= maxLifeOf(ch)) return `${nameOf(ch)} is already at full life.`;
  ch.used.healing += 1;
  const roll = rollDie();
  const amount = roll.total + ch.level;
  const before = ch.life;
  ch.life = clamp(ch.life + amount, 0, maxLifeOf(ch));
  pushLog(`${nameOf(ch)} heals: d6 [${facesText(roll.faces)}] + ${ch.level} = ${amount}.`);
  pushJournal('heal', `${nameOf(ch)} heals ${ch.life - before} life (${before} → ${ch.life}).`);
  return `Healing: ${amount} life.`;
}

function resurrect(ch) {
  if (ch.life > 0) return '';
  if (state.gold < RESURRECTION_COST) return `A resurrection costs ${RESURRECTION_COST} gp. The party has ${state.gold}.`;
  state.gold -= RESURRECTION_COST;
  const face = plainDie();
  const success = face <= ch.level;
  pushLog(`Resurrection for ${nameOf(ch)}: d6 [${face}] vs level ${ch.level} — ${success ? 'alive' : 'lost'}.`);
  if (success) {
    ch.life = 1;
    pushJournal('heal', `${nameOf(ch)} returns from death with 1 life.`);
    return `${nameOf(ch)} returns from death.`;
  }
  pushJournal('death', `${nameOf(ch)} is lost. The ritual fails.`);
  return `${nameOf(ch)} is lost.`;
}

function prepareSpell(ch, name) {
  const limit = preparedLimit(ch);
  if (!limit) return 'This class prepares no spells.';
  if (ch.prepared.length >= limit) return `Only ${limit} spell${limit === 1 ? '' : 's'} at level ${ch.level}.`;
  if (!SPELLS.includes(name)) return '';
  ch.prepared.push({ id: uid(), name, cast: false });
  pushLog(`${nameOf(ch)} prepares ${name}.`);
  return '';
}

function castSpell(ch, id) {
  const spell = ch.prepared.find((entry) => entry.id === id);
  if (!spell || spell.cast) return '';
  if (elfSpellsBlocked(ch)) return 'An elf casts no spell in heavy armour or behind a shield.';
  spell.cast = true;
  pushLog(`${nameOf(ch)} casts ${spell.name}.`);
  pushJournal('cast', `${nameOf(ch)} casts ${spell.name}.`);
  return '';
}

function spendTurn() {
  const source = state.light.sources.find((entry) => entry.turns > 0);
  if (!source) {
    state.light.dark = true;
    return 'No light left. The dungeon is dark.';
  }
  source.turns -= 1;
  pushLog(`Light: ${source.label} has ${source.turns} turn${source.turns === 1 ? '' : 's'} left.`);
  if (state.light.sources.every((entry) => entry.turns <= 0)) {
    state.light.dark = true;
    pushJournal('light', 'The last light goes out.');
    return 'The last light goes out. Attacks and defence are at −2.';
  }
  return `${source.label}: ${source.turns} turn${source.turns === 1 ? '' : 's'} left.`;
}

function addLight() {
  state.light.sources.push({ id: uid(), label: 'Torch', turns: 6 });
  state.light.dark = false;
  pushLog('A torch is lit.');
}

function removeLight(id) {
  state.light.sources = state.light.sources.filter((entry) => entry.id !== id);
  if (!state.light.sources.length) state.light.dark = true;
}

function addNote() {
  const text = draftNote.trim();
  if (!text) return false;
  pushJournal('note', text);
  draftNote = '';
  return true;
}

function newAdventure() {
  state.adventure += 1;
  state.characters.forEach((ch) => {
    Object.keys(ch.used).forEach((key) => { ch.used[key] = 0; });
    ch.prepared.forEach((spell) => { spell.cast = false; });
  });
  state.light = { dark: false, sources: [{ id: uid(), label: 'Torch', turns: 6 }] };
  state.encounter = { name: '', level: 3, life: 1, undead: false };
  pushJournal('session', `Adventure ${state.adventure} begins.`);
  pushLog(`Adventure ${state.adventure}.`);
}

function clearEncounter() {
  state.encounter = { name: '', level: state.encounter.level, life: 1, undead: false };
}

function rollTray(count, explode) {
  const parts = [];
  let total = 0;
  for (let n = 0; n < count; n += 1) {
    if (explode) {
      const roll = rollDie();
      total += roll.total;
      parts.push(`[${facesText(roll.faces)}]`);
    } else {
      const face = plainDie();
      total += face;
      parts.push(String(face));
    }
  }
  pushLog(`${count}d6${explode ? ' exploding' : ''}: ${parts.join(' ')} = ${total}.`);
}

/* ------------------------------- render ------------------------------- */

function statValue(ch, bonus) {
  return `d6 ${signed(bonus)}`;
}

function counterRow(ch, index, key, label, max, note) {
  const used = ch.used[key] || 0;
  return `
    <div class="counter">
      <span class="counter-label">${label}<small>${note}</small></span>
      <span class="pips" role="group" aria-label="${label}: ${used} of ${max} used">
        ${Array.from({ length: max }, (_, k) => `
          <button class="pip ${k < used ? 'on' : ''}" data-action="counter" data-i="${index}"
            data-counter="${key}" data-value="${k + 1}"
            aria-label="${label} ${k + 1} of ${max}, used" aria-pressed="${k < used}"></button>`).join('')}
      </span>
    </div>`;
}

function spellsPanel(ch, index) {
  const limit = preparedLimit(ch);
  const blocked = elfSpellsBlocked(ch);
  const rows = ch.prepared.map((spell) => `
    <li class="${spell.cast ? 'is-cast' : ''}">
      <span class="spell-name">${esc(spell.name)}</span>
      <button class="mini" data-action="cast" data-i="${index}" data-spell-id="${spell.id}"
        ${spell.cast || blocked ? 'disabled' : ''}>${spell.cast ? 'Cast' : 'Cast'}</button>
      <button class="icon" data-action="unprepare" data-i="${index}" data-spell-id="${spell.id}"
        aria-label="Remove ${esc(spell.name)}">×</button>
    </li>`).join('');
  return `
    <div class="spells">
      <div class="spells-head">
        <span>Prepared spells</span>
        <span class="count">${ch.prepared.length} / ${limit}</span>
      </div>
      ${blocked ? '<p class="warn">An elf casts no spell in heavy armour or behind a shield.</p>' : ''}
      ${rows ? `<ul class="spell-list">${rows}</ul>` : '<p class="empty">No spells prepared.</p>'}
      <div class="spell-add no-print">
        <select id="spell-pick-${index}" aria-label="Spell to prepare">
          ${SPELLS.map((name) => `<option value="${name}">${name}</option>`).join('')}
        </select>
        <button class="mini" data-action="prepare" data-i="${index}" ${blocked ? 'disabled' : ''}>Prepare</button>
      </div>
    </div>`;
}

function charCard(ch, index) {
  const info = CLASSES[ch.cls];
  const max = maxLifeOf(ch);
  const down = ch.life <= 0;
  const spellBonus = spellBonusOf(ch, dark());
  const counters = [];
  if (info.counters) {
    if (ch.cls === 'Cleric') {
      counters.push(counterRow(ch, index, 'healing', 'Healing', 3, '3 a game'));
      counters.push(counterRow(ch, index, 'blessing', 'Blessing', 3, '3 an adventure'));
      counters.push(`<button class="btn small" data-action="heal" data-i="${index}" ${down || ch.used.healing >= 3 ? 'disabled' : ''}>Heal self, d6+${ch.level}</button>`);
    }
    if (ch.cls === 'Barbarian') {
      counters.push(counterRow(ch, index, 'rage', 'Rage', 1, 'once a game'));
    }
    if (ch.cls === 'Halfling') {
      counters.push(counterRow(ch, index, 'luck', 'Luck', ch.level + 1, 'level + 1'));
    }
  }
  return `
  <article class="card char ${down ? 'is-down' : ''}" data-card="${index}">
    <header class="char-head">
      <span class="char-mark" aria-hidden="true">${index + 1}</span>
      <input class="char-name" type="text" value="${esc(ch.name)}" placeholder="Name"
        aria-label="Name of character ${index + 1}" data-input="name" data-i="${index}">
      ${down ? '<span class="badge">Down</span>' : ''}
    </header>

    <div class="char-grid">
      <label class="field"><span>Class</span>
        <select data-change="cls" data-i="${index}" aria-label="Class of character ${index + 1}">
          ${Object.keys(CLASSES).map((name) => `<option value="${name}" ${name === ch.cls ? 'selected' : ''}>${name}</option>`).join('')}
        </select>
      </label>
      <div class="field"><span>Level</span>
        <div class="stepper">
          <button class="mini" data-action="level-down" data-i="${index}" aria-label="Lower level">−</button>
          <b data-level="${index}">${ch.level}</b>
          <button class="mini" data-action="level-up" data-i="${index}" aria-label="Raise level">+</button>
          <span class="peak">of ${info.peak}</span>
        </div>
      </div>
    </div>

    <div class="life">
      <div class="life-line">
        <span class="label">Life</span>
        <button class="mini" data-action="life-minus" data-i="${index}" aria-label="Lose one life">−</button>
        <input type="number" min="0" max="${max}" value="${ch.life}" data-change="life" data-i="${index}"
          aria-label="Life of ${nameOf(ch)} of ${max}">
        <span class="of">/ ${max}</span>
        <button class="mini" data-action="life-plus" data-i="${index}" aria-label="Gain one life">+</button>
      </div>
      <div class="pips" data-pips="${index}">
        ${Array.from({ length: max }, (_, k) => `
          <button class="pip ${k < ch.life ? 'on' : ''}" data-action="life" data-i="${index}" data-value="${k + 1}"
            aria-label="Set life to ${k + 1} of ${max}" aria-pressed="${k < ch.life}"></button>`).join('')}
      </div>
    </div>

    <div class="stats">
      <div class="stat">
        <span>Attack</span>
        <b data-atk="${index}">${statValue(ch, attackBonusOf(ch, dark(), state.encounter.undead))}</b>
        <button class="mini" data-action="attack" data-i="${index}" aria-label="Roll an attack for ${nameOf(ch)}">Roll</button>
      </div>
      ${info.caster ? `
      <div class="stat">
        <span>Spell</span>
        <b data-spell="${index}">${statValue(ch, spellBonus)}</b>
        <button class="mini" data-action="spell-roll" data-i="${index}" aria-label="Roll a spell for ${nameOf(ch)}">Roll</button>
      </div>` : ''}
      <div class="stat">
        <span>Defence</span>
        <b data-def="${index}">${statValue(ch, defenseBonusOf(ch, dark()))}</b>
        <button class="mini" data-action="defend" data-i="${index}" aria-label="Roll defence for ${nameOf(ch)}">Roll</button>
      </div>
    </div>

    ${ch.cls === 'Rogue' ? `
      <label class="check"><input type="checkbox" data-change="outnumbered" data-i="${index}"
        ${ch.outnumbered ? 'checked' : ''}> Attacking a minion the party outnumbers</label>` : ''}

    <div class="gear">
      <label class="field"><span>Armour</span>
        <select data-change="armor" data-i="${index}" aria-label="Armour for ${nameOf(ch)}">
          ${Object.entries(ARMORS).map(([key, armor]) => {
            const allowed = key === 'none' || info.armor.includes(key);
            return `<option value="${key}" ${key === ch.armor ? 'selected' : ''} ${allowed ? '' : 'disabled'}>${armor.label}${armor.bonus ? ` (${signed(armor.bonus)})` : ''}</option>`;
          }).join('')}
        </select>
      </label>
      <label class="check"><input type="checkbox" data-change="shield" data-i="${index}"
        ${ch.shield ? 'checked' : ''} ${info.shield ? '' : 'disabled'}> Shield +1</label>
      <label class="field"><span>Weapon</span>
        <select data-change="weapon" data-i="${index}" aria-label="Weapon for ${nameOf(ch)}">
          ${Object.entries(WEAPONS).map(([key, weapon]) => {
            const allowed = info.weapons.includes(key);
            return `<option value="${key}" ${key === ch.weapon ? 'selected' : ''} ${allowed ? '' : 'disabled'}>${weapon.label}${weapon.bonus ? ` (${signed(weapon.bonus)})` : ''}</option>`;
          }).join('')}
        </select>
      </label>
    </div>

    <div class="extras">
      <label class="field tiny"><span>Other attack</span>
        <input type="number" min="-5" max="10" value="${ch.atkExtra}" data-change="atkExtra" data-i="${index}"
          aria-label="Other attack bonus for ${nameOf(ch)}">
      </label>
      <label class="field tiny"><span>Other defence</span>
        <input type="number" min="-5" max="10" value="${ch.defExtra}" data-change="defExtra" data-i="${index}"
          aria-label="Other defence bonus for ${nameOf(ch)}">
      </label>
      <span class="hint-inline">a magic item, a spell, a curse</span>
    </div>

    <p class="trait">${info.trait}</p>

    ${counters.length ? `<div class="counters">${counters.join('')}</div>` : ''}
    ${info.caster ? spellsPanel(ch, index) : ''}

    ${down ? `<div class="down-box">
      <span>${ch.life === 0 ? 'Out of the fight.' : ''}</span>
      <button class="btn small" data-action="resurrect" data-i="${index}">Resurrect — ${RESURRECTION_COST} gp</button>
    </div>` : ''}

    <label class="field notes"><span>Notes</span>
      <input type="text" value="${esc(ch.notes)}" placeholder="Spells found, a curse, a quest…"
        data-input="notes" data-i="${index}" aria-label="Notes for ${nameOf(ch)}">
    </label>

    <div class="xp no-print">
      <button class="btn small" data-action="xp" data-i="${index}" ${ch.level >= info.peak ? 'disabled' : ''}>
        XP roll
      </button>
      <span class="hint-inline">roll above ${ch.level} to reach level ${Math.min(ch.level + 1, info.peak)}</span>
    </div>
  </article>`;
}

function logList() {
  if (!state.log.length) return '<p class="empty">No rolls yet.</p>';
  return `<ol class="log">${state.log.map((entry) => `
    <li><time>${fmtTime(entry.at)}</time><span>${esc(entry.text)}</span></li>`).join('')}</ol>`;
}

function journalList() {
  if (!state.journal.length) return '<p class="empty">Nothing written yet.</p>';
  return `<ol class="journal">${state.journal.map((entry) => `
    <li><time>${fmtTime(entry.at)}</time><span>${esc(entry.text)}</span></li>`).join('')}</ol>`;
}

function topbar() {
  return `
  <header class="topbar">
    <div class="brand">
      <span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
      <div class="brand-text">
        <h1>Four Against Darkness</h1>
        <p>Party Ledger</p>
      </div>
    </div>
    <div class="party-meta">
      <label class="meta-field"><span>Party</span>
        <input type="text" value="${esc(state.partyName)}" data-input="partyName" aria-label="Party name">
      </label>
      <label class="meta-field gold"><span>Gold</span>
        <input type="number" min="0" max="999999" value="${state.gold}" data-change="gold" aria-label="Party gold pieces">
      </label>
      <span class="adventure">Adventure ${state.adventure}</span>
    </div>
    <div class="topbar-actions no-print">
      <span class="save-state" id="save-state" aria-live="polite">Saved</span>
      <button class="btn small" data-action="new-adventure">New adventure</button>
      <button class="btn small" data-action="export">Export</button>
      <button class="btn small" data-action="import">Import</button>
      <button class="btn small" data-action="print">Print</button>
      <button class="btn small ghost" data-action="new-party">New party</button>
      <input type="file" id="import-file" accept="application/json,.json" hidden>
    </div>
  </header>`;
}

function encounterCard() {
  const enc = state.encounter;
  const defeated = enc.life <= 0 && enc.name.trim();
  const label = enc.name.trim() || 'The monster';
  return `
  <section class="card" id="encounter">
    <h2>Encounter</h2>
    <div class="fields">
      <label class="field grow"><span>Monster</span>
        <input type="text" value="${esc(enc.name)}" placeholder="Goblins, a troll, the boss…" data-input="encName">
      </label>
      <label class="field small"><span>Level</span>
        <input type="number" min="1" max="12" value="${enc.level}" data-change="encLevel" aria-label="Monster level">
      </label>
      <label class="field small"><span>Life left</span>
        <input type="number" min="0" max="99" value="${enc.life}" data-change="encLife" aria-label="Monster life left">
      </label>
    </div>
    <label class="check"><input type="checkbox" data-change="undead" ${enc.undead ? 'checked' : ''}>
      Undead (a cleric adds full level)</label>
    <div class="actions no-print">
      <button class="btn primary" data-action="party-attacks" ${defeated ? 'disabled' : ''}>Party attacks</button>
      <button class="btn" data-action="monster-attacks" ${defeated ? 'disabled' : ''}>Monsters attack</button>
      <button class="btn ghost" data-action="enc-clear">Clear</button>
    </div>
    ${defeated ? `<p class="flag">${esc(label)} is defeated. Earn an XP roll for a boss, a quest, or ten minion encounters.</p>` : ''}
    <p class="hint">Level ${enc.level} is the target for every attack and defence roll. Each hit takes one life: five goblins is 5 life, a boss is its wounds.</p>
  </section>`;
}

function diceCard() {
  return `
  <section class="card" id="dice">
    <h2>Dice</h2>
    <div class="actions no-print">
      <button class="btn" data-action="roll-d6">d6</button>
      <button class="btn" data-action="roll-2d6">2d6</button>
      <button class="btn" data-action="roll-3d6">3d6</button>
    </div>
    <p class="hint">A d6 and 3d6 explode on a six. 2d6 is a plain roll for gold and loot.</p>
    <div class="log-wrap">
      <h3>Roll log</h3>
      ${logList()}
    </div>
  </section>`;
}

function lightCard() {
  const sources = state.light.sources;
  return `
  <section class="card" id="light">
    <h2>Light</h2>
    <label class="switch"><input type="checkbox" data-change="dark" ${state.light.dark ? 'checked' : ''}>
      In the dark: −2 to attack and defence</label>
    <ul class="lights">
      ${sources.length ? sources.map((source) => `
        <li>
          <input type="text" value="${esc(source.label)}" data-input="lightLabel" data-source="${source.id}"
            aria-label="Name of the light source">
          <input type="number" min="0" max="99" value="${source.turns}" data-change="turn" data-source="${source.id}"
            aria-label="Turns left on ${esc(source.label)}">
          <span>turns</span>
          <button class="icon" data-action="light-remove" data-source="${source.id}"
            aria-label="Remove ${esc(source.label)}">×</button>
        </li>`).join('') : '<li class="empty">No light. The party is in the dark.</li>'}
    </ul>
    <div class="actions no-print">
      <button class="btn" data-action="light-add">Add a torch (6 turns)</button>
      <button class="btn" data-action="light-spend">Spend a turn</button>
    </div>
    <p class="hint">A table aid: give each torch the number of turns your rules allow.</p>
  </section>`;
}

function journalCard() {
  return `
  <section class="card" id="journal">
    <h2>Journal</h2>
    <div class="note-add no-print">
      <input type="text" value="${esc(draftNote)}" placeholder="What happened?" data-input="note" aria-label="Journal entry">
      <button class="btn" data-action="note">Add</button>
    </div>
    ${journalList()}
    <div class="actions no-print">
      <button class="btn ghost small" data-action="journal-clear">Clear journal</button>
    </div>
  </section>`;
}

function footer() {
  return `
  <footer class="footer">
    <p>Party Ledger v${APP_VERSION} · A fan-made table aid. Four Against Darkness is a game by Andrea Sfiligoi, published by Ganesha Games. This page is not affiliated with them.</p>
    <p>Saved in this browser only. Export a copy to move it.</p>
  </footer>`;
}

function render() {
  const app = document.getElementById('app');
  app.innerHTML = `
    ${topbar()}
    <main class="wrap">
      <section class="section">
        <div class="section-head">
          <h2>Party</h2>
          <div class="xp-pool no-print">
            <span>XP rolls</span>
            <button class="mini" data-action="xp-minus" aria-label="Spend one XP roll">−</button>
            <b data-xp>${state.xp.rolls}</b>
            <button class="mini" data-action="xp-plus" aria-label="Earn one XP roll">+</button>
            <label class="check"><input type="checkbox" data-change="minionXp" ${state.xp.minion ? 'checked' : ''}> minion (−1)</label>
          </div>
        </div>
        <p class="hint">Earn an XP roll for each boss, quest, or ten minion encounters. Roll above your level to gain one.</p>
        <div class="party-grid">
          ${state.characters.map((ch, index) => charCard(ch, index)).join('')}
        </div>
      </section>
      <div class="two-col">
        ${encounterCard()}
        ${diceCard()}
      </div>
      <div class="two-col">
        ${lightCard()}
        ${journalCard()}
      </div>
    </main>
    ${footer()}`;
  updateSaveBadge();
  if (focusSelector) {
    const el = document.querySelector(focusSelector);
    if (el) el.focus();
    focusSelector = null;
  }
}

/* ------------------------------- events ------------------------------- */

function toast(message) {
  const el = document.getElementById('toast');
  if (!el || !message) return;
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove('show'), 2800);
}

const ACTION_FOCUS = {
  life: (btn) => `[data-action="life"][data-i="${btn.dataset.i}"][data-value="${btn.dataset.value}"]`,
  counter: (btn) => `[data-action="counter"][data-i="${btn.dataset.i}"][data-counter="${btn.dataset.counter}"][data-value="${btn.dataset.value}"]`,
};

function onClick(event) {
  const btn = event.target.closest('[data-action]');
  if (!btn) return;
  const action = btn.dataset.action;
  const index = btn.dataset.i !== undefined ? Number(btn.dataset.i) : -1;
  const ch = index >= 0 ? state.characters[index] : null;
  let message = '';

  switch (action) {
    case 'life': ch.life = clampWhole(btn.dataset.value, 0, maxLifeOf(ch), ch.life); break;
    case 'life-minus': changeLife(ch, -1); break;
    case 'life-plus': changeLife(ch, 1); break;
    case 'level-up': setLevel(ch, ch.level + 1); break;
    case 'level-down': setLevel(ch, ch.level - 1); break;
    case 'xp': message = attemptLevelUp(ch); break;
    case 'attack': message = rollAttack(ch); break;
    case 'defend': message = rollDefence(ch); break;
    case 'spell-roll': message = rollSpell(ch); break;
    case 'heal': message = clericHeal(ch); break;
    case 'resurrect': message = resurrect(ch); break;
    case 'counter': ch.used[btn.dataset.counter] = clampWhole(btn.dataset.value, 0, 9, 0); break;
    case 'prepare': {
      const pick = document.getElementById(`spell-pick-${index}`);
      if (pick) message = prepareSpell(ch, pick.value);
      break;
    }
    case 'cast': message = castSpell(ch, btn.dataset.spellId); break;
    case 'unprepare': {
      ch.prepared = ch.prepared.filter((spell) => spell.id !== btn.dataset.spellId);
      break;
    }
    case 'party-attacks': message = partyAttacks(); break;
    case 'monster-attacks': message = monsterAttacks(); break;
    case 'enc-clear': clearEncounter(); break;
    case 'xp-plus': state.xp.rolls = clamp(state.xp.rolls + 1, 0, 9); break;
    case 'xp-minus': state.xp.rolls = clamp(state.xp.rolls - 1, 0, 9); break;
    case 'roll-d6': rollTray(1, true); break;
    case 'roll-2d6': rollTray(2, false); break;
    case 'roll-3d6': rollTray(3, true); break;
    case 'light-add': addLight(); break;
    case 'light-spend': message = spendTurn(); break;
    case 'light-remove': removeLight(btn.dataset.source); break;
    case 'note': message = addNote() ? 'Added to the journal.' : 'Write something first.'; break;
    case 'journal-clear':
      if (confirm('Clear the journal? The sheet and the party stay as they are.')) state.journal = [];
      break;
    case 'new-adventure': newAdventure(); break;
    case 'new-party':
      if (confirm('Start a new party? The four adventurers on this sheet are replaced.')) {
        state = blankParty();
        draftNote = '';
      }
      break;
    case 'export': exportJson(); message = 'Party exported.'; break;
    case 'import': {
      const input = document.getElementById('import-file');
      if (input) input.click();
      break;
    }
    case 'print': window.print(); break;
    default: return;
  }

  if (ACTION_FOCUS[action]) focusSelector = ACTION_FOCUS[action](btn);
  scheduleSave();
  render();
  if (message) toast(message);
}

function onChange(event) {
  const target = event.target;
  if (target.id === 'import-file') {
    importFile(target.files && target.files[0]);
    target.value = '';
    return;
  }
  const index = target.dataset.i !== undefined ? Number(target.dataset.i) : -1;
  const ch = index >= 0 ? state.characters[index] : null;
  let message = '';

  switch (target.dataset.change) {
    case 'cls': if (ch) setClass(ch, target.value); break;
    case 'armor': if (ch) message = setArmor(ch, target.value); break;
    case 'shield': if (ch) message = setShield(ch, target.checked); break;
    case 'weapon': if (ch) message = setWeapon(ch, target.value); break;
    case 'life': if (ch) ch.life = clampWhole(target.value, 0, maxLifeOf(ch), ch.life); break;
    case 'atkExtra': if (ch) ch.atkExtra = clampWhole(target.value, -5, 10, 0); break;
    case 'defExtra': if (ch) ch.defExtra = clampWhole(target.value, -5, 10, 0); break;
    case 'outnumbered': if (ch) ch.outnumbered = target.checked; break;
    case 'rage': if (ch) ch.used.rage = target.checked ? 1 : 0; break;
    case 'gold': state.gold = clampWhole(target.value, 0, 999999, state.gold); break;
    case 'dark': state.light.dark = target.checked; break;
    case 'minionXp': state.xp.minion = target.checked; break;
    case 'undead': state.encounter.undead = target.checked; break;
    case 'encLevel': state.encounter.level = clampWhole(target.value, 1, 12, 3); break;
    case 'encLife': state.encounter.life = clampWhole(target.value, 0, 99, 0); break;
    case 'turn': {
      const source = state.light.sources.find((entry) => entry.id === target.dataset.source);
      if (source) {
        source.turns = clampWhole(target.value, 0, 99, 0);
        if (source.turns > 0) state.light.dark = false;
        if (state.light.sources.every((entry) => entry.turns <= 0)) state.light.dark = true;
      }
      break;
    }
    default: return;
  }

  scheduleSave();
  render();
  if (message) toast(message);
}

function onInput(event) {
  const target = event.target;
  if (target.dataset.input === 'name') {
    state.characters[Number(target.dataset.i)].name = target.value.slice(0, 40);
  } else if (target.dataset.input === 'notes') {
    state.characters[Number(target.dataset.i)].notes = target.value.slice(0, 200);
  } else if (target.dataset.input === 'partyName') {
    state.partyName = target.value.slice(0, 40);
  } else if (target.dataset.input === 'encName') {
    state.encounter.name = target.value.slice(0, 60);
  } else if (target.dataset.input === 'note') {
    draftNote = target.value;
    return;
  } else if (target.dataset.input === 'lightLabel') {
    const source = state.light.sources.find((entry) => entry.id === target.dataset.source);
    if (source) source.label = target.value.slice(0, 24) || 'Torch';
  } else {
    return;
  }
  scheduleSave();
}

/* ------------------------------- files ------------------------------- */

function dateStamp() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function exportJson() {
  const data = { app: 'four-against-darkness', version: APP_VERSION, exportedAt: new Date().toISOString(), party: state };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `four-against-darkness-${dateStamp()}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function importFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result));
      const incoming = parsed && parsed.party ? parsed.party : parsed;
      if (!incoming || !Array.isArray(incoming.characters) || !incoming.characters.length) throw new Error('shape');
      if (!confirm('Replace the party on this sheet with the imported one?')) return;
      state = sanitizeParty(incoming);
      pushLog('Party imported.');
      scheduleSave();
      render();
      toast('Party imported.');
    } catch (error) {
      toast('That file is not a party ledger.');
    }
  };
  reader.readAsText(file);
}

/* ------------------------------- storage ------------------------------- */

function sanitizeParty(raw) {
  const base = blankParty();
  const source = raw && typeof raw === 'object' ? raw : {};
  const xp = source.xp && typeof source.xp === 'object' ? source.xp : {};
  const encounter = source.encounter && typeof source.encounter === 'object' ? source.encounter : {};
  const light = source.light && typeof source.light === 'object' ? source.light : {};
  const party = {
    partyName: typeof source.partyName === 'string' ? source.partyName.slice(0, 40) : base.partyName,
    gold: clampWhole(source.gold, 0, 999999, 0),
    adventure: clampWhole(source.adventure, 1, 999, 1),
    xp: { rolls: clampWhole(xp.rolls, 0, 9, 0), minion: Boolean(xp.minion) },
    light: {
      dark: Boolean(light.dark),
      sources: Array.isArray(light.sources)
        ? light.sources.filter((entry) => entry && typeof entry === 'object').slice(0, 8).map((entry) => ({
          id: typeof entry.id === 'string' ? entry.id : uid(),
          label: typeof entry.label === 'string' ? entry.label.slice(0, 24) : 'Torch',
          turns: clampWhole(entry.turns, 0, 99, 0),
        }))
        : [{ id: uid(), label: 'Torch', turns: 6 }],
    },
    encounter: {
      name: typeof encounter.name === 'string' ? encounter.name.slice(0, 60) : '',
      level: clampWhole(encounter.level, 1, 12, 3),
      life: clampWhole(encounter.life, 0, 99, 1),
      undead: Boolean(encounter.undead),
    },
    journal: Array.isArray(source.journal)
      ? source.journal.filter((entry) => entry && typeof entry.text === 'string')
        .slice(0, JOURNAL_LIMIT)
        .map((entry) => ({ at: Number(entry.at) || Date.now(), kind: String(entry.kind || 'note'), text: entry.text.slice(0, 300) }))
      : [],
    log: [],
    characters: [],
  };
  for (let index = 0; index < 4; index += 1) {
    const entry = Array.isArray(source.characters) ? source.characters[index] : null;
    party.characters.push(sanitizeCharacter(entry, index));
  }
  return party;
}

function sanitizeCharacter(raw, index) {
  const fallbackClass = DEFAULT_CLASSES[index] || 'Warrior';
  const base = blankCharacter(fallbackClass);
  if (!raw || typeof raw !== 'object') return base;
  const cls = CLASSES[raw.cls] ? raw.cls : fallbackClass;
  const info = CLASSES[cls];
  const level = clampWhole(raw.level, 1, info.peak, 1);
  const armor = raw.armor === 'none' || (info.armor.includes(raw.armor) && ARMORS[raw.armor]) ? raw.armor : (info.armor[0] || 'none');
  const weapon = info.weapons.includes(raw.weapon) ? raw.weapon : (info.weapons.includes('hand') ? 'hand' : info.weapons[0]);
  const used = raw.used && typeof raw.used === 'object' ? raw.used : {};
  return {
    id: typeof raw.id === 'string' ? raw.id : base.id,
    name: typeof raw.name === 'string' ? raw.name.slice(0, 40) : '',
    cls,
    level,
    life: clampWhole(raw.life, 0, info.life + level, info.life + level),
    armor,
    shield: info.shield ? Boolean(raw.shield) : false,
    weapon,
    atkExtra: clampWhole(raw.atkExtra, -5, 10, 0),
    defExtra: clampWhole(raw.defExtra, -5, 10, 0),
    outnumbered: Boolean(raw.outnumbered),
    used: {
      blessing: clampWhole(used.blessing, 0, 9, 0),
      healing: clampWhole(used.healing, 0, 9, 0),
      rage: clampWhole(used.rage, 0, 1, 0),
      luck: clampWhole(used.luck, 0, 12, 0),
    },
    prepared: Array.isArray(raw.prepared)
      ? raw.prepared.filter((entry) => entry && SPELLS.includes(entry.name)).slice(0, 12)
        .map((entry) => ({ id: typeof entry.id === 'string' ? entry.id : uid(), name: entry.name, cast: Boolean(entry.cast) }))
      : [],
    notes: typeof raw.notes === 'string' ? raw.notes.slice(0, 200) : '',
  };
}

function loadParty() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.characters)) return null;
    return readSavedParty(raw);
  } catch (error) {
    return null;
  }
}

/* The saved JSON, read back into a party the sheet can draw. Kept apart from
 * localStorage so a file and a stored sheet take the same path. */
function readSavedParty(raw) {
  if (!raw) return null;
  const parsed = JSON.parse(raw);
  if (!parsed || !Array.isArray(parsed.characters)) return null;
  return sanitizeParty(parsed);
}

/* ------------------------------- boot ------------------------------- */

function boot() {
  const app = document.getElementById('app');
  app.addEventListener('click', onClick);
  app.addEventListener('change', onChange);
  app.addEventListener('input', onInput);
  render();
  saveNow();
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  boot();
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    CLASSES, WEAPONS, ARMORS, SPELLS,
    maxLifeOf, preparedLimit, classAttackOf, attackBonusOf, defenseBonusOf, spellBonusOf,
    blankCharacter, blankParty, sanitizeParty, readSavedParty, rollDie,
  };
}
