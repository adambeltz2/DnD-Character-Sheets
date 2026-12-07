/* Offline support for Adventurer's Ledger.
 *
 * Network first: every request goes to the server when there is a connection,
 * so a deploy is picked up on the next load instead of waiting for a cache to
 * expire. The last good copy is only served when the network fails, which is
 * what makes the sheet open on a train with no signal.
 *
 * The shell is precached on install; the two web fonts are cached the first
 * time they are fetched and then served from the cache, because they are the
 * only thing on the page that comes from another origin.
 */

const CACHE = 'ledger-v1.57.0';
const FONT_CACHE = 'ledger-fonts-v1';
const SHELL = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './srd-2014.js',
  './srd-2024.js',
  './srd-origins.js',
  './srd-items.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
];
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];
const FONT_SHEET = 'https://fonts.googleapis.com/css2?family=Cinzel:wght@500;600&family=Inter:wght@400;500;600&display=swap';

/**
 * Fetch the font stylesheet and the files it names into the font cache, so the
 * first open with no connection already has the sheet's faces. A failure here
 * is not worth failing the install over: the page falls back to system fonts
 * exactly as it did before.
 */
async function warmFonts() {
  const cache = await caches.open(FONT_CACHE);
  const sheet = await fetch(FONT_SHEET);
  if (!sheet || !sheet.ok) return;
  await cache.put(FONT_SHEET, sheet.clone());
  const css = await sheet.text();
  const urls = [...css.matchAll(/https:\/\/fonts\.gstatic\.com\/[^)'"]+/g)].map((match) => match[0]);
  await Promise.all(urls.map(async (url) => {
    if (await cache.match(url)) return;
    const font = await fetch(url);
    if (font && (font.ok || font.type === 'opaque')) await cache.put(url, font);
  }));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    Promise.all([
      caches.open(CACHE).then((cache) => cache.addAll(SHELL)),
      warmFonts().catch(() => {}),
    ])
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  const keep = [CACHE, FONT_CACHE];
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => !keep.includes(key)).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    // Revalidate with the server rather than the HTTP cache: a reload that
    // promises the new build must not pair new scripts with a cached sheet.
    const response = await fetch(request, { cache: 'reload' });
    if (response && response.ok) cache.put(request, response.clone());
    return response;
  } catch (error) {
    const hit = await cache.match(request, { ignoreSearch: request.mode === 'navigate' });
    if (hit) return hit;
    if (request.mode === 'navigate') {
      const shell = await cache.match('./index.html');
      if (shell) return shell;
    }
    throw error;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(FONT_CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  // A font stylesheet or file from Google is an opaque response; it is still
  // worth keeping, because a stylesheet the browser cannot read is no worse
  // than one it never received.
  if (response && (response.ok || response.type === 'opaque')) cache.put(request, response.clone());
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (FONT_HOSTS.includes(url.hostname)) {
    event.respondWith(cacheFirst(request));
    return;
  }
  if (url.origin !== self.location.origin) return;
  event.respondWith(networkFirst(request));
});
