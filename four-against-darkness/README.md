# Four Against Darkness — Party Ledger

A one-page party sheet for **Four Against Darkness**, the solo dungeon game by
Andrea Sfiligoi. Four adventurers, their life, gear, XP, light and a session
journal on a single page — plain HTML, CSS and JavaScript, with no build step,
no dependencies and no server.

This is a fan-made table aid. It does not replace the rulebook and it does not
print the game's tables. Four Against Darkness is published by Ganesha Games;
this page is not affiliated with them.

![The party ledger](preview.png)

## Files

| File | What it is |
| --- | --- |
| `index.html` | The page shell. Open this. |
| `styles.css` | All styling, screen and print. |
| `app.js` | State, rules maths, rendering, events, autosave. |
| `manifest.webmanifest` | Name, icons and standalone window for installing. |
| `sw.js` | Service worker: network-first caching, so the sheet opens offline. |
| `icons/` | The two app icons, drawn by `tools/make-icons.js`. |
| `tools/make-icons.js` | Icon generator. `node tools/make-icons.js`, no dependencies. |
| `tools/test-rules.js` | Rules-maths and saved-party test. `node tools/test-rules.js`. |
| `samples/party-sample.json` | A worked party of four. **Import** it to see the sheet filled in. |

## Running it

Double-click `index.html`, or serve the folder:

```
python3 -m http.server 8000
```

Then open http://localhost:8000. On GitHub Pages the folder is published as
`/four-against-darkness/`.

**Import** `samples/party-sample.json` for a worked party: four adventurers at
levels 1–2, gold, a prepared spell list, an encounter and a few journal lines.

## What the sheet keeps

**Four character cards.** Each has a name, a class, a level and a life total.
The four core classes are there — Warrior, Cleric, Rogue and Wizard — and so
are the four race-classes the same book prints: Barbarian, Elf, Dwarf and
Halfling. The sheet works out the numbers the rules give:

| | Life | Peak level | Attack roll |
| --- | --- | --- | --- |
| Warrior | 6 + level | 5 | + level |
| Cleric | 4 + level | 5 | + half level, full level vs undead |
| Rogue | 3 + level | 5 | + level only against an outnumbered minion |
| Wizard | 2 + level | 5 | none (spells add the level) |
| Barbarian | 7 + level | 5 | + level |
| Elf | 4 + level | 3 | + level |
| Dwarf | 5 + level | 4 | + level in melee, not with a ranged weapon |
| Halfling | 3 + level | 3 | none |

**Gear changes the dice.** Light armour adds 1 to defence, heavy armour 2, a
shield 1. A light hand weapon takes 1 from attack, a two-handed weapon adds 1.
A rogue adds its level to defence. A class that cannot wear an item finds it
disabled in the picker. Two small boxes hold any other bonus a magic item or a
spell gives, and **In the dark** takes 2 off attack and defence for the whole
party.

**Life, gear and levels.** Life is a row of pips: click a pip to set the total,
or use − and +. A character at 0 life is marked **Down** and offers the temple's
resurrection for 500 gp (roll the character's level or under). Class resources
are counted: a cleric's healing (three a game, `d6 + level`) and blessing
(three an adventure) have pips and a **Heal self** button, a barbarian has one
rage, a halfling has luck points equal to level + 1. A wizard prepares two
spells plus one per level, an elf one per level, from the six basic spells;
each prepared spell is cast once, and a new adventure readies them again.

**XP.** Earn an XP roll for each boss, quest, or ten minion encounters. The
counter in the party bar holds the rolls you have earned, and **XP roll** on a
character rolls a d6: higher than the current level raises it by one, and the
minion roll takes 1 off. A class stops at its peak.

**Encounter.** Name the monster, its level and its life. Level is the target
for every attack and defence roll. **Party attacks** rolls one die for each
character still standing and takes one life from the monster for each hit — a
group of five goblins is 5 life, a boss is its wounds. **Monsters attack**
rolls defence for each character and takes one life from each who fails. A
ticked **Undead** box gives the cleric its full level.

**Light.** A torch or lantern carries a number of turns you set (6 by default).
**Spend a turn** takes one off the first source, and when the last one burns out
the sheet switches itself to the dark, at −2.

**Journal and roll log.** The journal keeps what happened, with the time:
damage, healing, level-ups, casts, defeated monsters, light going out, and any
note you add. The dice card keeps the last 60 rolls, each with its die faces and
its total. **2d6** is a plain roll for gold and loot; a single d6 and 3d6
explode on a six.

**Print** gives a paper sheet: white background, no buttons, pips you can tick
with a pencil, and the journal on its own page.

## Saving, backup and offline

- Everything autosaves to this browser's localStorage (key
  `four-against-darkness-v1`), so it survives closing the tab but not clearing
  site data or switching browsers.
- **Export** writes the whole party as JSON, named
  `four-against-darkness-YYYY-MM-DD.json`. **Import** replaces the party after
  asking, and refuses a file that is not a party.
- **New adventure** clears the per-adventure counters, readies prepared spells,
  relights the torch and clears the encounter. It keeps life, gold, levels,
  XP and the journal.
- **New party** resets everything, after asking.
- Served over http(s), `sw.js` caches the page and its files, so the sheet opens
  with no connection. The manifest lets Chrome, Edge and Safari install it.

## Using it at the table

The sheet rolls the dice for you, but nothing is forced: every number can be
typed over, and every pip ticked by hand when the dice were real. Two things
are deliberately left to you — the dungeon itself, and the treasure tables.
