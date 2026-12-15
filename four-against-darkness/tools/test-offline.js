#!/usr/bin/env node
/**
 * Offline install test for the Party Ledger.
 *
 *   node tools/test-offline.js
 *
 * The manifest, the icons and the service worker are what let the installed
 * sheet open with no connection, and no other test in this project reads them.
 * This reads the real files, so a cache entry left behind by a rename, an icon
 * whose declared size is not its real size, or a cache name that never rotates
 * fails here instead of on someone's phone.
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const has = (name) => fs.existsSync(path.join(root, name));
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

let checks = 0;
const failures = [];

function ok(label, condition, detail = '') {
  checks += 1;
  if (!condition) failures.push(`${label}${detail ? `\n    ${detail}` : ''}`);
}

function eq(label, actual, expected) {
  ok(label, actual === expected, `got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
}

/* 1. The manifest is valid, names the app and lists usable icons. */
let manifest = null;
try {
  manifest = JSON.parse(read('manifest.webmanifest'));
  ok('manifest.webmanifest parses as JSON', true);
} catch (error) {
  ok('manifest.webmanifest parses as JSON', false, error.message);
}

if (manifest) {
  ok('manifest names the app', Boolean(manifest.name && manifest.short_name), JSON.stringify({ name: manifest.name, short_name: manifest.short_name }));
  ok('manifest starts inside its folder', manifest.start_url === './' && manifest.scope === './');
  eq('manifest display', manifest.display, 'standalone');
  ok('manifest lists icons', Array.isArray(manifest.icons) && manifest.icons.length > 0, JSON.stringify(manifest.icons));
}

/* 2. Both icons are real PNGs of the size the manifest declares. */
const iconSizes = new Set();
for (const icon of (manifest && manifest.icons) || []) {
  const src = String(icon.src || '');
  const file = path.join(root, src);
  if (!fs.existsSync(file)) {
    ok(`manifest icon exists: ${src}`, false, `no file at ${src}`);
    continue;
  }
  const png = fs.readFileSync(file);
  const isPng = png.slice(0, 8).equals(PNG_SIGNATURE);
  ok(`manifest icon is a PNG: ${src}`, isPng);
  if (!isPng) continue;
  // The IHDR chunk holds the real width and height at bytes 16..24.
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  eq(`declared size matches the file: ${src}`, `${width}x${height}`, icon.sizes);
  iconSizes.add(icon.sizes);
}

for (const size of ['192x192', '512x512']) {
  ok(`manifest carries a ${size} icon`, iconSizes.has(size), `found ${[...iconSizes].join(', ') || 'none'}`);
}

/* 3. The worker precaches the whole page, and every file it names exists. */
try {
  execFileSync(process.execPath, ['--check', path.join(root, 'sw.js')], { stdio: 'pipe' });
  ok('sw.js parses', true);
} catch (error) {
  ok('sw.js parses', false, String(error.stderr || error));
}

const worker = read('sw.js');
const shellBlock = (worker.match(/const SHELL = \[([\s\S]*?)\];/) || [])[1] || '';
const shell = [...shellBlock.matchAll(/'([^']+)'/g)].map((match) => match[1]);

ok('the worker precaches a shell', shell.length > 0, `found ${shell.length} entries`);

const shellFiles = shell.map((entry) => (entry === './' ? 'index.html' : entry.replace(/^\.\//, '')));
for (const file of shellFiles) {
  ok(`precached file exists: ${file}`, has(file), `no file at ${file}`);
}

const required = [
  'index.html',
  'styles.css',
  'app.js',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
];
for (const file of required) {
  ok(`the cache list names ${file}`, shellFiles.includes(file), `SHELL is ${shell.join(', ')}`);
}

/* 4. The page loads exactly the files that exist and registers the worker. */
const html = read('index.html');
const localRefs = [...html.matchAll(/(?:href|src)="([^"]+)"/g)]
  .map((match) => match[1])
  .filter((ref) => !/^(?:[a-z]+:|\/\/|#|data:)/i.test(ref));

ok('index.html loads a file or two', localRefs.length >= 3, `found ${localRefs.length}: ${localRefs.join(', ')}`);

for (const ref of localRefs) {
  ok(`index.html reference exists: ${ref}`, has(ref), `no file at ${ref}`);
  ok(`index.html reference is cached: ${ref}`, shellFiles.includes(ref), `SHELL is ${shell.join(', ')}`);
}

ok('index.html links the manifest', /<link rel="manifest" href="manifest\.webmanifest">/.test(html));
ok('index.html registers sw.js', /serviceWorker\.register\('sw\.js'\)/.test(html));
ok('the worker registration is skipped off the web', /\^https\?:/.test(html));

/* 5. A release cannot hide behind an old cache: both files carry the version. */
const app = read('app.js');
const appVersion = (app.match(/const APP_VERSION = '([^']+)'/) || [])[1];
const cacheName = (worker.match(/const CACHE = '([^']+)'/) || [])[1];

ok('app.js names its version', Boolean(appVersion), 'no `const APP_VERSION = \'...\'` in app.js');
ok('sw.js names its cache', Boolean(cacheName), 'no `const CACHE = \'...\'` in sw.js');

if (appVersion && cacheName) {
  ok('the cache name carries the app version', cacheName.includes(appVersion), `cache "${cacheName}" does not carry version "${appVersion}"`);
  ok('the cache name is not a bare placeholder', cacheName.length > appVersion.length, `cache "${cacheName}" is only the version`);
}

/* 6. Nothing the folder serves is missing from the cache, and nothing extra is
 *    claimed. The page itself is the entry point, so it is listed under './'. */
const runtime = [...required];
const cachedButMissing = shellFiles.filter((file) => !fs.existsSync(path.join(root, file)));
ok('every cached file is on disk', cachedButMissing.length === 0, cachedButMissing.join(', '));
for (const file of runtime) {
  ok(`runtime file is cached: ${file}`, shellFiles.includes(file), `SHELL is ${shell.join(', ')}`);
}

ok('old caches are cleared on activate', /caches\.delete\(/.test(worker));
ok('the worker takes over without waiting', /self\.skipWaiting\(\)/.test(worker));

if (failures.length) {
  console.error(`FAIL - ${failures.length} of ${checks} checks failed\n`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}

console.log(`test-offline.js: ${checks} checks passed.`);
console.log(`  ${shell.length} cached files under ${cacheName}, ${iconSizes.size} icons at their declared sizes`);
