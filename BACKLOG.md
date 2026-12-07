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

### 1. Roll a spell's own attack and damage from its row (S)

**Why.** The SRD data already carries a `dice` formula and a spell-attack flag,
so the sheet can roll a fire bolt's d20 or a fireball's 8d6 without retyping
the formula on an attack row. Today every spell needs a hand-made row to roll.

**Done when.** A spell row from the SRD that has a damage formula carries
`atk` and `dmg` buttons beside `cast`; `atk` rolls the sheet's spell attack
bonus through the pinned card and the Dice log, `dmg` rolls the formula, and
both print nothing on paper. A hand-written spell keeps just `cast`.

### 2. Cast a ritual without spending a slot (S)

**Why.** `cast` spends a slot and starts the duration, but a ritual is cast
without a slot — and the SRD marks its rituals. Casting one today costs a slot
the character never spent.

**Done when.** A ritual spell's `cast` button says so (its tooltip names the
ritual) and the cast spends no slot and logs `cast as a ritual`; a ritual whose
class has no slots left can still be cast.

### 3. Balance the printed spell and feature page (M)

**Why.** The print pack flows one column at a time, so a long spell list leaves
the second column short and pushes the feature list to another page.

**Done when.** The two blocks balance across the page instead of filling one
column first, with no row split across a page break.

## Needs a decision

### Multiple characters (L)

The product is deliberately one character per browser. Two PCs, or a shared
laptop, currently means exporting and importing, and importing replaces the
sheet. Doing this changes storage, restore points and the cross-tab rules that
were just hardened. Decide the product shape (one sheet with slots, or a list)
before writing code; do not start from the storage layer.

### Import an existing character (L)

Most players arrive with a sheet somewhere else. A mapping for common exports
(D&D Beyond JSON, Foundry) would remove the retyping that loses people, but the
formats are unofficial and move. This app's own share link (the sheet deflated
into the URL hash) now covers handing a character to the DM; an external
importer is still the open piece, and needs a decision on how much of another
product's unofficial format to track.

## Later / parked

- Encumbrance beyond the carried-weight line and capacity.
- Rolling a spell's own attack or damage from its row (needs a per-spell
  formula, which the SRD data carries as `dice`).
- Per-spell `cast` for rituals without spending a slot.

- A pack-sharing link for homebrew libraries.
