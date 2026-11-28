# Solo D&D Character Sheet

A single-page character sheet for one character. Plain HTML, CSS and JavaScript — no build step, no dependencies, no server required.

## Files

| File | What it is |
| --- | --- |
| `index.html` | The page shell. Open this. |
| `styles.css` | All styling, including responsive layout. |
| `app.js` | State, derived math, rendering, events, autosave. |
| `srd-2014.js` | Bundled SRD 5.1 data (spells, weapons, armor, gear, features). |
| `srd-2024.js` | Bundled SRD 5.2 data, corrected against the SRD 5.2.1 text. |
| `shots/` | Reference screenshots (not used by the app). |
| `DnD-Character-Sheets.bundle` | Git bundle holding the exact commit `6f024c0` on `main`. |

The two SRD files are loaded lazily by `app.js` — the sheet works without them, and the SRD library buttons appear once the data is available.

## Running it

Simplest: double-click `index.html`.

If your browser is strict about local files, serve the folder instead:

```
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Using it

- Everything autosaves to this browser's localStorage (key `solo-dnd-sheet-v1`), so it survives closing the tab but not clearing site data or switching browsers.
- **Export** / **Import** move the sheet between browsers as JSON.
- **History** / **Undo** keeps the last 20 checkpoints; a checkpoint is taken before New sheet or an import, after 20 seconds idle, and every 60 seconds of editing.
- **5e / 5.5e** switches the ruleset: dataset, weapon mastery, exhaustion (−2 per level in 2024), and long-rest Hit Dice.
- SRD entries are copied into the sheet and then tagged as homebrew once you edit them (gold left edge).

## Pushing to GitHub

Target: https://github.com/adambeltz2/DnD-Character-Sheets (public, currently empty).

### Option A — push the exact commit (recommended)

Keeps commit `6f024c0` with its history intact:

```
git clone DnD-Character-Sheets.bundle DnD-Character-Sheets
cd DnD-Character-Sheets
git remote set-url origin https://github.com/adambeltz2/DnD-Character-Sheets.git
git push -u origin main
```

Cloning a bundle points `origin` at the bundle file, which is why the remote is reset before pushing. Verify with:

```
git ls-remote origin main
```

### Option B — copy the files into a fresh clone

Produces a new commit with a different SHA:

```
git clone https://github.com/adambeltz2/DnD-Character-Sheets.git
cp -r app.js index.html styles.css srd-2014.js srd-2024.js shots README.md DnD-Character-Sheets/
cd DnD-Character-Sheets
git add -A
git commit -m "Add solo D&D character sheet with SRD 2014/2024 library"
git push origin main
```

## Notes on the SRD data

The 2024 dataset was diffed field by field against the official SRD 5.2.1 PDF. Corrections include weapon weights and costs (mace 4 lb, spear 3 lb / 1 gp, pike 18 lb, trident 1d8 versatile 1d10, sling bludgeoning, hand crossbow 3 lb / 75 gp, longbow 50 gp, javelin 5 sp, dart 5 cp), armor (hide is Medium, chain shirt 20 lb, `Half Plate Armor`, shield category), and 21 gear rows. The 2014 dataset is still as published upstream and has not been audited the same way.
