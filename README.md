# Solo D&D Character Sheet

A single-page character sheet for one character. Plain HTML, CSS and JavaScript — no build step, no dependencies, no server required.

### ▶ [Open the sheet](https://adambeltz2.github.io/DnD-Character-Sheets/)

Live on GitHub Pages: **https://adambeltz2.github.io/DnD-Character-Sheets/** — nothing to install. Your character is saved in your own browser, not uploaded anywhere.

## Files

| File | What it is |
| --- | --- |
| `index.html` | The page shell. Open this. |
| `styles.css` | All styling, including responsive layout. |
| `app.js` | State, derived math, rendering, events, autosave. |
| `srd-2014.js` | Bundled SRD 5.1 data (spells, weapons, armor, gear, features, feats). |
| `srd-2024.js` | Bundled SRD 5.2 data (spells, weapons, armor, gear, features, feats), corrected against the SRD 5.2.1 text. |
| `srd-origins.js` | SRD 5.1 subraces and 5.2.1 lineages, ancestries and legacies, with their printed traits. |
| `srd-items.js` | SRD 5.1 and 5.2.1 magic items, loaded only when the Magic items tab opens. |
| `tools/verify-srd.js` | Data validator. `node tools/verify-srd.js`. |
| `tools/test-rules.js` | Rules-maths test. `node tools/test-rules.js`. |
| `tools/test-csv.js` | CSV round-trip test. `node tools/test-csv.js`. |
| `tools/test-homebrew.js` | Homebrew pack import test. `node tools/test-homebrew.js`. |
| `tools/test-offline.js` | Offline install test: worker, cache, manifest, icons. `node tools/test-offline.js`. |
| `sw.js` | Service worker: network-first caching, so the sheet opens with no connection. |
| `manifest.webmanifest` | Web app manifest: name, icons and standalone display for installing. |
| `icons/` | The two app icons, drawn by `tools/make-icons.js`. |
| `tools/make-icons.js` | Icon generator. `node tools/make-icons.js`, no dependencies. |
| `samples/homebrew-sample.json` | Worked example pack, one entry of each type. **Load sample** imports it. |
| `samples/homebrew-sample.csv` | The same sample pack as a spreadsheet. |
| `DnD-Character-Sheets.bundle` | Git bundle preserving the original commit `6f024c0` and its history on `main`. |

The two SRD files are loaded lazily by `app.js` — the sheet works without them, and the SRD library buttons appear once the data is available.

## Running it

Either open the [hosted copy](https://adambeltz2.github.io/DnD-Character-Sheets/) above, or run it locally. Simplest local option: double-click `index.html`.

If your browser is strict about local files, serve the folder instead:

```
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Offline use and install

Nothing about the sheet needs a server, so the hosted copy can also be installed and used with no connection:

- On the first visit `sw.js` caches the page and its files — `index.html`, `styles.css`, `app.js`, both editions of the SRD data, the manifest and the two icons. With a connection, requests go to the network first and the cache is refreshed as they pass; the cached copy is served only when the network fails. A deploy is therefore never hidden behind an old cache while you are online.
- **Install** uses `manifest.webmanifest`: name, icons and a standalone window, so Chrome and Edge offer it from the address bar and Safari's Add to Home Screen opens it on its own with the die mark. The service worker is what makes the installed copy work with the radio off.
- Your character, homebrew library and history already live in this browser's localStorage, so the offline copy has exactly the same data as the online one. Nothing is uploaded either way.
- The two web fonts (Cinzel and Inter) are the only files that come from another origin. They are cached the first time they load and then served from that cache; before the first online visit the sheet falls back to the system font stack.
- A downloaded copy opened from `file://` has no service worker, so it works but cannot install or update itself. Use the hosted copy for that.
- Updating an installed copy is the same as updating the site: the service worker is fetched on each visit, and a hard refresh (Ctrl/Cmd+Shift+R) is still the way to get past a browser holding an old page.

## Using it

- **One start, then one sheet.** A browser with no saved character opens on the start screen: **Guided build**, **Blank sheet** or **Import a sheet**. On an existing sheet the toolbar's **New character** shows that same screen, and the character you have stays exactly as it is until you pick a starting point — it is kept under History when you do, and **Keep my current character** goes back. Every path ends on the same editable sheet, so creating and loading are one door and, once a character exists, everything is editing. **Level up** is the only way the sheet grows. A start screen left open in a second tab notices a character saved by another tab, names it and loads it there, so starting a new one asks first and keeps it under History instead of overwriting it.
- Everything autosaves to this browser's localStorage (key `solo-dnd-sheet-v1`), so it survives closing the tab but not clearing site data or switching browsers. A started sheet shows a small **backup** banner when there has been no JSON export in the last 14 days, or none yet — **Later** hides it for the session. When the same sheet is open in a second tab, the tab that falls behind pauses its saves and says so, offering **Load other version** (which keeps the version on screen under History) or **Keep this tab** (which saves the version on screen over the other), so neither tab can silently overwrite the other. A save that fails (a full store) says so in the save badge and the banner rather than pretending the sheet is safe.
- **A release reaches an open tab.** The sheet is installed by a service worker, so a tab that has been open since before a release keeps running the build it loaded even though the new files are already on the device. A worker that installs over the page takes control as soon as it activates, and the page takes that handover as the signal: a banner says **A new version is ready** with a **Reload** button, and so does a toast. It also checks for a release on a five-minute timer and whenever you come back to the tab, so a sheet left open overnight notices without a manual refresh. **Reload** saves anything pending first — the sheet lives in this browser, so nothing is lost — and the footer then names the new build. The first install a browser does never counts as a release, and nothing reloads by itself: a field you are in the middle of typing is never thrown away.
- **Share** copies a link that opens the exact sheet, journal included: the JSON is deflated and carried in the URL hash, so nothing is uploaded anywhere. Opening the link asks before replacing the sheet on screen and keeps the current one under History; a browser that cannot compress the sheet says so and points at **Export JSON** instead. A link longer than 128 KB, or one that would inflate past 512 KB, is refused instead of opened, so a link from elsewhere cannot exhaust the tab.
- **Export JSON** / **Import** move the whole sheet between browsers, and are the only thing that survives clearing site data. An export also carries the homebrew entries the sheet's rows point at, so a character moved elsewhere keeps their spell, weapon, armour, item and feature text. Exports are named `<character>-sheet-YYYY-MM-DD.json` so a new backup never overwrites an older one. Import asks before replacing the current sheet, keeps a restore point under **History**, and refuses files that are not a sheet.
- **Audit finds the warnings for you.** The toolbar's **Audit** opens a read-only list of everything the sheet can tell is wrong: a character at 0 HP (dying, stable or dead), HP above the maximum, death saves left on a conscious character, Hit Dice that do not match the level, an AC breakdown that does not add up, more carried weight than Strength allows, more than three attuned items, weapon rows that have drifted from your scores, a spell list over the class allowance or above its slots, slot totals above the class table, and class features the sheet never recorded. Each line says what disagrees and carries a button that closes the panel and jumps to the card holding it, ringed for a moment. Nothing is changed for you: the audit only reads. A character in trouble sorts first, then rules and tables that disagree, then notes. The class-feature part uses the bundled SRD data, which the panel loads when it opens.
- **Undo** steps back one action: every button or pip on the sheet remembers the sheet as it was first, and **Undo** (or Ctrl/Cmd+Z, except while typing in a field, which keeps its own undo) restores it, journal line included. Replacing the sheet — a new character, an import, a restore or a shared link — starts the stack empty, so an undo can never put a different character back on the sheet, and it stops at the bottom of that stack instead of restoring a History checkpoint by itself. **History** is the long memory: the last 20 checkpoints, taken before a new character or an import, after 20 seconds idle, and every 60 seconds of editing. A checkpoint is merged into the list already in storage by its id rather than replacing it, so a second tab's checkpoints are kept when either tab writes. Checkpoints keep the character, not the journal, so twenty of them do not multiply a campaign's session log, and restoring one leaves the session log you have.
- The identity block carries a **Campaign** field, saved, exported and printed with the rest of the sheet.
- **Export CSV** writes inventory, attacks, spells, tools and languages as one spreadsheet file; edit it and hand it back with **Import**, which accepts either format. See [CSV export and import](#csv-export-and-import).
- **The keyboard does the common things.** The first Tab reaches a **Skip to the sheet** link instead of walking the toolbar. On the sheet, `/` jumps to the dice formula and selects it, `i` rolls initiative, Ctrl/Cmd+Z undoes one action, `?` lists the shortcuts, and ↑ / ↓ move down and up the skill list so eighteen checks are reachable without tabbing through them — Enter or Space rolls the focused one. Keys are ignored while typing in a field and while a dialog or the SRD library is open.
- **Print** renders the sheet for paper: white background, no buttons or dice tray, ruled input lines, two balanced columns, and the SRD credit kept in the footer. Spells and features leave those columns for a page of their own after the sheet — each spell with its level, prepared tick and printed stat line, each feature with its text and uses. Both lists share one balanced column flow, so a long spell list runs on into the second column with the features beneath it instead of leaving that column half empty and starting another page, and a row is kept whole across a column or page break. The sheet flows onto as many pages as it needs — three for a typical filled character on A4 or Letter, plus the spell and feature page. Ctrl/Cmd+P works too. The screen sheet is the same plain black on white as the paper one — no colour anywhere, so what you see is what prints and nothing depends on a colour cue.
- **Armor Class shows what makes it up.** Under the AC box sit four small fields — Armour, Shield, Dex and Other — and a running sum, so a 16 can be read as `16 chain mail` or `12 scale + 2 shield + 2 Dex` instead of a number from nowhere. A character made with the guided build arrives with the row filled from the kit it chose; typing in a part never rewrites the AC total, and the row says `= 17 · AC 16` when the parts and the total disagree. The same row prints, and is left off the paper while no part is filled in.
- **Conditions are a checklist, and concentration is tracked.** A chip for each SRD condition — Blinded through Unconscious — puts its rule under the Combat card instead of leaving a word to remember. The conditions that change a d20 test also feed the roll maths: **Poisoned** and **Frightened** put attack rolls and ability checks at disadvantage, **Blinded** puts your own attack rolls at disadvantage, **Restrained** adds its disadvantage to Dexterity saves, and **Prone** puts your attacks at disadvantage while changing the ones made against you. The rule printed under each ticked condition, and on its tooltip, follows the chosen edition; see [Conditions by edition](#conditions-by-edition). **Invisible** gives your own attacks advantage instead, and **Paralyzed**, **Petrified**, **Stunned** and **Unconscious** fail Strength and Dexterity saves outright — those saves show a **Fail** card naming the condition, with no die rolled. Under the 2024 rules the **Initiative** roll takes conditions too: **Invisible** gives it advantage, and any incapacitating condition — **Incapacitated** itself, or Paralyzed, Petrified, Stunned and Unconscious, which include it — gives it disadvantage; the 2014 sheet leaves Initiative a plain d20. The pinned card names the condition that moved the roll, which then cancels against the opposite source like any other; Frightened's source of fear is taken to be in sight while it is ticked. Exhaustion keeps its own stepper. **Concentration** names the spell being held; a damage box works out the CON save (DC 10 or half the damage, whichever is higher), **Roll CON save** rolls it with your CON save bonus, and a failed save — or a condition such as Stunned or Incapacitated — ends the spell. The old free-text box stays as **Other conditions & notes**, so nothing an older sheet wrote is lost. On paper only the held spell and the ticked conditions print, each with its rule, and both rows are left off when empty.
- **Timed effects count rounds down.** Under the conditions sits a short list for anything with a clock on it — a spell, a class feature, a condition that ends after a minute. **+ Effect** adds a row, `−1` spends one round of that effect, and **Spend a round** at the end of each round takes one off every effect at once. A round is 6 seconds, so a minute is 10 rounds and a new effect starts with 10. An effect that reaches 0 stays on the sheet marked `expired` instead of vanishing mid-fight, and **Clear expired** sweeps them away once the table has read them. Rests leave the list alone: a duration is table time, not rest time, so the counter is yours to spend. The countdown lives in the JSON backup and is left off the paper sheet, where a number nobody can tick would only go stale.
- **5e / 5.5e** switches the ruleset: dataset, weapon mastery, exhaustion (−2 per level in 2024), and long-rest Hit Dice.
- Sheets are clamped to legal ranges on load and import — level 1–20, ability scores 1–30, skill ranks 0–2 — so a hand-edited or older backup can't produce triple proficiency or a +15 modifier.
- **Passive scores for every skill.** A fold under the Skills card lists all eighteen at 10 + the skill's bonus, matching the Passive Perception in the identity block; advantage adds 5 and disadvantage subtracts 5 at the table. The fold stays off the paper sheet, where the printed quick stats already carry Passive Perception.
- **Inspiration is one chip.** The Combat card marks **Inspiration** (5e) or **Heroic Inspiration** (5.5e) as held or spent — one click each way, stored in the JSON backup and printed with the sheet.
- **Click a skill or a save to roll it.** One d20 plus that skill or save's bonus is pinned in the bottom-right corner: a drawn d20 shows the face that came up beside the total in large type, and under them the sum is written out (`d20 11 + 3 = 14`, or `d20 11 + 3 - 6 exhaustion = 8`), so the die, the modifier and the result read as one piece of arithmetic. The die tumbles once as the roll lands and then holds still, and the tumble is skipped when the reader has asked their system for reduced motion. The card stays there until you dismiss it with × or roll again — so you can read it out mid-turn without it vanishing. Natural 20s and 1s are labelled. The roll also lands in the Dice log, each line ending in the total it adds up to: a skill, save, attack or initiative roll logs the die it threw with a discarded one in brackets (`d20 (7)/14 + 3 = 17`), and a dice expression logs its faces the same way (`2d6 [4, 2] + 3 = 9`).
- **The Dice card takes a formula.** `2d6+3`, `d20`, `4d4`, `1d8+1d6-2`, `+2d8`: dice terms and flat modifiers, added or subtracted. A dice term can carry a keep or drop count, and only the named dice count: `kh3` keeps the three highest, `kl1` the lowest, `dh2` drops the two highest and `dl1` the lowest. So `4d6kh3` is an ability score, `2d20kh1` is advantage outside a skill or save, and `4d6dl1` is the same score written the other way. A die the total left out is bracketed in the log the way the advantage card writes the one it threw away — `4d6kh3 [6, (2), 5, 4] = 15` — and a flat modifier still follows (`4d6kh3+3`). Asking to keep more dice than were thrown keeps every one of them rather than refusing the roll, and dropping that many leaves nothing; spacing and case are ignored (`4D6 KH3`). Everything the card accepted before parses exactly as it did, and a keep or drop with no count (`4d6k3`) is still refused.
- **A DC turns the roll into a yes or no.** The Dice card carries a small **DC** box beside the Checks toggle. Set one and the next skill or save roll is pinned with `vs DC 15 — success` (or `failure`) under its sum, and logged with the same verdict; the card and the log keep the DC that roll was made against, even after the box changes. Empty means a plain total. Attacks are left alone — they are against an AC the sheet does not hold — as is initiative, which has no target. The box is typed, not saved, so it never travels in a backup or prints.
- **A rolled number can be applied to hit points.** Every damage roll and every Dice card roll in the log carries **− HP** and **+ HP**: damage spends temporary hit points first and stops at 0, healing stops at the character's maximum, and a line can only be applied once — it then reads `applied as damage` (or `applied as healing`). The Combat card's HP, temp HP and death saves follow, and the toast names what absorbed the hit. Skill, save, attack and initiative lines are not given the buttons: a d20 test is a result, not a number to spend.
- **Exhaustion is applied to every d20 roll**, not just tracked. 2024 charges −2 per level on d20 tests, so exhaustion 3 rolls skills, saves, attacks and initiative at −6; 2014 instead imposes disadvantage on ability checks (initiative included) from level 1 and on attacks and saving throws from level 3. The pinned card shows the deduction and the mode it rolled in.
- **Advantage and disadvantage** sit on the Dice card as Normal / Advantage / Disadvantage and apply to the next skill and save rolls; Shift-click gives advantage for a single roll and Alt-click disadvantage. The kept die is drawn solid and the discarded one dimmed and struck through, and an advantage plus a disadvantage cancel back to a single die. Skill and save rolls follow the Checks toggle; initiative rolls as a Dexterity check, and attack rolls keep their own modifier but still take the exhaustion penalty. The pinned card is a read-out, so clicks pass straight through it to the sheet and it never blocks a button it happens to cover.
- **Short rest** sits beside **Long rest**. It asks how many Hit Dice to spend, rolls each one plus your CON modifier (minimum 1 per die), heals that much, writes the dice to the Dice log, and recharges everything a short rest returns: features whose counter says short rest, Pact Magic slots, and class resources — all of them under 5e, or one use of Rage, Second Wind, Channel Divinity or Wild Shape under 2024 rules.
- **Long rest** fills back every feature counter that recharges on a short or long rest, clears the Pact Magic row alongside the spell slots, and refills every class resource.
- **The journal keeps the session.** A card under Notes writes a line for every rest, level-up, cast, hit-point change from the Dice log's `− HP` / `+ HP` buttons, and roll — plus conditions, exhaustion, inspiration, death saves, concentration ending, spell-slot and Pact pips, class-resource spends and inventory uses — each with the time it happened: just the time for today, with the date for older entries. **New session** drops a marker, and the recap line above the list then counts the rolls, rests, casts, slots spent, condition changes, item uses, levels and HP changes since that marker while the earlier sessions stay below. A **search box and a kind picker** above the list narrow it — `manticore`, or just the rolls — and report `4 of 37`; the same filter carries onto paper, where a line says the journal is filtered, while the recap keeps counting the whole session and **Clear** puts the card back to its newest-40 view. **Export journal** writes the whole journal as a Markdown file named after the character and the date. It is part of the sheet, so it saves with it, travels in the JSON backup and prints; the card shows the latest 40 and says how many older ones are kept, while paper carries every kept entry in two columns with its date, so a printed recap does not stop at 40. **Clear journal** empties only the journal: the Dice card's roll log is separate and clears on its own. The journal keeps the newest 300 entries and drops the oldest, so a long campaign cannot fill browser storage.
- **Death saves** appear the moment Current HP reaches 0: three success and three failure pips, a **Roll death save** button, and **Stabilize** for a healer's kit or a Medicine check. The save is a plain d20 rolled through the same pinned card, with no ability modifier; a natural 20 puts the character back on 1 HP, a natural 1 counts as two failures, and three of either settles it — three failures is dead, three successes is stable at 0 HP. The pips can also be ticked by hand when the dice were rolled at the table, and any healing, a short rest that heals, or a long rest clears them.
- **Feature uses** are opt-in. **uses** beside a feature's name adds a `used / max` counter and a menu for when it returns — short rest, long rest or never. **+** marks a use spent, **−** hands one back, and a feature with no counter behaves exactly as it did before.
- **Class resources are counted, not remembered.** The Features card opens with the counters the class and level actually grant — Rage, Ki or Focus points, Channel Divinity, Second Wind, Action Surge, Indomitable, Wild Shape, Bardic Inspiration, Sorcery points, Arcane Recovery, Divine Sense, Stroke of Luck — each with a pip per use and a maximum read from the SRD table rather than typed in. See [Class resources](#class-resources).
- **Pact Magic** has its own row under the spell slots — **+ Pact Magic slots** when there are none — with its own pips, because a Warlock's slots return on a short rest rather than a long one.
- **Spell slots follow the class table.** Building a character or levelling up proposes the slots and Pact Magic its class, level and edition grant, and the level-up dialog shows the change before you apply it. A total you have edited is never overwritten — the sheet remembers what it last wrote, so anything that differs is treated as yours. Clear a total to 0 to let the table fill it again. Paladins and Rangers cast from level 1 in 2024 and from level 2 in 2014.
- **Spells carry their own statistics.** A spell added from the SRD shows school, casting time, range, components and duration under its row — concentration and ritual called out — and the SRD text is that line's tooltip. Once you edit the row it stops being an SRD copy, so the line goes with the tag: a hand-written spell is yours. The line prints, so the paper says what a spell's range and duration are. A spell whose SRD text makes it an attack carries **atk** beside `cast`, which rolls the sheet's spell attack bonus through the pinned card, and a spell with a printed damage formula carries **dmg**, which rolls that formula — doubled when the `atk` right before it rolled a natural 20. A cantrip's **dmg** rolls the die its level grants — `2d10` for fire bolt at 5th, `4d10` at 17th — and the log says `cantrip at level 5`; eldritch blast keeps `1d10` because it adds beams rather than dice. A levelled spell's **dmg** follows the slot its **cast** just spent: a fireball in a 5th-level slot rolls `10d6` and the log says `from a level 5 slot`, read from the printed “increases by 1d6 for each slot level above 3rd” line. The bundled 5.1 text carries every *At Higher Levels* paragraph the book prints — 92 spells, fireball included — so a step that raises targets, a duration, a summon or a flat value reads where the SRD prints it, and a step printed as “for every two slot levels” (flame blade, spiritual weapon) adds one step per two levels. Two of those paragraphs are broken in the printed book itself — *animal friendship* prints “one additional beast t level above 1st”, and *animal messenger* prints “a spell slot of 3nd level” — so both are carried word for word with a bracketed **sic** note saying what the line was meant to read, rather than silently repaired: the slip reads as the SRD's, not as this sheet's. A step that raises a die the printed formula does not roll adds its own die instead of being dropped: 2024 ice knife prints `1d10` piercing and `2d6` cold, so its **dmg** rolls `1d10+2d6`, and `1d10+3d6` from a 2nd-level slot. A spell whose text adds darts or beams instead keeps its printed formula, and a spell with no formula, or one the sheet typed by hand, keeps just `cast`.
- **Spellcasting counts what the class allows.** Above the slots, the card reads `Prepared: 3 / 6` — or `Known`, for a 2014 Bard, Ranger, Sorcerer or Warlock — and `Cantrips: 2 / 3`, both taken from the class table for the character's level and edition. A list longer than the allowance says `— over the limit`. In 2014 a Cleric, Druid or Wizard prepares its spellcasting modifier + its level, a Paladin prepares that modifier + half its level rounded down, and the other four know a fixed number; a prepared list counts the ticks, while a known list counts every spell on it. Cantrips are counted apart and never against the prepared or known total. In 2024 every caster prepares the number printed in its class table, with no ability modifier. The line prints, so the paper says how much room is left. Above the list, a **filter** row searches spell names, schools and text and narrows by level, **Ritual** and **Concentration**; it reports `3 of 12` and leaves the sheet's spells untouched. See [Spells known and prepared](#spells-known-and-prepared).
- **Weapon Mastery is counted in 2024.** The Attacks card shows `Mastery 0 / 3` for a Fighter (3 at 1st, 4 at 4th, 5 at 10th, 6 at 16th), `0 / 2` for a Paladin, Ranger or Rogue, and the Barbarian's 2/3/4; a **mastery** button on each row marks the weapons whose mastery properties the character can use, the count follows the class table, and the row's detail prints `mastered` with the property. In 2014, or for a class with no Weapon Mastery, the control does not appear.
- **A weapon row carries its properties.** A weapon's finesse, light, heavy, thrown or ammunition range, versatile die and 2024 mastery print under the attack row, so `1d8` stays the die in one hand while `Versatile (1d10)` says what it does in two. The dataset tags a dagger with `Monk`, which no printed stat block shows, so that one is left out. The line prints too, and is left off rows whose name is not a weapon the sheet knows.
- **A `−1` spends one.** The minus at the end of an inventory row uses one of that item — an arrow, a potion, a charge — and stops at zero, where it disables until you type a new quantity. Fractions are kept, and a row at zero stays on the sheet so it is there to restock.
- Proficiency moved to the mark beside each skill (○ none · ● proficient · ★ expertise) and the dot beside each save, so the row itself is free to roll.
- **New character → Guided build** is a five-step SRD wizard — class, level, alignment, abilities, skills, kit and review — that writes a playable sheet in one go. It lives on the start screen rather than beside **Level up**, so creating a character and editing one are never offered at the same time. See [Building a whole character](#building-a-whole-character).
- **Magic weapons** are a first-class field: a +1 sword is `magic 1` on its attack row, and its attack and damage rolls include it. See [Homebrew and magic items](#homebrew-and-magic-items).
- **Attacks per action** are counted on the row: the `×` box says how many times it attacks with one Attack action, and `d20` then rolls one die per attack — Extra Attack and a light weapon's second swing land in one press. See [Homebrew and magic items](#homebrew-and-magic-items).
- **Build scores** on the Ability Scores card is the stat builder on its own: point buy (27 points, 8–15), standard array (15, 14, 13, 12, 10, 8) or manual entry — see [Building ability scores](#building-ability-scores).
- **Level up** sits under the identity block and does the paperwork for you: proficiency change, hit points to add, hit dice reconciled with your level, the SRD features your class gains at the new level — limited to the subclass on the sheet — and a catch-up list of features you never recorded from earlier levels — see [Levelling up](#levelling-up). Features the SRD renamed between printings (Action Surge, Indomitable, Mystic Arcanum) are matched by their base name, so a sheet saved before the rename is not offered them a second time. A subclass renamed between printings is called out by name: switching a Monk from 5e to 5.5e keeps **Way of the Open Hand** on the sheet, and level-up says that this printing calls it **Warrior of the Open Hand** and that picking it is what brings its features back, instead of quietly listing none. An Ability Score Improvement is chosen in this dialog too, and the spell allowance and highest spell level the new level brings are previewed before you apply.
- **Class** is a picker with all twelve SRD classes (Barbarian through Wizard), not a free-text box that happened to say Fighter. **Other…** names a homebrew class, and an imported class the list doesn't know is kept as an option rather than dropped.
- **Species** is a picker, from the SRD's own list for the current edition — nine races in 5.1, or the nine species 5.2.1 names in their place (Goliath and Orc instead of Half-Elf and Half-Orc) — plus the species in your homebrew library. **Other…** names a species, and a value the list doesn't know — an older import, or a species from the other edition — is kept as an option rather than dropped. A homebrew species' listed skills are marked proficient when it is chosen. An SRD species also brings its walking speed, darkvision and traits: choosing one fills the Speed box while that box still holds the default 30 ft or the previous species' speed (a number you typed is never overwritten), and the identity block names the speed, the darkvision range and the traits. A species with a choice also gets a **Subrace** (2014) or **Lineage or ancestry** (2024) picker: SRD 5.1 prints Hill Dwarf, High Elf, Lightfoot Halfling and Rock Gnome, and 5.2.1 prints the ten dragon ancestors, three elven lineages, two gnomish lineages, six giant ancestries and three fiendish legacies. The chosen entry's traits join the species traits on the sheet, a 2014 subrace adds its own +1 or +2 to the builder's origin increase, and a 2024 Drow lineage raises the shown darkvision to 120 ft. The **Features & Traits** card prints those traits in the printing’s own words — darkvision is shown as its range rather than a paragraph — so a dwarf's Dwarven Resilience and a 2024 human's Resourceful are on the sheet rather than in the rulebook. Dwarves and halflings walk 25 ft in 5.1 but 30 ft in 5.2.1, and a goliath walks 35 ft; darkvision runs 60 ft for the species that have it, 120 ft for a 5.2.1 dwarf or orc, and not at all for a 5.1 dragonborn or halfling, or a 2024 human, goliath or halfling.
- **Feats** are the SRD's own, reachable from the **Feats** button on the Features card or the SRD library's Feats tab. Choosing one copies it onto Features with its category, prerequisite and printed text, where it edits, counts and prints like any other feature row; a feat the printing makes repeatable says so in its text. SRD 5.1 carries only Grappler, while 5.2.1 carries seventeen across Origin, General, Fighting Style and Epic Boon — so an origin feat from a 2024 background, or the Ability Score Improvement feat, can be put on the sheet without retyping it. Copying the Ability Score Improvement feat opens the same validated score chooser as level-up, and the feat's row carries an **apply** button if the dialog is closed; applying takes a restore point and changes the scores once. Homebrew has no separate feat type: a feat of your own is just a feature row.
- **Subclass** is a picker of the subclasses the SRD prints for the class on the sheet in the chosen edition — one per class: Champion, Life Domain, College of Lore, and their 5.2.1 names where they were renamed (Warrior of the Open Hand, Draconic Sorcery, Fiend Patron, Evoker) — plus the homebrew subclasses for that class (a subclass with no class is offered to every class). **— none —** clears it, **Other…** takes a free-text subclass, and a value the list doesn't know is kept as an option rather than dropped. The picker waits for the level that grants the subclass — 1st for a 5.1 cleric, sorcerer or warlock, 2nd for a 5.1 druid or wizard, 3rd for every other 5.1 class and every 5.2.1 class — and shows the level it is waiting for, so a 1st-level fighter is offered no Champion. A subclass already on the sheet below that level is kept and its timing is called out under the identity block rather than silently stripped, and choosing one from the homebrew library that early asks first. Because each SRD subclass feature is tagged with the subclass it belongs to, level-up, catch-up and the guided build offer only the ones your choice grants. A homebrew species or subclass shows its description under the identity block once chosen, and a subclass's listed skills join the Skills card too.
- **Background** is a picker of the backgrounds the SRD carries for the chosen edition — Acolyte in 5.1; Acolyte, Criminal, Sage and Soldier in 5.2.1 — and keeps any value an older sheet carried as an option rather than renaming it. Choosing one marks its two skills proficient and adds its tool proficiency; the note under the identity block names any language it leaves you to choose. **— none —** clears it, **Other…** takes a free-text background. A new sheet starts with **— none —**, so no background is named until you pick one the chosen edition carries.
- **Tools & Languages** sit under Skills as two editable lists. A background's tool arrives already recorded; type over a name, add another, or remove one. A tool or language the background added is removed when you switch background, but one you added or renamed yourself is never taken away. Languages have no proficiency ranks — knowing one is the whole mark.
- **Alignment** is a picker of the nine standard alignments — Lawful Good through Chaotic Evil — plus **Unaligned**. **— none —** clears the field back to blank, so an alignment is optional. **Other…** takes a free-text alignment, and a value the list doesn't know is kept as an option rather than dropped. SRD 5.2.1 no longer treats alignment as a rule, but the field remains as a record of the character in both editions.
- **Experience has a bar.** The identity block shows how far the sheet's XP has climbed inside its level — `150 / 300 XP to level 2`, a progress bar, and `Enough XP for level 2` once it crosses the next threshold. The table is the same in both printings and stops at 20th level; the level itself stays a field you set, so the bar never changes it behind your back.
- The footer shows the app version (`v1.62.0`), on screen and on the printed sheet, so a bug report or a paper copy can say which build it came from. **Export JSON** writes the same version into the file as `appVersion`, so a backup also says which build made it; import ignores the stamp and keeps the current build's number.
- SRD entries are copied into the sheet and then tagged as homebrew once you edit them (black left edge).
- **Homebrew** imports spells, weapons, armour, items, class features, species and subclasses from a JSON or CSV pack into a library shared by every sheet, instead of retyping rows — see [Importing homebrew content](#importing-homebrew-content).

## Building a whole character

**Guided build** on the start screen — **New character** in the toolbar, or the screen a first visit opens with — opens a five-step wizard built from the bundled SRD and the sheet's own model. It always opens the same way — a blank name and species, Fighter, level 1 and a legal 27-point spread — rather than half-copying the sheet you already have:

1. **Class & level** — the twelve SRD classes, level 1–20, character name, the SRD species list for the chosen edition plus any homebrew species, the background list for that edition, a subclass picker drawn from the SRD's subclass for that class and your homebrew subclasses that stays closed until the draft's level reaches the level that grants it, the same alignment picker as the sheet (including **— none —** for an undecided character) and the rules edition. Hit die, saving throws, skill picks and spellcasting are shown as you choose; hit points (full hit die at level 1, average after that, plus CON) and proficiency update live. Species, background and subclass skills are marked proficient as those choices are made, and a background's tool proficiency arrives with it. The chosen SRD species shows its speed, darkvision and trait names under the picker, and **Review** repeats the speed and senses line while **Create character** writes the species' walking speed into the Speed box.
2. **Ability scores** — the same point buy / standard array / manual controls as the Ability Scores card, with the budget enforced.
3. **Skills** — your class's own list with its pick count, and the other skills under a fold for a background or homebrew. Species and subclass skills arrive already ticked and labelled; bonuses update as you pick, and extra picks are allowed.
4. **Kit** — SRD and homebrew weapons (each with a magic-bonus box), armour and shields with a live AC, gear, the class's spells filtered by level, and every class feature at or below your level — with the chosen subclass's features and nobody else's — ticked by default. Homebrew rows carry a **Homebrew** note so they are easy to tell apart. Weapons you have added are rebuilt from the class, level and scores the draft has when you next see them, so going back to change a level or a score updates their attack bonus and damage instead of leaving the old numbers behind.
5. **Review** — the whole character at a glance: species, subclass, alignment, scores, HP, AC, saves, skills, attacks with their totals, features and spells. **Create character** confirms first, takes a restore point, and replaces the sheet; the previous one stays under History.

The wizard applies the ability increases the origin actually grants. A 2014 species contributes its fixed increase — a Hill Dwarf's +2 CON, a human's +1 to every score, a tiefling's +2 CHA and +1 INT — and a 2024 background asks for its +2/+1 or +1/+1/+1 split, validated for two or three different abilities. The base scores stay the point-buy spread, so the budget is never counted twice; **Review** shows both the final scores and the increase that produced them. A species' languages stay yours to write in, and a 2024 background's origin feat and equipment stay yours to add, with the feat one click away under **Feats** on the Features card. Spell slots and Pact Magic are not left out: they are filled from the class table for the chosen class, level and edition, and **Review** shows the totals before you create the character.

## Homebrew and magic items

Every attack row has a small `+` box beside its bonus. That is the magic bonus: a +1 longsword is bonus `+4` and magic `1`, the row's roll button reads `d20 +5`, and the damage roll adds the same bonus to its modifier (`1d8+3` becomes `1d8+4`). SRD and imported weapons start at 0. The bonus is clamped to 0–10 on load and import, and travels through CSV as its own `Magic` column.

**A critical hit doubles the dice, not the modifier.** The `crit` button beside `dmg` rolls the row's damage with its dice doubled and everything else added once: a longsword's `1d8+3` becomes `2d8+3`, `2d6+3` becomes `4d6+3`, and a +1 sword's magic bonus is added to the total once, not twice. A natural 20 on the row's own attack roll is called out on the pinned card (`natural 20 — critical hit`), and the damage button then rolls the critical formula by itself, so the doubling happens where the 20 did. The `crit` button is there for every other way a crit arrives — a spell attack row, a readied action, a DM's ruling — and the dice log labels the result `(critical)`.

**A row can make more than one attack.** The `×` box beside the magic bonus is how many attack rolls that row makes with one Attack action: `2` for a Fighter's Extra Attack at 5th level, `2` on the off-hand weapon of a two-weapon fighter, `4` on a 20th-level Fighter's longsword. The `d20` button then rolls one die per attack, each with the row's own bonus and whatever a ticked condition or exhaustion does to attacks, and the pinned card lists every result in order on one row (`24 · 12`), stepping the type down when four totals have to share the width so the row never wraps, while the Dice log carries one line per attack. The card draws at most four dice, two to a row, and counts the rest in a `+N more` line — four attacks with advantage throw eight dice, and they no longer build a wall of dice in the corner; every one still appears in a sum. Each die is its own d20 test, so each can be a natural 20: `crit` doubles the weapon dice for the blow that was one, and `dmg` still rolls a single damage total, because Extra Attack is several hits and therefore several damage rolls at the table. On a row with a single attack nothing changes — a natural 20 on the card makes `dmg` double its dice by itself — while a card holding several attacks marks its own crits and leaves the doubling to `crit`. The count is `1` unless you raise it, is clamped to 1–8 on load and import, travels in CSV's `Attacks` column, and prints as a small `×2` on the paper sheet while a single attack prints nothing. On a phone the card docks full-width to the bottom edge instead of floating over the middle of the sheet, and the log's apply buttons, the slot, resource and death-save pips all grow to a 44px touch target, so the control that opened the card is never underneath it and the buttons are thumbs, not cursors.

**Weapon rows follow your scores.** A row still carrying the numbers your ability scores and level produce is rebuilt when either changes: raise Strength after a level-up and the longsword above goes from `+4` / `1d8+2` to `+5` / `1d8+3`, and proficiency rising at 5th, 9th, 13th and 17th moves every weapon row with it. A row you typed over is never rewritten — it grows a dashed **sync +N** chip naming the bonus your scores now give, and clicking it adopts those numbers for that row. Attacks whose names aren't an SRD or homebrew weapon, such as a spell attack, are left alone.

**The tick at the start of an attack row records proficiency.** Every row is proficient until you untick it, so the tick is on for a weapon the character is trained with and off for one they are not — the SRD bonus assumes training, and this is how the sheet stops assuming it. A non-proficient row loses the proficiency bonus from its derived attack bonus only, never from its damage: a level 1 fighter with Strength 16 and a longbow goes from `+5` / `1d8+3` to `+3` / `1d8+3`. Unticking a row that still carried the proficient numbers rewrites it to the non-proficient ones (and ticking it back restores them); a row you typed over is left alone and grows the same **sync +N** chip as any other hand edit, naming the bonus for that row's proficiency. The flag travels in the JSON backup and in CSV's `Proficient` column, and the tick itself does not print — the printed bonus already leaves proficiency out.

**Magic items come from a library.** **Magic items** beside the Inventory's SRD button opens all 362 items of SRD 5.1 or all 262 of SRD 5.2.1 — the count follows the edition chosen above. Searching covers name, type, rarity and text, so `bag of holding`, `rare wand` or `requires attunement` all narrow the list. **Add to pack** copies the item with its printed description, which opens under the row, and its attunement requirement is in the row's meta. The item file is fetched only when that tab is opened; the rest of the sheet does not wait for it.

**Attunement is a tick and a cap.** The tick at the start of an inventory row marks an item the character is attuned to, and the pack summary counts the ticks against the three-item limit — `Attuned: 2 / 3` at rest and `over the limit` when a fourth is ticked, the same way carried weight warns. The tick is a flag like proficiency, not an edit to the item, so an SRD row keeps its accent. It travels in the JSON backup and in CSV's `Attuned` column, and it prints, because the paper copy should say which items are live.

Anything else homebrew is a normal row: add an attack, item, spell or feature and type over it. Rows copied from the SRD are marked as such and turn into homebrew the moment you edit them, so your changes always win.

## Importing homebrew content

**Homebrew** in the toolbar (or **Homebrew…** in the SRD library) opens the homebrew library: your own spells, weapons, armour, items, class features, species and subclasses, kept in this browser and shown in the SRD library of every sheet, in the guided build's kit, on the sheet's species and subclass pickers, and in level-up. Import a whole pack from a plain JSON file or from a spreadsheet's CSV. Re-import the edited file and entries with the same type and name are updated, so nothing is retyped.

A worked example of all seven types ships in `samples/`: **Load sample** in the panel imports `samples/homebrew-sample.json`, and `samples/homebrew-sample.csv` is the same pack written for a spreadsheet.

**JSON** is an object with an `entries` array. A bare array, or an object shaped like the bundled data (`{"spells": [...]}` and friends), also works:

```json
{
  "format": "adventurers-ledger-homebrew",
  "version": 1,
  "entries": [
    { "type": "spell", "name": "Ember Lash", "level": 1, "school": "Evocation",
      "time": "1 bonus action", "range": "30 feet", "comp": "VS",
      "duration": "Instantaneous", "concentration": false, "classes": ["Sorcerer", "Wizard"],
      "desc": "A whip of embers." },
    { "type": "weapon", "name": "Cutlass", "category": "Martial Melee",
      "dmg": "1d8", "dtype": "Slashing", "props": ["Finesse"], "weight": 3, "cost": "25 gp" },
    { "type": "item", "name": "Potion of Vigor", "category": "Potion",
      "qty": 2, "weight": 0.5, "cost": "50 gp", "desc": "Tastes of iron and honey." },
    { "type": "feature", "name": "Steel Resolve", "class": "Fighter", "level": 3,
      "desc": "You steady yourself as a reaction." },
    { "type": "species", "name": "Saltborn", "skills": ["Perception", "Survival"],
      "tools": ["Herbalism kit"], "languages": ["Aquan"],
      "desc": "You can breathe salt water and hold your breath for an hour." },
    { "type": "subclass", "name": "Harbour Warden", "class": "Fighter", "level": 3, "skills": ["Insight"],
      "tools": ["Navigator's tools"],
      "desc": "Your 3rd-level subclass features, and the tide answers when you call." }
  ]
}
```

`armor` is the fifth type (`category`, `ac`, `strength`, `stealth`, `weight`, `cost`). `type` and `name` are the only required fields; armour also needs an `ac`, a weapon's `dmg` must look like `1d8` or `1d8+1`, and a `subclass` also needs its `class` (its `level` defaults to 3). A `species` takes `traits` as well as `desc`; both species and subclasses may list `skills` by name (`Perception`, `Sleight of Hand`) or key, plus `tools` and `languages` by name. `desc` is shown in the library and under the identity block when the species or subclass is chosen, and the granted tools and languages join the Tools & Languages card. A spell may name its `classes`; one with no class list is offered to every spellcasting class in the guided build, which is friendlier for a pack whose spells are not class-bound.

**CSV** is the spreadsheet route. **Export CSV** writes the header and every entry — with an empty library that is a blank template to fill in Excel, Numbers or Sheets. The columns are `Type, Name, Qty, Level, School, Cast Time, Range, Components, Duration, Concentration, Ritual, Class, Skills, Tools, Languages, Category, AC, Strength, Stealth, Damage, Damage Type, Properties, Weight (lb), Cost, Description`. `Type` accepts Spell, Weapon, Armor (or Armour), Item/Gear, Feature, Species (or Race/Ancestry) and Subclass (or Archetype); `Properties`, `Skills`, `Tools` and `Languages` are `;`-separated; Concentration, Ritual and Stealth are `Yes`/`No`; `Cost` is text such as `25 gp`, and `Class` takes a feature's or subclass's class, or a spell's `;`-separated class list. A subclass's `Level` is the level its features begin, and `Skills` lists the proficiencies a species or subclass grants, such as `Perception; Survival`. Column order does not matter and extra columns are ignored.

On import the file is checked row by row. Usable rows are added or updated by type + name; unusable rows are skipped with a reason in the confirmation (`row 7: missing Name`), so one typo does not sink the pack. A skill name the app does not recognise is reported the same way rather than silently dropped. The library keeps the version from before the change as a restore point — **Restore previous** swaps back — and **Remove** takes a single entry out without touching sheets that already copied it.

When a homebrew species or subclass with `skills` is chosen — from the identity picker, its library tab, or while building a character — those skills are marked ● proficient on the Skills card. The sheet remembers which ranks that identity added, so switching species removes only those: a skill you ticked yourself is never removed, ★ expertise is never lowered, and changing a dot by hand takes that skill back from the identity. If two identities grant the same skill it stays until neither does. The identity block lists the current proficiencies, and a granted skill's tooltip names the identity behind it. An entry's `tools` and `languages` join the Tools & Languages card the same way: they leave when the entry is swapped out, but a name you added or renamed yourself stays.

A homebrew entry with the same name as an SRD one takes its place in the library, carrying the **Homebrew** badge, so an import can also correct an official entry.

Homebrew is stored in this browser, like the sheet, so **Export JSON** in the homebrew panel is the backup to keep or move the whole pack elsewhere. A character's own **Export JSON** also carries the library entries its rows point at, plus the homebrew species and subclass its identity names: importing that sheet on another browser merges them back into the library, so the spell, weapon, armour, item, feature, species and subclass text arrives with the character. The library itself is never trimmed by a sheet import. **Add all to this sheet** copies the library onto the current character as one restore point, skipping entries already recorded (by homebrew tag or name); species and subclasses are picked individually instead of bulk-added. Single entries have their own **Add** button, and in the SRD library they carry a **Homebrew** badge. Homebrew spells, weapons, armour and gear also join the guided build's kit, homebrew features join level-up and the builder's feature list, and homebrew species and subclasses fill the identity pickers in both editions.

## Building ability scores

**Build scores** on the Ability Scores card opens a builder with three methods:

- **Point buy** — 27 points, scores 8–15, with the standard costs (each step from 8 to 13 costs 1 point, 14 costs 7 in total and 15 costs 9). The dialog shows points spent and left, refuses to apply while you are over budget, and stops the `+` button when the next point can't be afforded.
- **Standard array** — 15, 14, 13, 12, 10, 8, one dropdown per ability. A value already used elsewhere is disabled, so the array can't be duplicated, and Apply stays disabled until all six are assigned.
- **Manual** — any whole number from 1 to 30, for rolled scores or table rules.

Switching method keeps the character's shape: the array gives its best values to your highest current scores, and point buy prefills from the sheet clamped into 8–15. Nothing is written until **Apply scores**, which takes a restore point first; saving throws, skill proficiencies, hit points and everything else stay as they are. This dialog is for an existing sheet, so it leaves the origin increase alone: those are added when a character is created by the guided build, and typing over a score is always yours.

Both editions use the same point-buy table and standard array, so the builder does not change when you switch ruleset.

## Levelling up

**Level up to N** sits under the identity block. It opens a short checklist rather than silently adding one to the number:

- **Proficiency bonus** is called out only when the new level crosses a band (5, 9, 13, 17), since most levels don't move it.
- **Hit points** default to your hit die's average plus your Constitution modifier — `d10 average 6 + 2 CON` — and the field is editable if you rolled instead.
- **Hit dice** are reconciled with your level rather than nudged by one: a level 1 sheet levelling to 5 goes `1 → 5`, because Hit Dice track character level. Any expended dice above the new total are clamped down. The dialog says so when the sheet had drifted.
- **New features** for your class at that level are listed from the SRD with their text, ticked by default, and added to Features on apply. Subclass features are listed only for the subclass on the sheet and carry its name beside them, so a Champion is not offered another subclass's features; a sheet with no subclass chosen gets the class's own features and a line saying where the rest come from. Untick anything you aren't using (a variant rule).
- **Catch-up** lists every SRD feature for your class — again, only the chosen subclass's — at or below your *current* level that the sheet doesn't record yet, each tagged with the level it arrives at. It matches on the SRD tag or the feature name (case and spacing ignored), lists repeats such as Ability Score Improvement once at the level they first appear, collapses option groups (Fighting Style, Eldritch Invocation, Metamagic…) to a single entry, and never duplicates a feature already shown under the new level. Ticked by default, so one apply fills the gaps; untick what you don't use.
- **Subclass** is offered in the dialog when the new level reaches the level that grants it and the sheet has none — 1st for a 2014 Cleric, Sorcerer or Warlock, 2nd for a Druid or Wizard, 3rd for every other 2014 class and every 2024 class. Choosing it reloads the feature list for that subclass before Apply, and Apply writes the subclass to the identity card and adds its features in one step. A sheet that is already past that level without a subclass keeps the old line pointing at the identity card.
- **Ability Score Improvement** gets a chooser when it's one of them: **+2 one ability**, **+1 two abilities**, or **leave it for later**. The choice is validated before applying — the +1 option needs two different abilities — and the class feature caps a score at 20, so an increase that would pass 20 is refused with the score named rather than silently clamped. Applying raises the scores with the level and re-syncs weapon attacks that read them; leaving it for later keeps the old reminder, so the scores can be raised on the Ability Scores card.
- Applying takes a restore point first, so **Undo** / **History** can walk it back. **Cancel** or Escape changes nothing.

At level 20 the button reads **Level 20 · maximum** and does nothing.

What it deliberately doesn't do: **it doesn't pick your spells.** How many a class may know or prepare is counted on the Spellcasting card from the class table and previewed in this dialog, but which spells fill the allowance is yours. Spell slots, Pact Magic and the allowance itself are computed: both editions' class tables are bundled, so the dialog previews exactly what applying writes — an edited total shows as unchanged — and applying leaves any total you have edited alone. Multiclassing is out of scope: one class, one level.

## Class resources

The top of the **Features & Traits** card counts the resources the character's class and level grant. The maximum is the SRD's table, so it moves with the level and with **5e / 5.5e**; only the spend is stored, which means a level change rescales the row instead of leaving a number that no longer matches the rules:

| Class | Counter | 5e (2014) | 5.5e (2024) |
|---|---|---|---|
| Barbarian | Rage | 2; 3 at 3rd, 4 at 6th, 5 at 12th, 6 at 17th; unlimited at 20th; long rest | Same counts, never unlimited; one back on a short rest |
| Bard | Bardic Inspiration | CHA modifier (minimum 1); d6, d8 at 5th, d10 at 10th, d12 at 15th; long rest, short from 5th | Same |
| Cleric | Channel Divinity | 1 at 2nd, 2 at 6th, 3 at 18th; short rest | 2 at 2nd, 3 at 6th, 4 at 18th; one back on a short rest |
| Druid | Wild Shape | 2 at 2nd; unlimited at 20th; short rest | 2 at 2nd, 3 at 6th, 4 at 17th; one back on a short rest |
| Fighter | Second Wind | 1; short rest | 2 at 1st, 3 at 4th, 4 at 10th; one back on a short rest |
| Fighter | Action Surge | 1 at 2nd, 2 at 17th; short rest | Same |
| Fighter | Indomitable | 1 at 9th, 2 at 13th, 3 at 17th; long rest | Same |
| Monk | Ki points (5.5e: Focus points) | equal to monk level from 2nd; short rest | Same |
| Paladin | Channel Divinity | 1 from 3rd; short rest | 2 at 3rd, 3 at 11th; one back on a short rest |
| Paladin | Divine Sense | 1 + CHA modifier (so CHA 8 has none); long rest | Part of Channel Divinity instead, so no separate counter |
| Rogue | Stroke of Luck | 1 at 20th; short rest | Same |
| Sorcerer | Sorcery points | equal to sorcerer level from 2nd; long rest | Same |
| Wizard | Arcane Recovery | 1; long rest, and the line prints the half-level pool | Same |

- **Each pip is one use.** Clicking a spent pip hands uses back down to it, clicking an available one spends up to it, and the count beside the pips says how many are left. A resource the SRD leaves unlimited — 5e Rage and Wild Shape at 20th — prints **Unlimited** instead of pips.
- **The small line under the name is the rule**: the Bardic Inspiration die for the level, Rage's damage bonus, the Arcane Recovery pool (`3 slot levels`), and when the counter comes back.
- **Rests do the arithmetic.** A short rest returns everything a 5e short-rest resource says, and exactly one use of Rage, Second Wind, Channel Divinity or Wild Shape under 2024 rules; a long rest clears them all. The short-rest summary names what came back.
- **Paper gets the count.** Pips are screen controls, so the printed sheet shows `2 of 3 left` beside the name, and the class/edition line beside the heading is left off.
- **Only the SRD's counters are here.** Neither SRD printing carries a Battle Master — Champion is the fighter's only subclass in both — so superiority dice are not a class resource the sheet can know a maximum for. Track them with **uses** on a feature row: `Superiority dice`, `4`, short rest. The same applies to any homebrew class: an unknown class shows no counters rather than guessed ones, and a Warlock's Pact Magic stays on its own row under the spell slots. Lay on Hands is a pool of hit points rather than a count of uses, so it stays in the feature's notes.

## Spells known and prepared

The Spellcasting card counts the spells on the sheet against what the class and level allow, so a list that has quietly outgrown its class table says so. The allowance is the SRD's own:

| Class | 5e (2014) | 5.5e (2024) |
|---|---|---|
| Bard | knows 4, then 22 at 20th | prepares 4, then 22 at 20th |
| Cleric | prepares WIS modifier + level (25 at 20th with WIS 20) | prepares 4, then 22 at 20th |
| Druid | prepares WIS modifier + level | prepares 4, then 22 at 20th |
| Paladin | prepares CHA modifier + half level, rounded down from 2nd level (15 at 20th with CHA 20) | prepares 2, then 15 at 20th |
| Ranger | knows 2 from 2nd level, then 11 at 20th | prepares 2, then 15 at 20th |
| Sorcerer | knows 2, then 15 at 20th | prepares 2, then 22 at 20th |
| Warlock | knows 2, then 15 at 20th | prepares 2, then 15 at 20th |
| Wizard | prepares INT modifier + level (25 at 20th with INT 20) | prepares 4, then 25 at 20th |

- **Prepared or known is the SRD's distinction, not a setting.** A prepared class counts the spells whose box is ticked, because an unticked spell is one not ready today; a known class counts every level 1+ spell on its list, since a known spell is always available. In 2024 all eight casters prepare.
- **Cantrips have their own column.** In both editions a Bard goes 2 → 3 at 4th → 4 at 10th, a Cleric and Wizard 3 → 4 → 5, a Druid and Warlock 2 → 3 → 4, and a Sorcerer 4 → 5 → 6. Paladins and Rangers have no cantrip allowance in either printing. Cantrips never count against the prepared or known total.
- **The count follows the ability on the card.** The 2014 formulas use the spellcasting ability chosen beside **Ability**, the same one the save DC is built from, so changing it moves the allowance with the DC. A 2024 count does not move with an ability score at all, because that edition prints the number in the class table. A 2014 Paladin has no allowance until 2nd level, so no line appears at 1st.
- **Level-up previews the move.** When the new level changes the prepared or known allowance, the cantrip column or the highest spell level, the dialog lists the old and new numbers before you apply — including a spellcasting ability raised by the Ability Score Improvement chosen in the same dialog, which moves a 2014 allowance. The dialog still doesn't choose the spells: pick them on this card afterwards.
- **A spell above your slots is called out.** Adding a spell whose level is higher than the class's slot table allows at that level asks first — “a level 3 Wizard has no spell slots above level 2” — and only copies it if you confirm, because a feat, item or feature can legitimately grant one early. The library's confirm is a guard, not a lock. A class the SRD gives no slots (a Fighter) is never questioned.
- **It is a warning, not a lock.** The sheet still lets you write down a list over the limit — a magic item, a feature that grants a spell, or a DM's ruling can all do that — but the line reads `— over the limit` so it is never a surprise.
- **A homebrew or unset class shows nothing.** The SRD's eight spellcasting classes are the only ones with a published allowance, so an unknown class gets no line rather than a guessed one.
- **`cast` does the bookkeeping.** The button on each spell row spends the lowest slot that can pay for it — a level 2 slot for a level 1 spell whose 1st-level slots are gone, or a Pact slot when that is high enough and nothing else is — and says which one it took, including `upcast from level 1`. A cantrip spends nothing. A concentration spell also takes the Concentration line (naming the spell it replaced), and a printed duration up to the timer's ceiling starts on the timed-effects list (`up to 1 minute` → 10 rounds); a longer printed duration such as `8 hours` is named in the toast instead of being counted down. The prepared tick is a record rather than a gate, so an unticked spell still casts. A ritual spell skips the slot entirely: its `cast` button says so, spends nothing, and still works with every slot already used, because a ritual takes ten extra minutes the sheet does not track.

## Conditions by edition

The condition list is the same fourteen in both printings, and the sheet shows the rule of the edition the character uses. Most of the wording is shared; these are where the editions actually differ, and where the sheet behaves differently:

| Condition | 5e (2014) | 5.5e (2024) |
|---|---|---|
| Grappled | Speed 0; ends if the grappler is incapacitated or it is moved out of reach | Speed 0 **and disadvantage on attacks against anyone but the grappler**; the grappler can drag it |
| Incapacitated | Can't take actions or reactions | Can't take actions, **bonus actions** or reactions, and can't speak; **disadvantage on Initiative** |
| Invisible | Attacks against it have disadvantage, its own have advantage | The same, **plus advantage on Initiative** |
| Stunned | Incapacitated, **can't move**, speaks only falteringly | Incapacitated, but **movement is no longer stopped** |
| Petrified | Resistance to all damage, immune to poison and disease | Resistance to all damage, **immunity to the Poisoned condition** |
| Charmed | Can't attack the charmer or target them with harmful effects | Can't attack the charmer or target them with **damaging** effects |

- **What changes the die.** Poisoned, Frightened, Blinded, Restrained and Prone put the character's own d20 tests at disadvantage exactly where the SRD does; Restrained also costs Dexterity saves, and Paralyzed, Petrified, Stunned and Unconscious fail Strength and Dexterity saves outright. Under 2024, any incapacitating condition also puts Initiative at disadvantage and Invisible puts it at advantage — 2014 leaves Initiative a plain d20.
- **What only travels with the roll.** A rule that depends on a target the sheet cannot see is printed beside the result instead of changing it: a 2024 Grappled attack says `Disadvantage on attacks against anyone but the grappler`, and a Charmed attack says `Can't attack the charmer`. The sheet never guesses which target you picked.
- **Exhaustion keeps its own stepper** and its own edition: 2014's six cumulative levels (ability check disadvantage, speed halved, attack and save disadvantage, HP maximum halved, speed 0, death) against 2024's −2 to d20 tests and −5 ft of speed per level, with death at 6. The line under the stepper shows the running penalty and the speed it leaves.

## CSV export and import

**Export CSV** downloads `<character>-sheet-YYYY-MM-DD.csv`: one row per entry, with a `Type` column so Excel, Numbers or Google Sheets can filter the five lists apart. It opens as a single sheet with the same column order every time, and the same file comes back in through **Import**:

```csv
Type,Name,Qty,Weight (lb),Total (lb),Spell Level,Prepared,Attack Bonus,Magic,Damage,Proficient,Attuned,Attacks
Inventory,Explorer’s pack,1,59,59,,,,,,,,
Inventory,"Rope, 50 ft",2,10.4,20.8,,,,,,,,
Attack,Eldritch Blast,,,,,,'+7,,1d10+4 force,Yes,,2
Spell,Hex,,,,1,Yes,,,,,,
Spell,Eldritch Blast,,,,0,No,,,,,,
Tool,Thieves’ tools,,,,,,,,,,,
Language,Elvish,,,,,,,,,,,
```

- `Total (lb)` is `Qty` × `Weight (lb)`, rounded to two decimals, matching the carried-weight maths on the sheet. `SUM` it for a total load.
- `Spell Level` is numeric, `0` meaning cantrip, so it sorts and filters properly.
- `Prepared` is `Yes`/`No` for spells and blank everywhere else.
- `Attuned` is `Yes` on an attuned inventory row and blank everywhere else.
- `Attacks` is how many attacks that row makes with one Attack action — `2` for a Fighter with Extra Attack, or for a light weapon swung a second time with two-weapon fighting. It is blank for a single attack, and blank on the other four row types.
- Fields are quoted RFC 4180 style when they contain a comma, quote or newline, and the file starts with a UTF-8 BOM so Excel on Windows reads `’` and accented names correctly. Line endings are CRLF.
- A cell starting with `=`, `+`, `-` or `@` is prefixed with `'` so a spreadsheet keeps it as text instead of running it as a formula. Excel and Sheets hide the apostrophe; it is visible if you open the file in a text editor.

### Importing that file again

**Import** takes a `.csv` as well as a `.json` — it looks at the file, so there is one button and no format switch.

- Rows are matched to the sheet on **Type + Name**, ignoring case. A match updates that row; anything unmatched is added.
- Rows that exist on the sheet but not in the file are **kept**. Deleting something is done on the sheet, not by deleting a spreadsheet line, so an import can never silently remove an item.
- Renaming a row in the spreadsheet adds a new entry instead of renaming; the old one stays, and you can remove it on the sheet.
- Blank numbers keep the value already on the sheet — type `0` to mean zero. Blank `Attack Bonus` / `Damage` cells clear those fields, since "no bonus" is meaningful; a blank `Magic`, `Proficient` or `Attuned` cell keeps what the row already has.
- `Magic` is the weapon's magic bonus (1 for a +1 sword), so a spreadsheet edit does not lose it.
- `Proficient` is `Yes`/`No` on attack rows and blank everywhere else. `No` records a weapon the character is not trained with, so the sheet's derived attack bonus and its sync chip leave the proficiency bonus out; a blank cell keeps whatever the row says, like `Magic`.
- `Attuned` is `Yes`/blank on inventory rows. `No` clears the tick, so a spreadsheet can unattune an item; the three-item cap is a warning on the sheet rather than an import error, so a file never fails to load over it.
- `Attacks` is a count on attack rows: a blank cell keeps the count the row already has, `2` or more sets it, and `1` or `0` clears it back to a single attack. A count outside 1–8 is clamped like every other number.
- `Type` understands `Inventory`, `Attack`, `Spell`, `Tool` and `Language` in any casing (and `Item` / `Items` / `Attacks` / `Spells` / `Tools` / `Languages`); any other type is skipped and counted in the result.
- A `Tool` or `Language` row uses `Name` alone — the other columns are ignored — because those two lists hold a name and nothing else. A name already on the sheet is matched ignoring case, so a row can fix its spelling without adding a duplicate; names the file leaves out stay on the sheet.
- Column order does not matter and extra columns are ignored, so adding your own notes column in the spreadsheet is fine.
- The `'` formula guard is stripped on the way back in, so `'+7` imports as `+7`.
- Import asks first with the counts — "4 matching rows updated, 2 added" — and keeps a restore point under **History**.

CSV carries the five lists only — inventory, attacks, spells, tools and languages. Abilities, skills, saves, hit points, features, currency, timed effects and notes live in the JSON backup, so use **Export JSON** for a full copy and CSV for bulk editing of gear, attacks, spells and proficiencies.

## The SRD data

| | SRD 5.1 (2014) | SRD 5.2.1 (2024) |
| --- | --- | --- |
| Spells | 319 | 339 |
| Weapons | 37 | 38 |
| Armor and shields | 13 | 13 |
| Gear | 187 | 131 |
| Class features | 370 | 281 |
| Feats | 1 | 17 |
| Species choices | 4 | 24 |
| Magic items | 362 | 262 |

Each feature row may also carry a `subclass` field: 95 rows in the 2014 file and 58 in the 2024 one name the subclass they belong to, read from the subclass sections of SRD 5.1 and 5.2.1, and the rows without one are the class's own. That is what lets level-up, catch-up and the guided build offer only the subclass features the sheet has actually chosen, and it is why the Champion's Improved Critical no longer sits in every fighter's list.

The feats each printing carries are in the same payloads. SRD 5.1 prints one — Grappler — and no category for it; SRD 5.2.1 prints seventeen, split into its four categories: four Origin feats (Alert, Magic Initiate, Savage Attacker, Skilled), two General (Ability Score Improvement, Grappler), four Fighting Style and seven Epic Boons. Each row carries its category, prerequisite, whether the printing makes it repeatable, and its benefit text verbatim, which is what the Feats picker shows and what a copied feat keeps in its notes.

The nine species of each printing are the one table kept in `app.js` rather than in the payloads, beside the class, subclass and background tables: `SRD_SPECIES` holds each species' walking speed, darkvision range (0 for none) and named traits with their printed text. It is read straight from the Races chapter of SRD 5.1 and the Species chapter of SRD 5.2.1, which is why a 5.1 dwarf walks 25 ft and a 5.2.1 dwarf walks 30 ft, and why a 5.2.1 dwarf and orc see 120 ft in the dark where a human sees nothing. A homebrew species with the same name shadows the SRD entry, so its own description is the one shown.

The choices under those species live in `srd-origins.js`: the four subraces SRD 5.1 prints, and the twenty-four 2024 lineages, ancestries and legacies, each with its own traits in the printing's words. A 2014 subrace's ability increase is added by the builder on top of its species'; a 2024 choice adds traits (and, for a dragon ancestor or fiendish legacy, the damage type its resistance is built from) but no ability increase, because 5.2.1 puts that in the background.

The magic items are in `srd-items.js`, built from the same open dataset and fetched on demand. Each record keeps its name, type, rarity, whether attunement is required, and the printed description; the 2014 records join the dataset's description paragraphs into one block, and the 2014 attunement flag is read from the printed `requires attunement` line because that file does not carry the boolean the 2024 one does.

Both edition payloads come from the open [5e-database](https://github.com/5e-bits/5e-database) dataset and are reshaped into one flat record per entry. The 2024 file is then diffed against the SRD 5.2.1 text. Corrections include:

- Weapon weights and costs: mace 4 lb, spear 3 lb / 1 gp, pike 18 lb, trident 1d8 versatile 1d10, sling bludgeoning, hand crossbow 3 lb / 75 gp, longbow 50 gp, javelin 5 sp, dart 5 cp. Musket (500 gp) and pistol (250 gp) are present; the net is no longer a weapon and appears under gear.
- Armor: hide is Medium, chain shirt 20 lb, `Half Plate Armor`, shield as its own category.
- 21 gear rows.
- Nine spells (Guidance, Resistance, Sorcerous Burst, Divine Smite, Searing Smite, Find Steed, Contagion, Power Word Heal, Power Word Kill) whose components had been parsed into the range field.
- Line-break artefacts from the PDF: `10foot` → `10-foot`, `lev- els` → `levels`, and similar splits.
- Missing Ability Score Improvement features at the levels each class gains them (Barbarian/Bard/Cleric/Druid/Monk/Paladin/Ranger/Sorcerer/Warlock/Wizard 4/8/12/16, Fighter 4/6/8/12/14/16, Rogue 4/8/10/12/16).
- Missing class features the SRD prints at a fixed level. Every 2024 class was re-checked against the class tables in SRD 5.2.1, which added Rogue Expertise at level 6, Bard Expertise at level 9, Fighter Action Surge at level 17 and Indomitable at levels 13 and 17 (named for the number of uses the SRD gives), Sorcerer Metamagic at levels 10 and 17, and the level 7/8/9 Mystic Arcanum rows a Warlock gains at levels 13/15/17. Every 2014 class was then checked the same way against the tables in SRD 5.1: all twelve already matched the printed rows, and the manifest now also covers the scaling rows the table prints — Fighter Indomitable at 13 and 17, Barbarian Brutal Critical at 13 and 17, the Cleric's Destroy Undead at 8/11/14/17 and Channel Divinity at 6, the Monk's fixed-level features, the Ranger's Favored Enemy and Natural Explorer tiers, the Warlock's 7th and 8th Mystic Arcanum, and the Bard's Song of Rest and Bardic Inspiration dice. `tools/verify-srd.js` asserts a manifest of signature features per class per edition, so a dropped row fails the build instead of quietly shortening the level-up list.

One known limit of the source data, kept as-is:

- **Some 2024 cast times are full sentences** ("Reaction, which you take when…") rather than the normalised "Reaction". The text is accurate; it just makes those rows long.

### Verifying the data

```
node tools/verify-srd.js
```

Checks the JSON payload, required fields per entry type, duplicate names, Ability Score Improvement coverage, the signature class-feature manifest (every class, both editions, by name and level), the subclass tags (every subclass feature in both printings, by name, level and owner, and no tag anywhere else), the feat lists (every feat in both printings, by name, category and prerequisite, and no unexpected row), the upcast steps (the printed dice and how many slot levels one step covers, for every damage or healing spell in both printings), the 5.1 higher-level paragraphs (all 92, by name, so a dropped one cannot read short), the two bracketed **sic** notes that mark the lines SRD 5.1 prints garbled (each must carry its note, and no other spell may), and the scraped-text artefacts above. Exits non-zero and lists every problem it finds. It needs Node but no packages, and it reads the files directly without a browser.

### Verifying the maths

```
node tools/test-rules.js
```

Checks every skill against every level, ability score and proficiency rank (32,400 combinations) against an independent oracle written from the rules, then adds the skill→ability mapping, the proficiency-bonus bands, passive Perception, the condition list with its rules in both printings and the rules that differ between them, the conditional caveats that ride with a roll, the exhaustion line under each edition, the concentration save DC (10 or half the damage taken), one d20 test per attack from a fixed roll, the sum written under a pinned roll for every die and modifier, the timed-effect countdown, the weapon-property and spell-stat lines, the keep-highest and drop-lowest grammar (including a keep count past the dice thrown and every expression the older grammar took), the session journal's kinds, timestamps, 300-entry cap and the size a full one takes, a quantity step, the `normalize()` clamps, the class-resource tables, and the spell allowances — every casting class at 1st, 5th, 10th, 15th and 20th of both editions, the 2014 ability-modifier formulas and their minimum of one, the cantrip columns, and how a prepared list, a known list and a malformed row are counted — every class at every level of both editions, the breakpoint values for each counter, how a short rest refills a partial one, and how a spend is clamped. The level-up checks cover the ASI choice — +2 to one ability, +1 to two, an incomplete choice, the same ability twice, and the 20 cap — and the allowance a level would write, including a 2014 Paladin's first level and a spellcasting modifier raised by the ASI. Origin increases are checked for all nine 2014 species, both 2024 background splits, duplicate and missing choices, and the final builder scores; the spell guard is checked against the slot tables from 1st to 20th for full, half and pact casters. The magic-item files are checked for both editions' counts, their type, rarity, attunement and printed text, the XP table and its progress arithmetic, and the edition's name for inspiration. The species choices are checked by name, edition and species — the four 2014 subraces, the twenty-four 2024 lineages, their traits, darkvision and resistance data, and the Hill Dwarf's extra +1 WIS on top of its species — and weapon mastery, the ordinal a level is written with, and the level each class's subclass picker opens are checked against the class tables. It also checks the subclass tags: a feature reaches its own subclass and no other, the class's own features reach every subclass, catch-up follows the same rule, the SRD's subclass names follow the edition on the sheet, and a name from the other printing is recognised as a rename rather than a subclass with no features. Feats are checked the same way a feat row is built: its category and prerequisite line, and the note a copied feat carries onto the sheet. The species table is checked the same way — both printings' nine species, every walking speed, every darkvision range, every named trait carrying its text, and that choosing a species fills an untouched Speed box while a typed number survives. The functions are read out of `app.js` at run time, so the test cannot drift from the shipped code; if a function it needs is renamed or restructured the test fails loudly instead of passing empty. Exits non-zero, needs Node but no packages.

### Verifying the homebrew importer

```
node tools/test-homebrew.js
```

Round-trips a pack of all seven types through JSON and CSV, checks header aliasing and column-order independence, the per-row validation reasons (including a subclass's required class and an unknown skill), the type + name merge, the level and AC clamps, the homebrew rows the builder gains, the species/subclass skill, tool and language grants and their removal rules, and that a sheet export carries only the entries its rows and identity use. Exits non-zero, needs Node but no packages.

### Verifying the offline install

```
node tools/test-offline.js
```

Checks that `sw.js` parses, that its cache name carries the current app version (so a release rotates the cache instead of serving its first contents forever), that every precached file still exists, that the network fetch revalidates instead of reading the HTTP cache (so a reload cannot pair new scripts with an old stylesheet), that the two fonts are fetched into the font cache on install, that `index.html` links the manifest and registers the worker, and that each icon in the manifest is a real PNG at exactly the size it claims. Exits non-zero, needs Node but no packages.

## Licensing

The SRD 5.1 and SRD 5.2.1 text is © Wizards of the Coast LLC, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Attribution appears in the app footer and in the header of each data file. The application code in this repository has no separate license file.

## Repository

- Source: https://github.com/adambeltz2/DnD-Character-Sheets (`main`)
- Hosted: https://adambeltz2.github.io/DnD-Character-Sheets/ (GitHub Pages, published from `main` / repo root)
- [BACKLOG.md](BACKLOG.md) — what is next, why it matters and how it will be checked

Every push to `main` republishes the site within a minute or two. Pages caches `app.js` and `styles.css` for several minutes, so if a change seems to be missing, hard-refresh with Ctrl/Cmd+Shift+R. Nothing needs building — the committed files are the site.

Every push also runs the five checks — `tools/test-rules.js`, `tools/test-csv.js`, `tools/test-homebrew.js`, `tools/verify-srd.js` and `tools/test-offline.js` — in GitHub Actions (`.github/workflows/tests.yml`), so a broken sheet cannot quietly reach the published site.

`DnD-Character-Sheets.bundle` holds the original commit `6f024c0`, which predates the current history. To read that history:

```
git clone DnD-Character-Sheets.bundle original-history
```

Cloning a bundle points `origin` at the bundle file, so reset the remote before pushing anything from that clone.
