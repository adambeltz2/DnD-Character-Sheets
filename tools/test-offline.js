#!/usr/bin/env node
/**
 * Checks the offline install files.
 *
 *   node tools/test-offline.js
 *
 * The service worker and the manifest are what let the sheet open with no
 * connection, and nothing else in the test suite touches them. This reads the
 * real files, so a cache name left behind by a version bump, a shell entry
 * pointing at a file that no longer exists, or an icon whose declared size is
 * not its real size all fail here instead of in someone's browser.
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

let checks = 0;
const failures = [];

function ok(label, condition, detail = '') {
  checks += 1;
  if (!condition) failures.push(`${label}${detail ? `\n    ${detail}` : ''}`);
}

function eq(label, actual, expected) {
  ok(label, actual === expected, `got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
}

/* 1. The worker is valid JavaScript and its cache carries the app version. */
try {
  execFileSync(process.execPath, ['--check', path.join(root, 'sw.js')], { stdio: 'pipe' });
  ok('sw.js parses', true);
} catch (error) {
  ok('sw.js parses', false, String(error.stderr || error));
}

const worker = read('sw.js');
const appVersion = (read('app.js').match(/const APP_VERSION = '([^']+)'/) || [])[1];
const cacheName = (worker.match(/const CACHE = '([^']+)'/) || [])[1];
ok('app.js names its version', Boolean(appVersion));
ok('sw.js names its cache', Boolean(cacheName));
eq('the cache name carries the app version', cacheName, `ledger-v${appVersion}`);
// A cache name that never changes would keep serving the files from its first
// install, so the version in it is the thing that rotates it.
ok('the cache name is not a placeholder', Boolean(cacheName) && !/^ledger-v1$/.test(cacheName));

/* 2. Every file the worker precaches exists. */
const shellBlock = (worker.match(/const SHELL = \[([\s\S]*?)\];/) || [])[1] || '';
const shell = [...shellBlock.matchAll(/'([^']+)'/g)].map((match) => match[1]);
ok('the worker precaches a shell', shell.length >= 8, `found ${shell.length} entries`);

for (const entry of shell) {
  const target = entry === './' ? 'index.html' : entry.replace(/^\.\//, '');
  ok(`precached file exists: ${entry}`, fs.existsSync(path.join(root, target)));
}
ok('the shell includes the page', shell.includes('./index.html'));
ok('the shell includes both SRD editions', shell.includes('./srd-2014.js') && shell.includes('./srd-2024.js'));
ok('the shell includes the two icons', shell.includes('./icons/icon-192.png') && shell.includes('./icons/icon-512.png'));

/* 3. The page links the manifest and registers the worker. */
const html = read('index.html');
ok('index.html links the manifest', /<link rel="manifest" href="manifest\.webmanifest">/.test(html));
ok('index.html registers sw.js', /serviceWorker\.register\('sw\.js'\)/.test(html));
ok('the worker registration is skipped off the web', /\^https\?:\$/.test(html));

/* 4. The manifest is valid and its icons are the size they claim. */
let manifest = null;
try {
  manifest = JSON.parse(read('manifest.webmanifest'));
  ok('manifest is valid JSON', true);
} catch (error) {
  ok('manifest is valid JSON', false, error.message);
}

if (manifest) {
  ok('manifest names the app', Boolean(manifest.name && manifest.short_name));
  ok('manifest starts at the folder root', manifest.start_url === './' && manifest.scope === './');
  ok('manifest opens standalone', manifest.display === 'standalone');
  ok('manifest lists both icon sizes', Array.isArray(manifest.icons) && manifest.icons.length >= 2, JSON.stringify(manifest.icons));

  for (const icon of manifest.icons || []) {
    const file = path.join(root, String(icon.src || ''));
    if (!fs.existsSync(file)) {
      ok(`icon exists: ${icon.src}`, false);
      continue;
    }
    const png = fs.readFileSync(file);
    const isPng = png.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    ok(`icon is a PNG: ${icon.src}`, isPng);
    if (!isPng) continue;
    const width = png.readUInt32BE(16);
    const height = png.readUInt32BE(20);
    eq(`declared size matches the file: ${icon.src}`, `${width}x${height}`, icon.sizes);
    ok(`icon is at least 192px: ${icon.src}`, width >= 192 && height >= 192);
  }
}

/* 5. The worker's two strategies are the ones the README describes. */
ok('the worker goes to the network first', /async function networkFirst/.test(worker) && /await fetch\(request/.test(worker));
ok('the network is asked to bypass the HTTP cache', /fetch\(request, \{ cache: 'reload' \}\)/.test(worker));
ok('the font sheet is warmed on install', /async function warmFonts/.test(worker) && /warmFonts\(\)/.test(worker));
ok('the worker precaches the fonts index.html links', worker.includes('https://fonts.googleapis.com/css2?family=Cinzel:wght@500;600&family=Inter:wght@400;500;600&display=swap'));
ok('a failed font warm cannot fail the install', /warmFonts\(\)\.catch/.test(worker));
ok('the worker falls back to the cache', /cache\.match\(request/.test(worker));
ok('a failed navigation falls back to the page', /cache\.match\('\.\/index\.html'\)/.test(worker));
ok('another origin is left alone', /url\.origin !== self\.location\.origin/.test(worker));
ok('both font hosts are cached', /fonts\.googleapis\.com/.test(worker) && /fonts\.gstatic\.com/.test(worker));
ok('the font files are read out of the stylesheet', /matchAll\(\/https:.*gstatic/.test(worker));
ok('old caches are cleared on activate', /caches\.delete\(key\)/.test(worker));

/* 6. The page notices a release installed under it and offers a reload. */
const app = read('app.js');
ok('the worker takes over without waiting', /self\.skipWaiting\(\)/.test(worker));
ok('the worker claims the open pages', /self\.clients\.claim\(\)/.test(worker));
ok('the page listens for the new worker taking over', /addEventListener\('controllerchange'/.test(app));
ok('the controller flag can go up', /let hadController =/.test(app));
ok('the first handover leaves the tab controlled', /handoverOutcome\(hadController\)[\s\S]{0,80}hadController = true/.test(app));
ok('a tab that loaded without a worker still hears a later release', /outcome === 'install'/.test(app));
ok('the page offers a reload', /data-action="reload-version"/.test(app));
ok('the reload saves before it reloads', /function reloadForUpdate\(\)[\s\S]{0,120}saveNow\(\)[\s\S]{0,80}location\.reload\(\)/.test(app));
ok('the page asks the browser to check for an update', /registration\.update\(\)/.test(app));
ok('a tab left open keeps looking', /setInterval\(check, UPDATE_CHECK_INTERVAL\)/.test(app) && /visibilitychange/.test(app));
ok('the banner says a release is waiting', /A new version is ready/.test(app));

if (failures.length) {
  console.error(`FAIL — ${failures.length} of ${checks} checks failed\n`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}

console.log(`PASS — ${checks} checks`);
console.log(`  ${shell.length} precached files under ${cacheName}, ${manifest ? manifest.icons.length : 0} icons at their declared sizes`);
console.log('  network-first with a cache fallback, the page linked and the worker registered');
