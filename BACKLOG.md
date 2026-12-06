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
| 1.46.0 | `cast` on each spell row: spends the slot, sets concentration, starts the duration; keyboard shortcuts and a skip link |
| 1.45.0 | A DC reads a skill or save as success/failure on the card and log; `− HP` / `+ HP` applies a rolled number, temp HP first |
| 1.44.0 | Four attack totals stay on one row; every d20 log line ends on its total |
| 1.43.0 | The pinned card draws at most four dice and counts the rest in `+N more` |
| 1.42.0 | Drawn d20 and written arithmetic on the pinned card |
| 1.41.0 | A save that would overwrite another tab's sheet is refused; restore points merge on write |
| 1.40.0 | Start screen: guided build, blank sheet, import |

## Next

### 1. Sheet audit panel (S)

**Why.** Over-attunement, slots above the class table, attack rows drifted from
your scores, missing class features and an over-full spell list each exist as
their own warning somewhere on the sheet and are invisible until you look at
that card. One list of what the sheet thinks is wrong is a five-second check
before a session instead of a surprise mid-fight.

**Done when.** A panel (or a toolbar button opening one) lists every warning the
existing helpers already produce — `attunementOver`, `attackDrift`,
`missingClassFeatures`, `spellCount` vs `spellLimit`, slots vs `slotPlan` — and
each line links to or names the card it came from. Empty state says the sheet is
clean. `tools/test-rules.js` covers the collection function against a sheet with
several faults and one with none.

**Notes.** This is a read-only view: it must not fix anything by itself, so it
can reuse the existing helpers without new rules.

### 2. Dice grammar: keep highest, drop lowest (S)

**Why.** The Dice card is the free-form tool, but the two most common free-form
rolls in the edition cannot be typed: 4d6-drop-lowest for ability scores and
2d20-keep-highest for advantage outside a skill or save.

**Done when.** `parseDice` accepts `4d6kh3`, `2d20kh1`, `4d6dl1` (and `kl`/`dh`
spellings), logs the kept dice solid and the discarded ones in brackets the way
the advantage card does, and `tools/test-rules.js` covers the arithmetic,
including a keep count larger than the dice thrown. Everything the current
grammar accepts still parses identically.

### 3. New-version prompt (S)

**Why.** The service worker is keyed by version but a tab can keep running an
older build after a release — it happened repeatedly while verifying 1.43–1.46
— and a reader has no way to know a fix is waiting. The next bug report can be
about a bug that is already fixed.

**Done when.** A newly installed worker is detected, the page offers "A new
version is ready — reload", and reloading shows the new footer version. Verified
by bumping the version in a local copy, loading the page, and seeing the prompt.

**Notes.** Do not reload automatically: the sheet may have unsaved input.

### 4. Session journal (M)

**Why.** The roll log holds eight lines and is cleared; rests, level-ups and HP
changes leave no trace. A table wants a recap at the start of the next session,
and restore points capture state, not story.

**Done when.** Every rest, level-up, slot spend, HP change and roll can be
written as a compact, timestamped entry; the journal survives a reload, is
capped (oldest dropped) and can be printed and cleared, with clearing kept
separate from the roll log. Storage size is checked with a long session so a
campaign cannot fill the store.

### 5. Mobile pass for the pinned card (S)

**Why.** The card is fixed at bottom-right, 330px wide. On a phone it covers the
roll button that produced it, and the sheet is most likely to be read on a phone
at a table.

**Done when.** At 360px wide the card never covers the control that opened it
(it docks full-width at the bottom, or shrinks), the close button is reachable,
and the log's `− HP` / `+ HP` buttons keep their 44px touch target. Checked at
360, 414 and 768px wide.

### 6. Print pack: spells and features on their own page (M)

**Why.** A filled caster's spell list and features run past the two-column sheet;
the printed page is where a table actually reads them.

**Done when.** Print adds spell and feature cards on their own pages (name,
level, tags, one-line summary), balanced across pages, with the SRD credit kept
once. The existing sheet pages are unchanged.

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
formats are unofficial and move. A smaller first step is a share link made from
this app's own export (deflated into the URL hash), which gives the same
"hand my character to the DM" benefit with no third-party format to track.

## Later / parked

- Encumbrance beyond the carried-weight line and capacity.
- Rolling a spell's own attack or damage from its row (needs a per-spell
  formula, which the SRD data carries as `dice`).
- Per-spell `cast` for rituals without spending a slot.
- Undo a single action (restore points are the current answer).
- A pack-sharing link for homebrew libraries.
