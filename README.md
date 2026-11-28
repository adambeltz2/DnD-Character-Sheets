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
| `srd-2014.js` | Bundled SRD 5.1 data (spells, weapons, armor, gear, features). |
| `srd-2024.js` | Bundled SRD 5.2 data, corrected against the SRD 5.2.1 text. |
| `tools/verify-srd.js` | Data validator. `node tools/verify-srd.js`. |
| `DnD-Character-Sheets.bundle` | Git bundle preserving the original commit `6f024c0` and its history on `main`. |

The two SRD files are loaded lazily by `app.js` — the sheet works without them, and the SRD library buttons appear once the data is available.

## Running it

Either open the [hosted copy](https://adambeltz2.github.io/DnD-Character-Sheets/) above, or run it locally. Simplest local option: double-click `index.html`.

If your browser is strict about local files, serve the folder instead:

```
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Using it

- Everything autosaves to this browser's localStorage (key `solo-dnd-sheet-v1`), so it survives closing the tab but not clearing site data or switching browsers.
- **Export** / **Import** move the sheet between browsers as JSON, and are the only thing that survives clearing site data. Exports are named `<character>-sheet-YYYY-MM-DD.json` so a new backup never overwrites an older one. Import asks before replacing the current sheet, keeps a restore point under **History**, and refuses files that are not a sheet.
- **History** / **Undo** keeps the last 20 checkpoints; a checkpoint is taken before New sheet or an import, after 20 seconds idle, and every 60 seconds of editing.
- **Print** renders the sheet for paper: white background, no buttons or dice tray, ruled input lines, two balanced columns, and the SRD credit kept in the footer. It comes out as two A4 pages, or three on Letter. Ctrl/Cmd+P works too.
- **5e / 5.5e** switches the ruleset: dataset, weapon mastery, exhaustion (−2 per level in 2024), and long-rest Hit Dice.
- The footer shows the app version (`v1.0.0`), on screen and on the printed sheet, so a bug report or a paper copy can say which build it came from.
- SRD entries are copied into the sheet and then tagged as homebrew once you edit them (gold left edge).

## The SRD data

| | SRD 5.1 (2014) | SRD 5.2.1 (2024) |
| --- | --- | --- |
| Spells | 319 | 339 |
| Weapons | 37 | 38 |
| Armor and shields | 13 | 13 |
| Gear | 187 | 131 |
| Class features | 370 | 271 |

Both files come from the open [5e-database](https://github.com/5e-bits/5e-database) dataset and are reshaped into one flat record per entry. The 2024 file is then diffed against the SRD 5.2.1 text. Corrections include:

- Weapon weights and costs: mace 4 lb, spear 3 lb / 1 gp, pike 18 lb, trident 1d8 versatile 1d10, sling bludgeoning, hand crossbow 3 lb / 75 gp, longbow 50 gp, javelin 5 sp, dart 5 cp. Musket (500 gp) and pistol (250 gp) are present; the net is no longer a weapon and appears under gear.
- Armor: hide is Medium, chain shirt 20 lb, `Half Plate Armor`, shield as its own category.
- 21 gear rows.
- Nine spells (Guidance, Resistance, Sorcerous Burst, Divine Smite, Searing Smite, Find Steed, Contagion, Power Word Heal, Power Word Kill) whose components had been parsed into the range field.
- Line-break artefacts from the PDF: `10foot` → `10-foot`, `lev- els` → `levels`, and similar splits.
- Missing Ability Score Improvement features at the levels each class gains them (Barbarian/Bard/Cleric/Druid/Monk/Paladin/Ranger/Sorcerer/Warlock/Wizard 4/8/12/16, Fighter 4/6/8/12/14/16, Rogue 4/8/10/12/16).

Two known limits of the source data, kept as-is:

- **Subclass features sit in the class feature list.** Entries such as Frenzy or Improved Critical are subclass features with no subclass field to say so, so the library labels them with the base class and level only.
- **Some 2024 cast times are full sentences** ("Reaction, which you take when…") rather than the normalised "Reaction". The text is accurate; it just makes those rows long.

### Verifying the data

```
node tools/verify-srd.js
```

Checks the JSON payload, required fields per entry type, duplicate names, Ability Score Improvement coverage, and the scraped-text artefacts above. Exits non-zero and lists every problem it finds. It needs Node but no packages, and it reads the files directly without a browser.

## Licensing

The SRD 5.1 and SRD 5.2.1 text is © Wizards of the Coast LLC, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Attribution appears in the app footer and in the header of each data file. The application code in this repository has no separate license file.

## Repository

- Source: https://github.com/adambeltz2/DnD-Character-Sheets (`main`)
- Hosted: https://adambeltz2.github.io/DnD-Character-Sheets/ (GitHub Pages, published from `main` / repo root)

Every push to `main` republishes the site within a minute or two. Pages caches `app.js` and `styles.css` for several minutes, so if a change seems to be missing, hard-refresh with Ctrl/Cmd+Shift+R. Nothing needs building — the committed files are the site.

`DnD-Character-Sheets.bundle` holds the original commit `6f024c0`, which predates the current history. To read that history:

```
git clone DnD-Character-Sheets.bundle original-history
```

Cloning a bundle points `origin` at the bundle file, so reset the remote before pushing anything from that clone.
