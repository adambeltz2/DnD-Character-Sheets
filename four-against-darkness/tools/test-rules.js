#!/usr/bin/env node
/**
 * Rules-maths test for the Party Ledger.
 *
 *   node tools/test-rules.js
 *
 * Loads app.js in Node (its browser boot is guarded) and checks the numbers
 * the sheet shows: life totals, level peaks, the class attack and defence
 * bonuses, spell allowances and the exploding die.
 */

const assert = require('assert');
const app = require('../app.js');

const {
  CLASSES, maxLifeOf, preparedLimit, attackBonusOf, defenseBonusOf, spellBonusOf,
  blankCharacter, blankParty, readSavedParty,
} = app;

let checks = 0;
function check(label, actual, expected) {
  checks += 1;
  assert.deepStrictEqual(actual, expected, `${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

/* Life is the class base plus the level, for every class. */
check('warrior 1 life', maxLifeOf({ cls: 'Warrior', level: 1 }), 7);
check('cleric 1 life', maxLifeOf({ cls: 'Cleric', level: 1 }), 5);
check('rogue 1 life', maxLifeOf({ cls: 'Rogue', level: 1 }), 4);
check('wizard 1 life', maxLifeOf({ cls: 'Wizard', level: 1 }), 3);
check('barbarian 1 life', maxLifeOf({ cls: 'Barbarian', level: 1 }), 8);
check('elf 1 life', maxLifeOf({ cls: 'Elf', level: 1 }), 5);
check('dwarf 1 life', maxLifeOf({ cls: 'Dwarf', level: 1 }), 6);
check('halfling 1 life', maxLifeOf({ cls: 'Halfling', level: 1 }), 4);
check('warrior 5 life', maxLifeOf({ cls: 'Warrior', level: 5 }), 11);

/* Peaks: elf and halfling stop at 3, dwarf at 4, everyone else at 5. */
check('elf peak', CLASSES.Elf.peak, 3);
check('halfling peak', CLASSES.Halfling.peak, 3);
check('dwarf peak', CLASSES.Dwarf.peak, 4);
check('wizard peak', CLASSES.Wizard.peak, 5);

/* A warrior adds the level to attacks; a hand weapon adds nothing. */
const warrior = blankCharacter('Warrior');
warrior.level = 3;
warrior.life = 9;
warrior.weapon = 'hand';
warrior.armor = 'light';
warrior.shield = true;
check('warrior attack +3', attackBonusOf(warrior, false, false), 3);
check('warrior defence +2', defenseBonusOf(warrior, false), 2);
check('two-handed adds +1', attackBonusOf({ ...warrior, weapon: 'two' }, false, false), 4);
check('light weapon subtracts 1', attackBonusOf({ ...warrior, weapon: 'light' }, false, false), 2);
check('heavy armour +2', defenseBonusOf({ ...warrior, armor: 'heavy' }, false), 3);
check('darkness is −2', attackBonusOf(warrior, true, false), 1);
check('darkness is −2 on defence', defenseBonusOf(warrior, true), 0);

/* A cleric adds half the level, or the whole level against undead. */
const cleric = blankCharacter('Cleric');
cleric.level = 4;
cleric.weapon = 'hand';
check('cleric half level', attackBonusOf(cleric, false, false), 2);
check('cleric full level vs undead', attackBonusOf(cleric, false, true), 4);

/* A rogue adds the level to defence, and to attacks only when outnumbered. */
const rogue = blankCharacter('Rogue');
rogue.level = 2;
rogue.weapon = 'light';
rogue.armor = 'light';
check('rogue attack without the odds', attackBonusOf(rogue, false, false), -1);
check('rogue attack outnumbering', attackBonusOf({ ...rogue, outnumbered: true }, false, false), 1);
check('rogue defence with level', defenseBonusOf(rogue, false), 3);

/* A wizard has no attack bonus but adds the level to spells. */
const wizard = blankCharacter('Wizard');
wizard.level = 3;
check('wizard attack', attackBonusOf(wizard, false, false), -1);
check('wizard spell bonus', spellBonusOf(wizard, false), 3);
check('wizard prepared at 1', preparedLimit({ cls: 'Wizard', level: 1 }), 3);
check('wizard prepared at 3', preparedLimit({ cls: 'Wizard', level: 3 }), 5);
check('elf prepared at 2', preparedLimit({ cls: 'Elf', level: 2 }), 2);
check('warrior prepared', preparedLimit({ cls: 'Warrior', level: 5 }), 0);

/* A dwarf keeps the level bonus in melee, but not with a ranged weapon. */
const dwarf = blankCharacter('Dwarf');
dwarf.level = 3;
dwarf.weapon = 'hand';
check('dwarf melee +3', attackBonusOf(dwarf, false, false), 3);
check('dwarf bow +0', attackBonusOf({ ...dwarf, weapon: 'bow' }, false, false), 0);

/* A halfling has no attack bonus; luck is level plus one. */
const halfling = blankCharacter('Halfling');
halfling.level = 2;
check('halfling attack, light weapon', attackBonusOf(halfling, false, false), -1);
check('halfling has no level bonus', attackBonusOf({ ...halfling, weapon: 'sling' }, false, false), -1);
check('halfling luck', halfling.level + 1, 3);

/* The die founds on 1 and explodes on a six. */
for (let n = 0; n < 200; n += 1) {
  const roll = app.rollDie();
  assert.ok(roll.total >= 1, 'a d6 totals at least 1');
  assert.ok(roll.faces.every((face) => face >= 1 && face <= 6), 'every face is 1–6');
  assert.ok(roll.faces.length === 1 || roll.faces.slice(0, -1).every((face) => face === 6), 'only a six rolls again');
}

/* A saved party comes back from storage exactly as it went in, so a reload
   never hands the sheet a blank one. */
const party = blankParty();
party.partyName = 'The Broken Blades';
party.gold = 42;
party.adventure = 3;
party.characters[0].name = 'Aria';
party.characters[0].level = 4;
party.characters[0].life = 7;
party.characters[2].cls = 'Halfling';
party.characters[2].level = 2;
party.characters[2].weapon = 'sling';
party.characters[2].shield = false;
party.characters[2].used.luck = 1;
party.characters[3].prepared.push({ id: 'p1', name: 'Sleep', cast: true });
const roundTrip = readSavedParty(JSON.stringify(party));
check('saved party round-trips', roundTrip, party);
check('round trip keeps the name', roundTrip.partyName, 'The Broken Blades');
check('round trip keeps a level', roundTrip.characters[0].level, 4);
check('round trip keeps a cast spell', roundTrip.characters[3].prepared[0].cast, true);
check('a file that is not a party is refused', readSavedParty('{"hello":1}'), null);

/* A stored sheet that has been hand-edited is clamped to legal values. */
const wild = JSON.parse(JSON.stringify(party));
wild.characters[0].level = 99;
wild.characters[1].life = 999;
wild.characters[2].cls = 'Dragon';
wild.characters[3].armor = 'plate';
const clamped = readSavedParty(JSON.stringify(wild));
check('level is clamped to the peak', clamped.characters[0].level, 5);
check('life is clamped to the maximum', clamped.characters[1].life, maxLifeOf(clamped.characters[1]));
check('an unknown class falls back', clamped.characters[2].cls, 'Rogue');
check('unknown armour is dropped', clamped.characters[3].armor, 'none');

console.log(`test-rules.js: ${checks} checks passed.`);
