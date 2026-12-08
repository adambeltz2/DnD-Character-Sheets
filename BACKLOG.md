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

### 1. Two 5.1 higher-level lines are garbled in the SRD itself (S)

**Why.** 1.61.0 carried the last 36 "At Higher Levels" paragraphs verbatim, and
two of them are broken in the source document: *animal friendship* prints "you
can affect one additional beast t level above 1st", and *animal messenger*
prints "a spell slot of 3nd level". Both are what SRD 5.1 actually says, and
the data keeps them that way rather than inventing wording, but a reader will
report them as this app's typo.

**Done when.** Either the two lines carry a visible note that the source prints
them that way, or the project decides to correct them and says so in the README.

### 2. A higher-slot step that is not damage is text only (S)

**Why.** Every 5.1 damage and healing step now rolls, and the rest of the
paragraphs are carried as text, but the sheet stops there: *magic weapon*'s
+2/+3, *aid*'s extra 5 hit points, *sleep*'s and *color spray*'s extra dice,
*dispel magic*'s and *counterspell*'s slot comparison are all still applied by
hand.

**Done when.** Either the row says what the slot buys (a line on the `cast`
toast for the spells whose step is known) or the README says plainly that only
damage and healing steps are applied.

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

### Import an existing character (L)

Most players arrive with a sheet somewhere else. A mapping for common exports
(D&D Beyond JSON, Foundry) would remove the retyping that loses people, but the
formats are unofficial and move. This app's own share link (the sheet deflated
into the URL hash) now covers handing a character to the DM; an external
importer is still the open piece, and needs a decision on how much of another
product's unofficial format to track.

## Later / parked

- Encumbrance beyond the carried-weight line and capacity.
- A pack-sharing link for homebrew libraries.
