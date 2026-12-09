# Backlog

What is next for Adventurer's Ledger, written down so it can be reviewed and
ranked instead of remembered.

Each item says **why** it matters, **done when** it is finished (the check that
proves it), and how big it is. Sizes are one release in this repository's style:
**S** a few hours, **M** a day, **L** several days.

This file is the record. When something ships, move it to **Shipped** with the
version it landed in. When an item's scope changes, change it here before
changing the code.

## Shipped recently

| Version | Change |
|---|---|
| 1.63.0 | A higher slot that buys targets, a duration, a summon or a flat number is declared text only on the `cast` toast and in the README, while damage and healing steps keep rolling |
| 1.62.0 | The two 5.1 higher-level lines the book itself prints garbled stay word for word, each with a bracketed **sic** note giving the reading they mean, and the data check keeps both notes in place |
| 1.61.0 | All 92 of 5.1's higher-level paragraphs are carried, a step on a die the formula does not roll is added as its own term, and 2024 ice knife rolls every part of its printed damage |
| 1.60.0 | The printed spell and feature page shares one balanced two-column flow, and 5.1's damage spells carry their printed upcast steps |
| 1.59.0 | A spell's damage rolls at the slot its cast just spent, one printed upcast step per slot level |
| 1.58.0 | A cantrip's damage roll uses the die the character's level grants |
| 1.57.0 | A spell row rolls its own attack and printed damage, and a ritual casts without spending a slot |
| 1.56.0 | Journal search and kind filter that narrow the card and the printed journal, while the recap keeps counting the whole session |
| 1.55.0 | Undo cannot reach across a replaced sheet, share links are bounded before they are decompressed, and the session recap counts slot spends, condition changes and item uses |
| 1.54.0 | One-action **Undo** and Ctrl/Cmd+Z, **Share** links that carry the sheet, restore points that leave the journal alone |
| 1.53.0 | Print pack: spells and features on a page of their own, in two columns, with the SRD credit once |
| 1.52.0 | Journal sessions and a recap line, the events it was missing, Markdown export, and the whole journal on paper |
| 1.51.0 | The pinned card docks on a phone, the worker revalidates so a release never mixes builds, and the fonts are cached on install |
| 1.50.0 | Session journal: rests, level-ups, casts, HP changes and rolls, timestamped, saved, printed and cleared |
| 1.49.0 | A tab running an older build is told a release is waiting and offers a reload |
| 1.48.0 | Dice grammar takes keep-highest and drop-lowest (`4d6kh3`, `2d20kh1`, `4d6dl1`, `kl`/`dh`) |
| 1.47.0 | Read-only **Audit** panel: every warning the sheet can produce, in one list, each linking to its card |
| 1.46.0 | `cast` on each spell row: spends the slot, sets concentration, starts the duration; keyboard shortcuts and a skip link |
| 1.45.0 | A DC reads a skill or save as success/failure on the card and log; `− HP` / `+ HP` applies a rolled number, temp HP first |
| 1.44.0 | Four attack totals stay on one row; every d20 log line ends on its total |
| 1.43.0 | The pinned card draws at most four dice and counts the rest in `+N more` |
| 1.42.0 | Drawn d20 and written arithmetic on the pinned card |
| 1.41.0 | A save that would overwrite another tab's sheet is refused; restore points merge on write |
| 1.40.0 | Start screen: guided build, blank sheet, import |

## Next

Ranked by value on 2026-12-09. Each one is a release of its own; only the first
still needs a decision before code.

### 1. Import a character from another sheet (L)

Most players arrive with a sheet somewhere else. A mapping for common exports
(D&D Beyond JSON, Foundry) would remove the retyping that loses people, but the
formats are unofficial and move. **Decide first:** which format to track, and
how much of it. D&D Beyond JSON is the smallest useful slice; this app's own
share link (the sheet deflated into the URL hash) already covers handing a
character to the DM.

**Done when.** A saved D&D Beyond JSON file opens into a sheet that agrees with
the source on name, class, level, scores, HP, AC, skills, attacks and spells,
and every field it could not map is named in the result instead of dropped.

### 2. A companion and summon card (M)

The sheet counts Wild Shape uses and prints the conjure spells, but the
creature itself has nowhere to live: a familiar, a beast companion, a conjured
animal or the druid's current form needs HP, AC, an attack and a place to tick
damage. Today that is scrap paper beside a sheet that knows everything else.

**Done when.** A card holds a name, AC, HP and maximum, an attack line and a
note for each companion; damage ticks off there; the list saves with the sheet,
prints, and the card is left off while there are none.

### 3. Costly spell components (S)

*Identify* consumes a 100 gp pearl and *revivify* a 300 gp diamond, but a cast
changes neither the pack nor the coin, so the audit cannot warn that the
diamond is gone. The one rule that matters at 0 HP is the one the sheet forgets.

**Done when.** A cast of a spell whose printed text names a valued component
spends it from the pack or says in the toast which component is missing, and an
older sheet without component notes still loads.

### 4. A screen-reader pass (S)

Print and contrast are strong, but many pips and icon buttons read as a bare
“+” or “×”, and the grid of inputs gives a reader little to announce. It is
small, checkable, and nothing else on the sheet helps a blind player.

**Done when.** Every control the sheet draws has an accessible name, the pip
rows announce what they count and their state, and a pass with a screen reader
reaches HP, a slot, a save, a spell and the journal without a pointer.

## Needs a decision

### Multiple characters (L)

The product is deliberately one character per browser. Two PCs, or a shared
laptop, currently means exporting and importing, and importing replaces the
sheet. Doing this changes storage, restore points and the cross-tab rules that
were just hardened. Decide the product shape (one sheet with slots, or a list)
before writing code; do not start from the storage layer.

### The journal and the Dice card's d20 tests (S)

**Why.** The journal card promises that a roll writes a line, and the recap
counts rolls, but only damage and formula rolls (`addRoll`) are written. A
skill, save, attack or initiative roll lands in the Dice card's scratch log and
nowhere else, so a recap of a fight counts the damage and none of the attacks.
Found while adding the spell-row attack roll in 1.57.0.

**Done when.** Either every d20 test is journalled (with a kind the filter can
hide) or the card and the README say plainly that the journal keeps damage and
formula rolls only.

Decide which first: journaling all eighteen skills plus every save and attack
could bury a session in roll lines, which is why this was left out.

## Later / parked

- Restate a non-damage higher-slot step as a number on the spell row (*aid*'s +5,
  *magic weapon*'s +2/+3) instead of pointing at the text. Parked because a
  second hand-maintained copy of the printed paragraph is what drifts; the row
  would need the same checked-list treatment as the upcast steps.
- Encumbrance beyond the carried-weight line and capacity.
- A pack-sharing link for homebrew libraries.
