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
| `tools/test-rules.js` | Rules-maths, saved-party, monster, fallen and share-link test. `node tools/test-rules.js`. |
| `tools/test-offline.js` | Install and offline check: manifest, icons, service worker and its cache list. `node tools/test-offline.js`. |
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

## More than one party, and a way back

- **Parties** keeps every party in this browser: up to twelve, each with its own gold, adventure number, run, journal and four adventurers. **Open** puts one on the sheet and **Delete** removes one, after asking. A new party joins the list instead of replacing the one you have, so two campaigns never overwrite each other. An older saved sheet is turned into the first party the first time this version opens.
- **Undo** (or Ctrl/Cmd+Z) steps back one action: every button, pip and field remembers the sheet as it was, and a burst of typing is undone as one step. Roll log lines stay, so the dice you threw are still written down.
- **History** holds the last twenty restore points. One is taken before a new party, an import, a restore, a death, a party switch and a new adventure, so the destructive buttons all have a way back. Restoring keeps the roll log you have.
- **The sheet says when it cannot save.** If the browser refuses to store the sheet, the save badge turns red and a banner says so with an **Export** button beside it. If the same page is open in a second tab and that tab saves something different, this tab stops saving rather than overwrite it, says so, and offers **Load the other version** or **Keep this tab**.
- **Share** copies a link that carries the whole party in the address bar, so it can go to another device with no file. Opening it asks first, then adds the party to your library and opens it. The link must stay under 8,000 characters, which is about what a server, a proxy and a chat app will carry; a party past that — in practice a long journal — is refused with its size in characters and pointed at **Export**.

## The run, the monsters and the fallen

- **The run** counts the rooms you enter and the rooms you clear, and **Wandering check** rolls a d6 and writes the result to the roll log. The monster table itself stays in the book: the sheet rolls the die and stops there. Spending a turn stays in the Light card.
- **Minion encounters** counts to ten. The tenth earns an XP roll by itself, writes it in the journal and starts the count again; **−** corrects a miscount.
- **Save this monster** keeps the monster on the sheet — name, level, life and undead — in a list of up to twenty-four. **Load** puts it back in one click next time, and an edited monster with the same name replaces the old one.
- **Lay to rest** on a character at 0 life writes the name, class, level and adventure into the **Fallen** list under the journal, clears the card for a new adventurer and keeps the death in the journal. The list stays when you switch parties, so a campaign's dead stay with the browser rather than with one party.
- **Print this card** prints one adventurer on a page of its own, and **Pocket card** prints the same card at half width with a dashed edge to cut along, for the player at the other end of the table.
- **Export journal** writes the whole journal as a Markdown file, one heading per adventure, because a text file outlives a browser.

## Saving, backup and offline

- Everything autosaves to this browser's localStorage: the parties live under
  `four-against-darkness-v2-library`, restore points under
  `four-against-darkness-v2-checkpoints`, saved monsters under
  `four-against-darkness-v2-monsters` and the fallen under
  `four-against-darkness-v2-fallen`. The older single-party key
  `four-against-darkness-v1` is still written, so an older copy of the page can
  read the party on the sheet. All of it survives closing the tab but not
  clearing site data or switching browsers.
- **Export** writes the whole party as JSON, named
  `four-against-darkness-YYYY-MM-DD.json`. **Import** replaces the party after
  asking, and refuses a file that is not a party.
- **New adventure** clears the per-adventure counters, readies prepared spells,
  relights the torch and clears the encounter. It keeps life, gold, levels,
  XP and the journal.
- **New party** resets everything, after asking.
- Served over http(s), `sw.js` caches the page and its files, so the sheet opens
  with no connection. The manifest lets Chrome, Edge and Safari install it.

## Keys

While no field has focus and no panel is open: `t` spends a turn, `a` sends the
party in, `w` makes a wandering check, `r` opens the next room, `n` jumps to the
journal box, and `u` or Ctrl/Cmd+Z undoes the last action.

## Tests

Two plain Node tests need no dependencies and run in CI on every push:

```
node tools/test-rules.js     # rules maths, saved party, monsters, share link
node tools/test-offline.js   # manifest, icons, service worker cache list
```

## Using it at the table

The sheet rolls the dice for you, but nothing is forced: every number can be
typed over, and every pip ticked by hand when the dice were real. Two things
are deliberately left to you — the dungeon itself, and the treasure tables.
