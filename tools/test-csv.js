#!/usr/bin/env node
/**
 * Round-trip checks for the CSV export/import pair.
 *
 *   node tools/test-csv.js
 *
 * The functions under test are read straight out of app.js, so the test cannot
 * drift from the shipped code. Exits non-zero on any failure.
 */

const fs = require('fs');
const path = require('path');

const source = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');

function endOfStatement(start) {
  let depth = 0;
  let quote = null;
  for (let i = start; i < source.length; i += 1) {
    const char = source[i];
    if (quote) {
      if (char === '\\') i += 1;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'" || char === '`') quote = char;
    else if (char === '{' || char === '[' || char === '(') depth += 1;
    else if (char === '}' || char === ']' || char === ')') depth -= 1;
    else if (char === ';' && depth === 0) return i + 1;
  }
  throw new Error('unterminated declaration');
}

function constDeclaration(name) {
  const marker = `const ${name} =`;
  const start = source.indexOf(marker);
  if (start === -1) throw new Error(`could not find "${marker}" in app.js`);
  return source.slice(start, endOfStatement(start));
}

function functionDeclaration(name) {
  const marker = `function ${name}(`;
  const start = source.indexOf(marker);
  if (start === -1) throw new Error(`could not find "${marker}" in app.js`);
  let depth = 0;
  let quote = null;
  for (let i = source.indexOf('{', start); i < source.length; i += 1) {
    const char = source[i];
    if (quote) {
      if (char === '\\') i += 1;
      else if (char === quote) quote = null;
      continue;
    }
    // Comments and regex literals can hold quotes or braces; skip both.
    if (char === '/' && source[i + 1] === '/') {
      i = source.indexOf('\n', i);
      if (i === -1) break;
      continue;
    }
    if (char === '/' && source[i + 1] === '*') {
      i = source.indexOf('*/', i) + 1;
      continue;
    }
    if (char === '/') {
      let j = i + 1;
      let closed = false;
      for (; j < source.length && source[j] !== '\n'; j += 1) {
        if (source[j] === '\\') j += 1;
        else if (source[j] === '/') { closed = true; break; }
      }
      if (closed) { i = j; continue; }
    }
    if (char === '"' || char === "'" || char === '`') quote = char;
    else if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`unterminated "${marker}" in app.js`);
}

const api = eval([
  constDeclaration('num'),
  constDeclaration('clamp'),
  constDeclaration('uid'),
  constDeclaration('round2'),
  constDeclaration('CSV_COLUMNS'),
  constDeclaration('ATTACKS_PER_ACTION_MAX'),
  constDeclaration('csvBool'),
  constDeclaration('CSV_TYPE_ALIASES'),
  functionDeclaration('csvCell'),
  functionDeclaration('csvRows'),
  functionDeclaration('parseCsv'),
  functionDeclaration('csvValue'),
  functionDeclaration('attackProficient'),
  functionDeclaration('attackCount'),
  functionDeclaration('applyCsv'),
  'const api = {',
  '  num, clamp, uid, round2, CSV_COLUMNS, csvBool, CSV_TYPE_ALIASES,',
  '  csvCell, csvRows, parseCsv, csvValue, attackProficient, ATTACKS_PER_ACTION_MAX, attackCount, applyCsv,',
  '};',
  'api;',
].join('\n'));

for (const name of ['num', 'clamp', 'uid', 'round2', 'csvCell', 'csvRows', 'parseCsv', 'csvValue', 'csvBool', 'CSV_COLUMNS', 'attackProficient', 'ATTACKS_PER_ACTION_MAX', 'attackCount', 'applyCsv']) {
  if (typeof api[name] === 'undefined') throw new Error(`extraction returned no value for ${name}`);
}

/* ---------------------------------------------------------------- */

let checks = 0;
const failures = [];

function eq(label, actual, expected) {
  checks += 1;
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) failures.push(`${label}\n    got      ${a}\n    expected ${b}`);
}

function ok(label, condition, detail = '') {
  checks += 1;
  if (!condition) failures.push(`${label}${detail ? `\n    ${detail}` : ''}`);
}

const EMPTY = () => ({ inventory: [], attacks: [], spellcasting: { spells: [] } });

const SHEET = () => ({
  inventory: [
    { id: 'i1', name: 'Chain mail', qty: 1, weight: 55 },
    { id: 'i2', name: 'Potion, healing', qty: 3, weight: 0.5 },
    { id: 'i3', name: 'Wand of "Zap"', qty: 1, weight: 1 },
    { id: 'i4', name: 'Rope (50 ft)', qty: 2, weight: 10 },
  ],
  attacks: [
    { id: 'a1', name: 'Longsword', bonus: '+4', magic: 2, damage: '1d8+2 slashing' },
    { id: 'a2', name: 'Dagger', bonus: '+7', damage: '1d4+4 piercing' },
  ],
  spellcasting: {
    spells: [
      { id: 's1', name: 'Fire Bolt', level: 0, prepared: true },
      { id: 's2', name: 'Cure Wounds', level: 1, prepared: false },
    ],
  },
});

const serialise = (rows) => `${rows.map((row) => row.map(api.csvCell).join(',')).join('\r\n')}\r\n`;
const roundTrip = (sheet, bom = false) => {
  const text = serialise(api.csvRows(sheet));
  return api.parseCsv(bom ? `\uFEFF${text}` : text);
};

/* 1. Every field survives the round trip. */
{
  const sheet = SHEET();
  const rows = api.parseCsv(serialise(api.csvRows(sheet)));
  const target = EMPTY();
  const counts = api.applyCsv(target, rows);

  eq('round trip adds every row', [counts.added, counts.updated, counts.skipped], [8, 0, 0]);
  eq('inventory names survive commas and quotes', target.inventory.map((item) => item.name), sheet.inventory.map((item) => item.name));
  eq('inventory quantities survive', target.inventory.map((item) => item.qty), [1, 3, 1, 2]);
  eq('inventory weights survive', target.inventory.map((item) => item.weight), [55, 0.5, 1, 10]);
  eq('attack names survive', target.attacks.map((attack) => attack.name), ['Longsword', 'Dagger']);
  eq('attack bonuses survive', target.attacks.map((attack) => attack.bonus), ['+4', '+7']);
  eq('attack damage survives', target.attacks.map((attack) => attack.damage), ['1d8+2 slashing', '1d4+4 piercing']);
  eq('magic bonuses survive', target.attacks.map((attack) => attack.magic), [2, 0]);
  eq('spell levels survive', target.spellcasting.spells.map((spell) => spell.level), [0, 1]);
  eq('prepared flags survive', target.spellcasting.spells.map((spell) => spell.prepared), [true, false]);
  ok('imported rows get ids', target.inventory.every((item) => typeof item.id === 'string' && item.id.length > 0));
}

/* 2. The formula guard is transparent: '+7' out, '+7' back in. */
{
  const text = serialise(api.csvRows(SHEET()));
  ok('bonus is guarded on the way out', text.includes("'+7"), text.slice(0, 200));
  const rows = api.parseCsv(text);
  const target = EMPTY();
  api.applyCsv(target, rows);
  eq('guard is stripped on the way back', target.attacks[1].bonus, '+7');
}

/* 3. BOM and CRLF from a spreadsheet's own save. */
{
  const rows = roundTrip(SHEET(), true);
  const target = EMPTY();
  const counts = api.applyCsv(target, rows);
  eq('BOM-prefixed file imports', counts.added, 8);
  eq('first header still readable', target.inventory[0].name, 'Chain mail');
}

/* 4. Updating existing rows: numbers keep, text clears, name matches case-insensitively. */
{
  const rows = api.parseCsv([
    'Type,Name,Qty,Weight (lb),Total (lb),Spell Level,Prepared,Attack Bonus,Damage',
    'Inventory,chain MAIL,,,55,,,,',
    'Attack,Longsword,,,,,,,',
    'Spell,cure wounds,,,,1,Yes,,',
  ].join('\r\n'));
  const sheet = SHEET();
  const counts = api.applyCsv(sheet, rows);

  eq('three rows update, none added', [counts.updated, counts.added], [3, 0]);
  eq('blank qty keeps the old quantity', sheet.inventory[0].qty, 1);
  eq('blank weight keeps the old weight', sheet.inventory[0].weight, 55);
  eq('name casing is refreshed from the file', sheet.inventory[0].name, 'chain MAIL');
  eq('blank damage clears', sheet.attacks[0].damage, '');
  eq('blank bonus clears', sheet.attacks[0].bonus, '');
  eq('prepared flips to yes', sheet.spellcasting.spells[1].prepared, true);
  eq('untouched rows keep their ids', [sheet.inventory[1].id, sheet.attacks[1].id], ['i2', 'a2']);
}

/* 5. Rows the file never mentions are kept; unknown types are skipped. */
{
  const rows = api.parseCsv([
    'Type,Name,Qty,Weight (lb),Total (lb),Spell Level,Prepared,Attack Bonus,Damage',
    'Inventory,Rope (50 ft),1,10,,,',
    'Currency,Gold pieces,50,,,,,,',
    ',,,,,,,,',
  ].join('\r\n'));
  const sheet = SHEET();
  const counts = api.applyCsv(sheet, rows);

  eq('one updated, one skipped, one ignored', [counts.updated, counts.added, counts.skipped], [1, 0, 1]);
  eq('unmentioned inventory survives', sheet.inventory.map((item) => item.name), ['Chain mail', 'Potion, healing', 'Wand of "Zap"', 'Rope (50 ft)']);
  eq('unmentioned attacks survive', sheet.attacks.length, 2);
}

/* 6. A renamed row is added, not silently swapped. */
{
  const rows = api.parseCsv([
    'Type,Name,Qty,Weight (lb),Total (lb),Spell Level,Prepared,Attack Bonus,Damage',
    'Inventory,Chain shirt,1,20,,,,,',
  ].join('\r\n'));
  const sheet = SHEET();
  const counts = api.applyCsv(sheet, rows);
  eq('rename counts as an addition', [counts.added, counts.updated], [1, 0]);
  eq('old row is still there', sheet.inventory.find((item) => item.name === 'Chain mail') !== undefined, true);
}

/* 7. Duplicate names in the file create two rows rather than overwriting one. */
{
  const rows = api.parseCsv([
    'Type,Name,Qty,Weight (lb),Total (lb),Spell Level,Prepared,Attack Bonus,Damage',
    'Inventory,Rope,1,10,,,,,',
    'Inventory,Rope,2,10,,,,,',
  ].join('\r\n'));
  const sheet = EMPTY();
  api.applyCsv(sheet, rows);
  eq('duplicate lines become two items', sheet.inventory.map((item) => [item.name, item.qty]), [['Rope', 1], ['Rope', 2]]);
}

/* 8. Header order and extra columns do not matter. */
{
  const rows = api.parseCsv([
    'Damage,Name,Type,Notes,Attack Bonus',
    '1d6 fire,Fire Bolt,Spell,homebrew,+5',
  ].join('\r\n'));
  const sheet = EMPTY();
  const counts = api.applyCsv(sheet, rows);
  eq('shuffled header still imports', [counts.added, counts.skipped], [1, 0]);
  eq('level defaults to cantrip', sheet.spellcasting.spells[0].level, 0);
  eq('prepared defaults to no', sheet.spellcasting.spells[0].prepared, false);
}

/* 9. Bad files are rejected with a reason, not a half-import. */
{
  const missing = api.applyCsv(EMPTY(), api.parseCsv('Qty,Weight (lb)\n1,10'));
  ok('missing Type/Name is an error', typeof missing.error === 'string', JSON.stringify(missing));
  const badLevel = api.applyCsv(EMPTY(), api.parseCsv([
    'Type,Name,Spell Level,Prepared',
    'Spell,Wish,12,maybe',
  ].join('\r\n')));
  eq('out-of-range level clamps', badLevel.added, 1);
}

/* 10. Spell levels and prepared values are clamped/parsed. */
{
  const sheet = EMPTY();
  api.applyCsv(sheet, api.parseCsv([
    'Type,Name,Spell Level,Prepared',
    'Spell,Overkill,12,maybe',
    'Spell,Fireball,3,Y',
  ].join('\r\n')));
  eq('level 12 becomes 9', sheet.spellcasting.spells[0].level, 9);
  eq('unrecognised prepared is false', sheet.spellcasting.spells[0].prepared, false);
  eq('"Y" counts as prepared', sheet.spellcasting.spells[1].prepared, true);
}

/* 11. Magic weapon bonuses are a column, and a blank cell keeps the old value. */
{
  ok('Magic is an exported column', api.CSV_COLUMNS.includes('Magic'));
  const sheet = EMPTY();
  api.applyCsv(sheet, api.parseCsv([
    'Type,Name,Attack Bonus,Magic,Damage',
    'Attack,Longsword +1,+4,1,1d8+3 slashing',
    'Attack,Overkill,+5,99,1d6',
    'Attack,Plain,+2,,1d6',
  ].join('\r\n')));
  eq('magic imports as a number', sheet.attacks[0].magic, 1);
  eq('magic clamps to the maximum', sheet.attacks[1].magic, 10);
  eq('a blank magic cell means none', sheet.attacks[2].magic, 0);

  api.applyCsv(sheet, api.parseCsv([
    'Type,Name,Attack Bonus,Magic',
    'Attack,Longsword +1,,',
  ].join('\r\n')));
  eq('a blank magic cell keeps the old bonus', sheet.attacks[0].magic, 1);
}

/* 11b. Proficiency travels as its own column, and a blank cell keeps it. */
{
  const sheet = EMPTY();
  sheet.attacks.push({ id: 'a1', name: 'Longbow', bonus: '+3', magic: 0, damage: '1d8+1 piercing', proficient: false });
  sheet.attacks.push({ id: 'a2', name: 'Longsword', bonus: '+5', magic: 0, damage: '1d8+3 slashing' });
  const rows = api.csvRows(sheet);
  const at = rows[0].indexOf('Proficient');
  ok('Proficient is an exported column', at !== -1, JSON.stringify(rows[0]));
  eq('proficiency exports as Yes/No', [rows[1][at], rows[2][at]], ['No', 'Yes']);

  const target = EMPTY();
  target.attacks.push({ id: 'b1', name: 'Longbow', bonus: '+3', magic: 0, damage: '1d8+1 piercing', proficient: false });
  api.applyCsv(target, api.parseCsv('Type,Name,Attack Bonus,Proficient\r\nAttack,Longbow,+3,'));
  eq('a blank Proficient cell keeps the row non-proficient', target.attacks[0].proficient, false);

  api.applyCsv(target, api.parseCsv('Type,Name,Proficient\r\nAttack,Longbow,Yes'));
  eq('Yes clears the non-proficiency flag', 'proficient' in target.attacks[0], false);

  const fresh = EMPTY();
  api.applyCsv(fresh, api.parseCsv('Type,Name,Attack Bonus,Proficient\r\nAttack,Longbow,+3,No'));
  eq('No marks a new row non-proficient', fresh.attacks[0].proficient, false);

  const plain = api.applyCsv(EMPTY(), api.parseCsv('Type,Name,Attack Bonus\r\nAttack,Longsword,+5'));
  eq('a file with no Proficient column still imports', plain.added, 1);
}

/* 11c. Attunement is a column too, and a blank cell keeps the tick. */
{
  const sheet = EMPTY();
  sheet.inventory.push({ id: 'i1', name: 'Cloak of Elvenkind', qty: 1, weight: 1, attuned: true });
  sheet.inventory.push({ id: 'i2', name: 'Rope', qty: 1, weight: 10 });
  const rows = api.csvRows(sheet);
  const at = rows[0].indexOf('Attuned');
  ok('Attuned is an exported column', at !== -1, JSON.stringify(rows[0]));
  eq('attunement exports as Yes/blank', [rows[1][at], rows[2][at]], ['Yes', '']);

  const target = EMPTY();
  target.inventory.push({ id: 'i3', name: 'Cloak of Elvenkind', qty: 1, weight: 1, attuned: true });
  api.applyCsv(target, api.parseCsv('Type,Name,Attuned\r\nInventory,Cloak of Elvenkind,'));
  eq('a blank Attuned cell keeps the tick', target.inventory[0].attuned, true);

  api.applyCsv(target, api.parseCsv('Type,Name,Attuned\r\nInventory,Cloak of Elvenkind,No'));
  eq('No clears the tick', 'attuned' in target.inventory[0], false);

  const fresh = EMPTY();
  api.applyCsv(fresh, api.parseCsv('Type,Name,Attuned\r\nInventory,Cloak of Elvenkind,Yes'));
  eq('Yes ticks a new row', fresh.inventory[0].attuned, true);
}

/* 11d. Attacks per action travel as their own column. */
{
  const sheet = EMPTY();
  sheet.attacks.push({ id: 'a1', name: 'Longsword', bonus: '+5', magic: 0, damage: '1d8+3 slashing', count: 2 });
  sheet.attacks.push({ id: 'a2', name: 'Dagger', bonus: '+5', magic: 0, damage: '1d4+3 piercing' });
  const rows = api.csvRows(sheet);
  const at = rows[0].indexOf('Attacks');
  ok('Attacks is an exported column', at !== -1, JSON.stringify(rows[0]));
  eq('a row with one attack leaves the cell blank', rows[2][at], '');
  eq('a row with two attacks exports the count', rows[1][at], 2);

  const target = EMPTY();
  target.attacks.push({ id: 'b1', name: 'Longsword', bonus: '+5', damage: '1d8+3 slashing', count: 2 });
  api.applyCsv(target, api.parseCsv('Type,Name,Attacks\r\nAttack,Longsword,'));
  eq('a blank Attacks cell keeps the count', target.attacks[0].count, 2);

  api.applyCsv(target, api.parseCsv('Type,Name,Attacks\r\nAttack,Longsword,3'));
  eq('a count imports as a number', target.attacks[0].count, 3);

  api.applyCsv(target, api.parseCsv('Type,Name,Attacks\r\nAttack,Longsword,1'));
  eq('a count of one is the default and stored nowhere', 'count' in target.attacks[0], false);

  api.applyCsv(target, api.parseCsv('Type,Name,Attacks\r\nAttack,Longsword,0'));
  eq('a count of zero is one attack, not a stored zero', 'count' in target.attacks[0], false);

  api.applyCsv(target, api.parseCsv('Type,Name,Attacks\r\nAttack,Longsword,99'));
  eq('a count imports clamped', target.attacks[0].count, api.ATTACKS_PER_ACTION_MAX);

  const fresh = EMPTY();
  api.applyCsv(fresh, api.parseCsv('Type,Name,Attacks\r\nAttack,Longsword,2'));
  eq('a new row can arrive with a count', fresh.attacks[0].count, 2);

  const plain = api.applyCsv(EMPTY(), api.parseCsv('Type,Name\r\nAttack,Longsword'));
  eq('a file with no Attacks column still imports', plain.added, 1);
}

/* 12. Parsing itself: quotes, embedded newlines, blank lines. */
{
  const rows = api.parseCsv('A,B\r\n"x, y","he said ""hi"""\r\n\r\n"multi\nline",2\r\n');
  eq('quoted comma', rows[1][0], 'x, y');
  eq('doubled quote', rows[1][1], 'he said "hi"');
  eq('embedded newline', rows[2][0], 'multi\nline');
  eq('blank line dropped', rows.length, 3);
}

/* 13. Tools and languages are name-only rows in the same file. */
{
  const sheet = SHEET();
  sheet.tools = [{ id: 't1', name: "Thieves' tools" }, { id: 't2', name: 'Gaming set' }];
  sheet.languages = [{ id: 'l1', name: 'Elvish' }];
  const rows = api.csvRows(sheet);

  eq('tools and languages are exported',
    rows.slice(9).map((row) => [row[0], row[1]]),
    [['Tool', "Thieves' tools"], ['Tool', 'Gaming set'], ['Language', 'Elvish']]);
  ok('a tool row carries only Type and Name', rows[9].slice(2).every((cell) => cell === ''),
    JSON.stringify(rows[9]));

  const target = EMPTY();
  target.tools = [{ id: 'x1', name: 'gaming set' }, { id: 'x2', name: 'Disguise kit' }];
  const counts = api.applyCsv(target, api.parseCsv(serialise(rows)));

  eq('tools import beside the ones already there',
    target.tools.map((item) => item.name), ['Gaming set', 'Disguise kit', "Thieves' tools"]);
  eq('languages import into a sheet that had none', target.languages.map((item) => item.name), ['Elvish']);
  eq('a tool matches on its name, ignoring case', [counts.updated, counts.added, counts.skipped], [1, 10, 0]);
  ok('an imported tool gets an id', target.tools.every((item) => typeof item.id === 'string' && item.id.length > 0));

  const fresh = EMPTY();
  api.applyCsv(fresh, api.parseCsv('Type,Name\r\nTool,Lute\r\nLanguage,Dwarvish'));
  eq('a sheet with no lists gains them',
    [fresh.tools.map((item) => item.name), fresh.languages.map((item) => item.name)],
    [['Lute'], ['Dwarvish']]);
}

/* ---------------------------------------------------------------- */

if (failures.length) {
  console.error(`FAIL — ${failures.length} of ${checks} checks failed\n`);
  for (const failure of failures.slice(0, 30)) console.error(`  - ${failure}`);
  process.exit(1);
}

console.log(`PASS — ${checks} checks`);
console.log('  export -> parse -> import round trip for inventory, attacks, spells, tools and languages');
console.log('  quoting, BOM, CRLF, formula guard, header order, duplicate and unmatched rows');
console.log('  magic, proficiency, attunement and attacks-per-action as their own columns');
