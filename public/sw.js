// Service worker: lets Bullet open without a connection.
// Network first, so a new version on the server arrives at once; if the
// network does not answer in time, the stored copy is used. The server
// (api.php, oauth.php) is never cached.

// The real app and its test copy lie side by side on one web space; each
// keeps its own store, named after its folder.
const FOLDER = new URL(self.registration.scope).pathname;
const CACHE = `bullet-v1 ${FOLDER}`;
const NETWORK_TIMEOUT_MS = 3500;
/** Built files carry a fingerprint in their name: once stored, always right. */
const BUILT = /[\w-]+-[\w-]{8}\.(?:js|css|woff2)\b/g;

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('bullet-') && k.endsWith(` ${FOLDER}`) && k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

// The page has started (src/main.tsx): this is the version to open without a connection.
self.addEventListener('message', (event) => {
  if (event.data === 'started') event.waitUntil(keepPage().catch(() => { /* with the next start */ }));
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('.php')) return;
  event.respondWith(networkFirst(request, url));
});

const isPage = (url) => url.pathname === FOLDER || url.pathname === `${FOLDER}index.html`;

async function networkFirst(request, url) {
  const cache = await caches.open(CACHE);
  if (url.pathname.startsWith(`${FOLDER}assets/`)) {
    const hit = await cache.match(request);
    if (hit) return hit;
  }
  // (the page itself is stored by keepPage, under one address whatever stands behind its "?")
  const page = request.mode === 'navigate' && isPage(url);
  const stored = () => (page ? cache.match('./') : cache.match(request, { ignoreSearch: true }));
  const network = fetch(request).then((response) => {
    if (response.ok && !page) cache.put(request, response.clone());
    return response;
  });
  network.catch(() => null);
  const timeout = new Promise((resolve) => setTimeout(resolve, NETWORK_TIMEOUT_MS, null));
  try {
    const first = await Promise.race([network, timeout]);
    // (a web server in trouble is as good as none)
    if (first && !(page && first.status >= 400)) return first;
    return await stored() || first || await network;
  } catch {
    const copy = await stored();
    if (copy) return copy;
    throw new Error('offline');
  }
}

/**
 * Stores the page as it lies on the server now, after everything it needs to open: so the very
 * next start may be without a connection, and a stored page always finds its files. What only
 * earlier versions needed goes.
 */
async function keepPage() {
  const cache = await caches.open(CACHE);
  const page = await fetch('./', { cache: 'no-cache' });
  if (!page.ok) return;
  const text = await page.clone().text();
  if (await (await cache.match('./'))?.text() === text) return;

  // The page names its script and its styles, the styles their fonts; what a script loads
  // only when it is asked for stays if it is there.
  const files = new Set();
  const follow = async (from, isNeeded) => {
    for (const name of from.match(BUILT) ?? []) {
      if (files.has(name)) continue;
      files.add(name);
      const address = `assets/${name}`;
      let file = await cache.match(address);
      if (!file && isNeeded) {
        file = await fetch(address);
        if (!file.ok) throw new Error(address);
        await cache.put(address, file.clone());
      }
      if (file && !name.endsWith('.woff2')) await follow(await file.text(), name.endsWith('.css'));
    }
  };
  await follow(text, true);
  await cache.put('./', page);

  for (const request of await cache.keys()) {
    const url = new URL(request.url);
    const isOld = url.pathname.startsWith(`${FOLDER}assets/`)
      ? !files.has(url.pathname.split('/').pop())
      : isPage(url) && (url.search || url.pathname !== FOLDER);
    if (isOld) await cache.delete(request);
  }
}
