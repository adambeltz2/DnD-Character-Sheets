'use strict';

/* =========================================================
   Four Against Darkness — Party Ledger
   One page for four adventurers: life, gear, XP, light,
   an encounter tracker and a journal. No build step.
   Saves in this browser. Works offline.
   ========================================================= */

const STORAGE_KEY = 'four-against-darkness-v1';
const LIBRARY_KEY = 'four-against-darkness-v2-library';
const CHECKPOINT_KEY = 'four-against-darkness-v2-checkpoints';
const MONSTER_KEY = 'four-against-darkness-v2-monsters';
const FALLEN_KEY = 'four-against-darkness-v2-fallen';
const APP_VERSION = '2.0.1';
const JOURNAL_LIMIT = 200;
const LOG_LIMIT = 60;
const RESURRECTION_COST = 500;
const PARTY_LIMIT = 12;
const CHECKPOINT_LIMIT = 20;
const MONSTER_LIMIT = 24;
const FALLEN_LIMIT = 40;
const UNDO_LIMIT = 40;
const SHARE_LIMIT = 8000; // the whole link, in characters: servers, proxies and chat apps cut at about 8 KB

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

/* The library holds every saved party; `state` is the one on the sheet. */
let library = loadLibrary();
let state = activeParty();
let monsters = loadList(MONSTER_KEY, sanitizeMonster, MONSTER_LIMIT);
let fallen = loadList(FALLEN_KEY, sanitizeFallen, FALLEN_LIMIT);

let undoStack = [];
let lastRememberAt = 0;
let panel = null;             // 'parties' or 'history' while a panel is open
let pausedByOtherTab = false; // another tab wrote a different party
let saveFailed = false;
let printOne = null;          // index of the card printed on its own
let printPocket = false;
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
    id: uid(),
    partyName: 'The Four',
    gold: 0,
    adventure: 1,
    xp: { rolls: 0, minions: 0, minion: false },
    run: { rooms: 0, cleared: 0, wander: 0 },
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
  state.journal.unshift({ at: Date.now(), kind, text, adventure: state.adventure });
  state.journal = state.journal.slice(0, JOURNAL_LIMIT);
}

/* ------------------------------- save ------------------------------- */

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 250);
}

/* The whole library is written at once, so every party keeps its own copy and
 * a second campaign can never overwrite the first. */
function saveNow() {
  if (pausedByOtherTab) return;
  try {
    const item = library.items.find((entry) => entry.id === library.activeId);
    if (item) {
      state.id = item.id;
      item.party = state;
      item.name = state.partyName.trim() || 'Untitled party';
      item.updatedAt = Date.now();
    }
    localStorage.setItem(LIBRARY_KEY, JSON.stringify(library));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    saveFailed = false;
    lastSaved = Date.now();
  } catch (error) {
    const firstFailure = !saveFailed;
    saveFailed = true;
    if (firstFailure) {
      // Draw the warning banner at once, not on the next redraw.
      render();
      return;
    }
  }
  updateSaveBadge();
}

function updateSaveBadge() {
  const badge = document.getElementById('save-state');
  if (!badge) return;
  if (saveFailed) {
    badge.textContent = 'Not saved — storage is full or blocked';
    badge.classList.add('is-warning');
    return;
  }
  if (pausedByOtherTab) {
    badge.textContent = 'Not saving — another tab saved';
    badge.classList.add('is-warning');
    return;
  }
  badge.classList.remove('is-warning');
  badge.textContent = lastSaved ? `Saved ${fmtTime(lastSaved)}` : 'Saved';
}

/* ------------------------------- library ------------------------------- */

function emptyLibrary() {
  const party = blankParty();
  return { activeId: party.id, items: [{ id: party.id, name: party.partyName, updatedAt: Date.now(), party }] };
}

/* The library is read on every load, and the old single-party key is turned
 * into a library the first time this version opens. */
function loadLibrary() {
  try {
    const raw = localStorage.getItem(LIBRARY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const items = (Array.isArray(parsed.items) ? parsed.items : [])
        .filter((entry) => entry && entry.party)
        .slice(0, PARTY_LIMIT)
        .map((entry) => {
          const party = sanitizeParty(entry.party);
          return {
            id: typeof entry.id === 'string' && entry.id ? entry.id : party.id,
            name: typeof entry.name === 'string' && entry.name.trim() ? entry.name.slice(0, 40) : party.partyName,
            updatedAt: Number(entry.updatedAt) || Date.now(),
            party,
          };
        });
      if (items.length) {
        const activeId = items.some((entry) => entry.id === parsed.activeId) ? parsed.activeId : items[0].id;
        return { activeId, items };
      }
    }
  } catch (error) { /* a broken store falls through to a new party */ }
  try {
    const oldRaw = localStorage.getItem(STORAGE_KEY);
    const old = oldRaw ? readSavedParty(oldRaw) : null;
    if (old) {
      return { activeId: old.id, items: [{ id: old.id, name: old.partyName, updatedAt: Date.now(), party: old }] };
    }
  } catch (error) { /* the older key is a bonus, not a requirement */ }
  return emptyLibrary();
}

function activeParty() {
  const item = library ? library.items.find((entry) => entry.id === library.activeId) : null;
  if (item) {
    item.party.id = item.id;
    return item.party;
  }
  return blankParty();
}

function switchParty(id) {
  const item = library.items.find((entry) => entry.id === id);
  if (!item) return 'That party is gone.';
  if (id === library.activeId) { panel = null; return ''; }
  takeCheckpoint('Before switching party');
  saveNow();
  library.activeId = item.id;
  state = item.party;
  state.id = item.id;
  undoStack = [];
  panel = null;
  return `${item.name} is on the sheet.`;
}

function newPartyInLibrary() {
  if (library.items.length >= PARTY_LIMIT) return `The library holds ${PARTY_LIMIT} parties. Delete one first.`;
  if (!confirm('Start a new party? It joins your library and opens on the sheet. The party on the sheet is kept.')) return '';
  takeCheckpoint('Before a new party');
  saveNow();
  const party = blankParty();
  library.items.push({ id: party.id, name: party.partyName, updatedAt: Date.now(), party });
  library.activeId = party.id;
  state = party;
  undoStack = [];
  draftNote = '';
  panel = null;
  return 'A new party. The old one is in Parties.';
}

function deleteParty(id) {
  if (library.items.length <= 1) return 'Keep at least one party.';
  const item = library.items.find((entry) => entry.id === id);
  if (!item) return 'That party is gone.';
  if (!confirm(`Delete ${item.name}? Export it first if you want a copy.`)) return '';
  takeCheckpoint('Before deleting a party');
  library.items = library.items.filter((entry) => entry.id !== id);
  if (id === library.activeId) {
    library.activeId = library.items[0].id;
    state = library.items[0].party;
    state.id = library.activeId;
    undoStack = [];
  }
  return 'Party deleted.';
}

/* ------------------------------- undo ------------------------------- */

function snapshotOf(party) {
  return JSON.stringify(party);
}

/* A burst of typing is one step: the first keystroke remembers the sheet as it
 * was, and the rest of the burst is undone with it. */
function remember(force) {
  const now = Date.now();
  if (!force && now - lastRememberAt < 900) return;
  const snapshot = snapshotOf(state);
  if (undoStack.length && undoStack[undoStack.length - 1] === snapshot) return;
  undoStack.push(snapshot);
  if (undoStack.length > UNDO_LIMIT) undoStack.shift();
  lastRememberAt = now;
}

function undoLast() {
  if (!undoStack.length) return 'Nothing to undo yet.';
  const previous = undoStack.pop();
  const log = state.log;
  const id = state.id;
  state = sanitizeParty(JSON.parse(previous));
  state.id = id;
  state.log = log;
  return 'Undone.';
}

/* --------------------------- restore points --------------------------- */

function loadCheckpoints() {
  try {
    const raw = localStorage.getItem(CHECKPOINT_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return (Array.isArray(parsed) ? parsed : [])
      .filter((entry) => entry && entry.party)
      .slice(0, CHECKPOINT_LIMIT)
      .map((entry) => ({
        id: typeof entry.id === 'string' ? entry.id : uid(),
        at: Number(entry.at) || Date.now(),
        label: String(entry.label || 'Restore point').slice(0, 60),
        party: entry.party,
      }));
  } catch (error) {
    return [];
  }
}

function takeCheckpoint(label) {
  try {
    const entry = { id: uid(), at: Date.now(), label, party: sanitizeParty(state) };
    const next = [entry, ...loadCheckpoints().filter((old) => old.id !== entry.id)].slice(0, CHECKPOINT_LIMIT);
    localStorage.setItem(CHECKPOINT_KEY, JSON.stringify(next));
  } catch (error) { /* a full store must not block the action itself */ }
}

function restoreCheckpoint(id) {
  const entry = loadCheckpoints().find((row) => row.id === id);
  if (!entry) return 'That restore point is gone.';
  takeCheckpoint('Before a restore');
  const log = state.log;
  const activeId = library.activeId;
  state = sanitizeParty(entry.party);
  state.id = activeId;
  state.log = log;
  undoStack = [];
  panel = null;
  return 'Restored. The roll log you had is kept.';
}

/* --------------------------- other tabs --------------------------- */

/* A second tab keeps its own copy, so a tab that falls behind stops writing
 * rather than quietly overwriting the other one. */
function watchOtherTabs() {
  window.addEventListener('storage', (event) => {
    if (event.key !== LIBRARY_KEY || !event.newValue || pausedByOtherTab) return;
    let other = null;
    try {
      const parsed = JSON.parse(event.newValue);
      const item = (parsed.items || []).find((entry) => entry.id === parsed.activeId);
      other = item ? item.party : null;
    } catch (error) {
      return;
    }
    if (!other) return;
    if (JSON.stringify(other) === JSON.stringify(state)) return;
    pausedByOtherTab = true;
    render();
    toast('Another tab saved a different party. This tab stopped saving.');
  });
}

function loadOtherTab() {
  const fresh = loadLibrary();
  const item = fresh.items.find((entry) => entry.id === fresh.activeId);
  if (!item) return 'Nothing to load.';
  takeCheckpoint('Before loading another tab');
  library = fresh;
  state = item.party;
  state.id = item.id;
  pausedByOtherTab = false;
  undoStack = [];
  return 'Loaded the version the other tab saved.';
}

/* --------------------------- saved lists --------------------------- */

function loadList(key, sanitize, limit) {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return (Array.isArray(parsed) ? parsed : []).map(sanitize).filter(Boolean).slice(0, limit);
  } catch (error) {
    return [];
  }
}

function saveList(key, list) {
  try {
    localStorage.setItem(key, JSON.stringify(list));
  } catch (error) { /* the sheet still works with no store */ }
}

function sanitizeMonster(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 60) : '';
  if (!name) return null;
  return {
    id: typeof raw.id === 'string' ? raw.id : uid(),
    name,
    level: clampWhole(raw.level, 1, 12, 3),
    life: clampWhole(raw.life, 1, 99, 1),
    undead: Boolean(raw.undead),
  };
}

function sanitizeFallen(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 40) : '';
  if (!name) return null;
  return {
    id: typeof raw.id === 'string' ? raw.id : uid(),
    name,
    cls: CLASSES[raw.cls] ? raw.cls : 'Adventurer',
    level: clampWhole(raw.level, 1, 5, 1),
    adventure: clampWhole(raw.adventure, 1, 999, 1),
    at: Number(raw.at) || Date.now(),
  };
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
  takeCheckpoint(`Before adventure ${state.adventure + 1}`);
  state.adventure += 1;
  state.run = { rooms: 0, cleared: 0, wander: 0 };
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

/* ------------------------------- the run ------------------------------- */

function nextRoom() {
  state.run.rooms += 1;
  pushLog(`Room ${state.run.rooms}.`);
  return `Room ${state.run.rooms}.`;
}

function roomCleared() {
  state.run.cleared += 1;
  pushJournal('run', `Room ${state.run.rooms || 1} cleared. Rooms cleared: ${state.run.cleared}.`);
  return `Rooms cleared: ${state.run.cleared}.`;
}

/* The wandering-monster table is printed in the book, so this rolls the die
 * and stops there. */
function wanderCheck() {
  state.run.wander += 1;
  const face = plainDie();
  pushLog(`Wandering check ${state.run.wander}: d6 [${face}].`);
  return `Wandering check: ${face}. Read the book for what arrives.`;
}

/* ------------------------------- experience ------------------------------- */

function nextMinionCount(count) {
  const next = (clampWhole(count, 0, 9, 0) + 1) % 10;
  return { count: next, earned: next === 0 };
}

function minionFound() {
  const next = nextMinionCount(state.xp.minions);
  state.xp.minions = next.count;
  if (!next.earned) return `Minion encounters: ${state.xp.minions} of 10.`;
  state.xp.rolls = clamp(state.xp.rolls + 1, 0, 9);
  pushJournal('xp', 'Tenth minion encounter: an XP roll is earned.');
  pushLog('Ten minion encounters: one XP roll earned.');
  return 'Ten minion encounters: one XP roll earned.';
}

function minionLess() {
  state.xp.minions = (state.xp.minions + 9) % 10;
  return `Minion encounters: ${state.xp.minions} of 10.`;
}

/* --------------------------- saved monsters --------------------------- */

function saveMonster() {
  const enc = state.encounter;
  const name = enc.name.trim();
  if (!name) return 'Name the monster first.';
  const entry = {
    id: uid(),
    name: name.slice(0, 60),
    level: encounterLevel(),
    life: Math.max(1, enc.life),
    undead: enc.undead,
  };
  const existing = monsters.findIndex((row) => row.name.toLowerCase() === entry.name.toLowerCase());
  if (existing >= 0) {
    entry.id = monsters[existing].id;
    monsters[existing] = entry;
  } else {
    monsters.unshift(entry);
  }
  monsters = monsters.slice(0, MONSTER_LIMIT);
  saveList(MONSTER_KEY, monsters);
  return `${entry.name} is kept with its level and life.`;
}

function loadMonster(id) {
  const entry = monsters.find((row) => row.id === id);
  if (!entry) return 'Save a monster first.';
  state.encounter = { name: entry.name, level: entry.level, life: entry.life, undead: entry.undead };
  pushLog(`${entry.name} takes the field.`);
  return `${entry.name}: level ${entry.level}, ${entry.life} life.`;
}

function deleteMonster(id) {
  const entry = monsters.find((row) => row.id === id);
  if (!entry) return 'Save a monster first.';
  monsters = monsters.filter((row) => row.id !== id);
  saveList(MONSTER_KEY, monsters);
  return `${entry.name} is gone from the list.`;
}

/* ------------------------------- deaths ------------------------------- */

function layToRest(ch, index) {
  const name = nameOf(ch);
  if (!confirm(`Lay ${name} to rest? The card is cleared for a new adventurer and the name joins the Fallen list.`)) return '';
  takeCheckpoint('Before a death');
  fallen.unshift({
    id: uid(),
    name: ch.name.trim() || `The ${ch.cls.toLowerCase()}`,
    cls: ch.cls,
    level: ch.level,
    adventure: state.adventure,
    at: Date.now(),
  });
  fallen = fallen.slice(0, FALLEN_LIMIT);
  saveList(FALLEN_KEY, fallen);
  pushJournal('death', `${name} of the ${ch.cls} (level ${ch.level}) is laid to rest in adventure ${state.adventure}.`);
  state.characters[index] = blankCharacter(ch.cls);
  return `${name} joins the Fallen. A new ${ch.cls.toLowerCase()} can take the card.`;
}

/* ------------------------------- share ------------------------------- */

function encodeShare(party) {
  const bytes = new TextEncoder().encode(JSON.stringify(party));
  let binary = '';
  for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeShare(text) {
  const plain = String(text || '').replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(plain + '='.repeat((4 - (plain.length % 4)) % 4));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return JSON.parse(new TextDecoder().decode(bytes));
}

/* A link is only good if it survives the trip: past about 8,000 characters
 * servers, proxies and chat apps shorten or refuse it. The journal is what
 * makes a party grow, so a long campaign is sent as a file instead. */
function shareLink() {
  const encoded = encodeShare(state);
  const link = `${location.origin}${location.pathname}#party=${encoded}`;
  if (link.length > SHARE_LIMIT) {
    return `Too big for a link: ${link.length} characters, and a safe link is under ${SHARE_LIMIT}. Export the party instead.`;
  }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(link)
      .then(() => toast('Link copied. Opening it loads this party.'))
      .catch(() => { location.hash = `party=${encoded}`; toast('Copy the link from the address bar.'); });
    return 'Link copied to the clipboard.';
  }
  location.hash = `party=${encoded}`;
  return 'Copy the link from the address bar.';
}

function readShareLink() {
  const match = /(?:^#|&)party=([A-Za-z0-9\-_]+)/.exec(location.hash || '');
  if (!match) return;
  let incoming = null;
  try {
    incoming = decodeShare(match[1]);
  } catch (error) {
    incoming = null;
  }
  if (!incoming || !Array.isArray(incoming.characters) || !incoming.characters.length) {
    toast('That link does not hold a party.');
    history.replaceState(null, '', location.pathname + location.search);
    return;
  }
  const name = typeof incoming.partyName === 'string' && incoming.partyName.trim() ? incoming.partyName.trim() : 'a party';
  if (!confirm(`Open ${name} from the link? It joins your library and opens on the sheet.`)) {
    history.replaceState(null, '', location.pathname + location.search);
    return;
  }
  takeCheckpoint('Before a shared link');
  saveNow();
  const party = sanitizeParty(incoming);
  party.id = uid();
  if (library.items.length >= PARTY_LIMIT) library.items = library.items.slice(0, PARTY_LIMIT - 1);
  library.items.push({ id: party.id, name: party.partyName, updatedAt: Date.now(), party });
  library.activeId = party.id;
  state = party;
  undoStack = [];
  history.replaceState(null, '', location.pathname + location.search);
  scheduleSave();
  render();
  toast(`${name} is on the sheet.`);
}

/* ------------------------------- printing ------------------------------- */

function printCharacter(index, pocket) {
  printOne = index;
  printPocket = Boolean(pocket);
  document.body.classList.add('print-one');
  document.body.classList.toggle('print-pocket', printPocket);
  render();
  window.print();
}

function endPrintOne() {
  if (printOne === null) return;
  printOne = null;
  printPocket = false;
  document.body.classList.remove('print-one', 'print-pocket');
  render();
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
  <article class="card char ${down ? 'is-down' : ''}${printOne === index ? ' is-focus' : ''}" data-card="${index}">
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
      <button class="btn small ghost no-print" data-action="lay-rest" data-i="${index}">Lay to rest</button>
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
      <button class="btn small ghost" data-action="print-one" data-i="${index}">Print this card</button>
      <button class="btn small ghost" data-action="print-pocket" data-i="${index}">Pocket card</button>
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
  const rows = [];
  let adventure = null;
  state.journal.forEach((entry) => {
    if (entry.adventure !== adventure) {
      adventure = entry.adventure;
      rows.push(`<li class="journal-sep">Adventure ${adventure}</li>`);
    }
    rows.push(`<li><time>${fmtTime(entry.at)}</time><span>${esc(entry.text)}</span></li>`);
  });
  return `<ol class="journal">${rows.join('')}</ol>`;
}

function fallenHtml() {
  if (!fallen.length) return '';
  return `
    <div class="fallen">
      <h3>Fallen</h3>
      <ul>${fallen.map((row) => `<li>${esc(row.name)} — ${esc(row.cls)} ${row.level}, adventure ${row.adventure}</li>`).join('')}</ul>
    </div>`;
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
      <span class="save-state${saveFailed || pausedByOtherTab ? ' is-warning' : ''}" id="save-state" aria-live="polite">Saved</span>
      <button class="btn small" data-action="undo">Undo</button>
      <button class="btn small" data-action="parties">Parties</button>
      <button class="btn small" data-action="history">History</button>
      <button class="btn small" data-action="share">Share</button>
      <button class="btn small" data-action="new-adventure">New adventure</button>
      <button class="btn small" data-action="export">Export</button>
      <button class="btn small" data-action="import">Import</button>
      <button class="btn small" data-action="print">Print</button>
      <button class="btn small ghost" data-action="new-party">New party</button>
      <input type="file" id="import-file" accept="application/json,.json" hidden>
    </div>
  </header>
  ${banner()}`;
}

function banner() {
  if (pausedByOtherTab) {
    return `
    <div class="banner no-print" role="status">
      <p>Another tab saved a different party. This tab stopped saving so it cannot overwrite it.</p>
      <div class="actions">
        <button class="btn small primary" data-action="tab-load">Load the other version</button>
        <button class="btn small" data-action="tab-keep">Keep this tab</button>
      </div>
    </div>`;
  }
  if (saveFailed) {
    return `
    <div class="banner is-warning no-print" role="status">
      <p>This browser will not save the sheet: storage is full or blocked. Export a copy before you close the page.</p>
      <div class="actions"><button class="btn small" data-action="export">Export</button></div>
    </div>`;
  }
  return '';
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
    ${monsterBar()}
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

function monsterBar() {
  if (!monsters.length) {
    return `
    <div class="monster-bar no-print">
      <button class="btn small" data-action="monster-save">Save this monster</button>
      <span class="hint-inline">Keep a boss or a minion group, then load it in one click next time.</span>
    </div>`;
  }
  return `
    <div class="monster-bar no-print">
      <select id="monster-pick" aria-label="Saved monsters">
        ${monsters.map((row) => `<option value="${row.id}">${esc(row.name)} — level ${row.level}, ${row.life} life</option>`).join('')}
      </select>
      <button class="btn small" data-action="monster-load">Load</button>
      <button class="btn small" data-action="monster-save">Save this monster</button>
      <button class="btn small ghost" data-action="monster-delete">Delete</button>
    </div>`;
}

function journalCard() {
  return `
  <section class="card" id="journal">
    <h2>Journal</h2>
    <div class="note-add no-print">
      <input type="text" id="note-input" value="${esc(draftNote)}" placeholder="What happened?" data-input="note" aria-label="Journal entry">
      <button class="btn" data-action="note">Add</button>
    </div>
    ${journalList()}
    ${fallenHtml()}
    <div class="actions no-print">
      <button class="btn ghost small" data-action="journal-export">Export journal</button>
      <button class="btn ghost small" data-action="journal-clear">Clear journal</button>
    </div>
  </section>`;
}

function runCard() {
  return `
  <section class="card" id="run">
    <h2>The run</h2>
    <div class="run-row">
      <div class="stat room-stat"><span>Room</span><b>${state.run.rooms}</b></div>
      <button class="btn small no-print" data-action="room-next">Next room</button>
      <button class="btn small no-print" data-action="room-clear">Room cleared</button>
    </div>
    <p class="run-line">Rooms cleared <b>${state.run.cleared}</b> · wandering checks <b>${state.run.wander}</b></p>
    <div class="actions no-print">
      <button class="btn" data-action="wander-check">Wandering check</button>
    </div>
    <p class="hint">Spend a turn in the Light card as you cross a room. The check rolls the d6 and stops there: the monster table stays in the book.</p>
  </section>`;
}

function footer() {
  return `
  <footer class="footer">
    <p>Party Ledger v${APP_VERSION} · A fan-made table aid. Four Against Darkness is a game by Andrea Sfiligoi, published by Ganesha Games. This page is not affiliated with them.</p>
    <p>Saved in this browser only. Export a copy to move it.</p>
  </footer>`;
}

function panelHtml() {
  if (!panel) return '';
  const title = panel === 'parties' ? 'Saved parties' : 'Restore points';
  return `
  <div class="panel-wrap no-print" role="dialog" aria-modal="true" aria-label="${title}">
    <div class="panel">
      <div class="panel-head">
        <h2>${title}</h2>
        <button class="icon" data-action="panel-close" aria-label="Close">×</button>
      </div>
      ${panel === 'parties' ? partiesList() : checkpointsList()}
    </div>
  </div>`;
}

function partiesList() {
  return `
    <ul class="party-list">
      ${library.items.map((item) => `
        <li class="${item.id === library.activeId ? 'is-active' : ''}">
          <span class="party-line">
            <b>${esc(item.name)}</b>
            <small>Adventure ${item.party.adventure} · ${item.party.characters.filter((ch) => ch.life > 0).length} standing · saved ${fmtTime(item.updatedAt)}</small>
          </span>
          <button class="btn small" data-action="party-switch" data-party="${item.id}" ${item.id === library.activeId ? 'disabled' : ''}>Open</button>
          <button class="btn small ghost" data-action="party-delete" data-party="${item.id}" ${library.items.length <= 1 ? 'disabled' : ''}>Delete</button>
        </li>`).join('')}
    </ul>
    <p class="hint">${library.items.length} of ${PARTY_LIMIT} parties. Each one keeps its own gold, adventure, journal and four adventurers.</p>
    <div class="actions">
      <button class="btn primary" data-action="party-new">New party</button>
    </div>`;
}

function checkpointsList() {
  const list = loadCheckpoints();
  if (!list.length) {
    return '<p class="empty">No restore points yet. One is taken before a new party, an import, a restore, a death, a party switch and a new adventure.</p>';
  }
  return `
    <ul class="party-list">
      ${list.map((entry) => `
        <li>
          <span class="party-line">
            <b>${esc(entry.party.partyName || 'Untitled party')}</b>
            <small>${esc(entry.label)} · ${fmtTime(entry.at)} · adventure ${entry.party.adventure}</small>
          </span>
          <button class="btn small" data-action="checkpoint-restore" data-checkpoint="${entry.id}">Restore</button>
        </li>`).join('')}
    </ul>
    <p class="hint">The last ${CHECKPOINT_LIMIT} restore points are kept. Restoring keeps the roll log you have.</p>`;
}

function render() {
  const app = document.getElementById('app');
  app.innerHTML = `
    ${topbar()}
    <main class="wrap">
      <section class="section">
        <div class="section-head">
          <h2>Party</h2>
          <div class="party-tools no-print">
            <div class="xp-pool">
              <span>XP rolls</span>
              <button class="mini" data-action="xp-minus" aria-label="Spend one XP roll">−</button>
              <b data-xp>${state.xp.rolls}</b>
              <button class="mini" data-action="xp-plus" aria-label="Earn one XP roll">+</button>
              <label class="check"><input type="checkbox" data-change="minionXp" ${state.xp.minion ? 'checked' : ''}> minion (−1)</label>
            </div>
            <div class="xp-pool minion-pool">
              <span>Minion encounters</span>
              <button class="mini" data-action="minion-less" aria-label="One fewer minion encounter">−</button>
              <b>${state.xp.minions}</b>
              <span>/ 10</span>
              <button class="mini" data-action="minion-more" aria-label="One more minion encounter">+</button>
            </div>
          </div>
        </div>
        <p class="hint">Earn an XP roll for each boss, quest, or ten minion encounters. Keys: t spends a turn, a sends the party in, w checks for wandering monsters, r opens the next room.</p>
        <div class="party-grid">
          ${state.characters.map((ch, index) => charCard(ch, index)).join('')}
        </div>
      </section>
      <div class="two-col">
        ${encounterCard()}
        ${diceCard()}
      </div>
      <div class="two-col">
        ${runCard()}
        ${lightCard()}
      </div>
      ${journalCard()}
    </main>
    ${footer()}
    ${panelHtml()}`;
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

/* Actions that change the sheet remember it first, so Undo has a step to
 * go back to. Panels, printing and a plain roll of the dice do not. */
const MUTATING_ACTIONS = new Set([
  'life', 'life-minus', 'life-plus', 'level-up', 'level-down', 'xp', 'attack', 'defend', 'spell-roll',
  'heal', 'resurrect', 'counter', 'prepare', 'cast', 'unprepare', 'party-attacks', 'monster-attacks',
  'enc-clear', 'xp-plus', 'xp-minus', 'roll-d6', 'roll-2d6', 'roll-3d6', 'light-add', 'light-spend',
  'light-remove', 'note', 'journal-clear', 'new-adventure', 'monster-save', 'monster-load', 'monster-delete',
  'lay-rest', 'room-next', 'room-clear', 'wander-check', 'minion-more', 'minion-less', 'party-new',
  'party-switch', 'party-delete', 'checkpoint-restore', 'tab-keep', 'tab-load',
]);

const CHANGE_KEYS = new Set([
  'cls', 'armor', 'shield', 'weapon', 'life', 'atkExtra', 'defExtra', 'outnumbered', 'rage', 'gold',
  'dark', 'minionXp', 'undead', 'encLevel', 'encLife', 'turn',
]);

function onClick(event) {
  const btn = event.target.closest('[data-action]');
  if (!btn) return;
  const action = btn.dataset.action;
  const index = btn.dataset.i !== undefined ? Number(btn.dataset.i) : -1;
  const ch = index >= 0 ? state.characters[index] : null;
  let message = '';

  if (MUTATING_ACTIONS.has(action)) remember(true);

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
    case 'journal-export': message = exportJournal(); break;
    case 'new-adventure': newAdventure(); break;
    case 'undo': message = undoLast(); break;
    case 'parties': panel = 'parties'; break;
    case 'history': panel = 'history'; break;
    case 'panel-close': panel = null; break;
    case 'party-switch': message = switchParty(btn.dataset.party); break;
    case 'party-new': message = newPartyInLibrary(); break;
    case 'party-delete': message = deleteParty(btn.dataset.party); break;
    case 'checkpoint-restore': message = restoreCheckpoint(btn.dataset.checkpoint); break;
    case 'tab-load': message = loadOtherTab(); break;
    case 'tab-keep': pausedByOtherTab = false; message = 'This tab saves again.'; break;
    case 'room-next': message = nextRoom(); break;
    case 'room-clear': message = roomCleared(); break;
    case 'wander-check': message = wanderCheck(); break;
    case 'minion-more': message = minionFound(); break;
    case 'minion-less': message = minionLess(); break;
    case 'monster-save': message = saveMonster(); break;
    case 'monster-load': {
      const pick = document.getElementById('monster-pick');
      message = pick ? loadMonster(pick.value) : 'Save a monster first.';
      break;
    }
    case 'monster-delete': {
      const pick = document.getElementById('monster-pick');
      message = pick ? deleteMonster(pick.value) : 'Save a monster first.';
      break;
    }
    case 'lay-rest': message = layToRest(ch, index); break;
    case 'print-one': printCharacter(index, false); break;
    case 'print-pocket': printCharacter(index, true); break;
    case 'new-party': message = newPartyInLibrary(); break;
    case 'export': exportJson(); message = 'Party exported.'; break;
    case 'import': {
      const input = document.getElementById('import-file');
      if (input) input.click();
      break;
    }
    case 'share': message = shareLink(); break;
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

  if (CHANGE_KEYS.has(target.dataset.change)) remember(true);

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
  if (['name', 'notes', 'partyName', 'encName', 'lightLabel'].includes(target.dataset.input)) remember();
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

function downloadBlob(name, blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportJson() {
  const data = { app: 'four-against-darkness', version: APP_VERSION, exportedAt: new Date().toISOString(), party: state };
  downloadBlob(`four-against-darkness-${dateStamp()}.json`, new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
}

/* The journal leaves as plain Markdown, one heading per adventure, because a
 * text file outlives a browser. */
function exportJournal() {
  if (!state.journal.length) return 'The journal is empty.';
  const lines = [`# ${state.partyName.trim() || 'The party'} — journal`, ''];
  let adventure = null;
  [...state.journal].reverse().forEach((entry) => {
    if (entry.adventure !== adventure) {
      adventure = entry.adventure;
      lines.push('', `## Adventure ${adventure}`, '');
    }
    const date = new Date(entry.at);
    const stamp = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')} ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    lines.push(`- ${stamp} — ${entry.text}`);
  });
  downloadBlob(`four-against-darkness-journal-${dateStamp()}.md`, new Blob([`${lines.join('\n')}\n`], { type: 'text/markdown' }));
  return 'Journal exported.';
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
      takeCheckpoint('Before an import');
      state = sanitizeParty(incoming);
      state.id = library.activeId;
      undoStack = [];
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
  const run = source.run && typeof source.run === 'object' ? source.run : {};
  const adventure = clampWhole(source.adventure, 1, 999, 1);
  const party = {
    id: typeof source.id === 'string' && source.id ? source.id : base.id,
    partyName: typeof source.partyName === 'string' ? source.partyName.slice(0, 40) : base.partyName,
    gold: clampWhole(source.gold, 0, 999999, 0),
    adventure,
    xp: { rolls: clampWhole(xp.rolls, 0, 9, 0), minions: clampWhole(xp.minions, 0, 9, 0), minion: Boolean(xp.minion) },
    run: {
      rooms: clampWhole(run.rooms, 0, 999, 0),
      cleared: clampWhole(run.cleared, 0, 999, 0),
      wander: clampWhole(run.wander, 0, 999, 0),
    },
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
        .map((entry) => ({
          at: Number(entry.at) || Date.now(),
          kind: String(entry.kind || 'note'),
          text: entry.text.slice(0, 300),
          adventure: clampWhole(entry.adventure, 1, 999, adventure),
        }))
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

const KEY_ACTIONS = { t: 'light-spend', a: 'party-attacks', w: 'wander-check', r: 'room-next', u: 'undo' };

function pressAction(action) {
  const btn = document.querySelector(`[data-action="${action}"]`);
  if (btn && !btn.disabled) btn.click();
}

/* Keys stay out of the way while a field has focus, and a letter never types
 * into the sheet behind a panel. */
function onKey(event) {
  const tag = (event.target.tagName || '').toLowerCase();
  const typing = tag === 'input' || tag === 'select' || tag === 'textarea' || event.target.isContentEditable;
  if (event.metaKey || event.ctrlKey) {
    if (!typing && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      pressAction('undo');
    }
    return;
  }
  if (typing || event.altKey || panel) return;
  const key = event.key.toLowerCase();
  if (key === 'n') {
    const input = document.getElementById('note-input');
    if (input) {
      event.preventDefault();
      input.focus();
    }
    return;
  }
  if (KEY_ACTIONS[key]) {
    event.preventDefault();
    pressAction(KEY_ACTIONS[key]);
  }
}

function boot() {
  const app = document.getElementById('app');
  app.addEventListener('click', onClick);
  app.addEventListener('change', onChange);
  app.addEventListener('input', onInput);
  document.addEventListener('keydown', onKey);
  window.addEventListener('afterprint', endPrintOne);
  watchOtherTabs();
  render();
  saveNow();
  readShareLink();
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  boot();
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    CLASSES, WEAPONS, ARMORS, SPELLS,
    maxLifeOf, preparedLimit, classAttackOf, attackBonusOf, defenseBonusOf, spellBonusOf,
    blankCharacter, blankParty, sanitizeParty, readSavedParty, rollDie,
    sanitizeMonster, sanitizeFallen, encodeShare, decodeShare, nextMinionCount,
    APP_VERSION, JOURNAL_LIMIT, PARTY_LIMIT, SHARE_LIMIT,
  };
}
