/**
 * Service worker: opens the app without a connection and shows wicket alerts when it is closed.
 *
 * It stores only the app's own files. Match data is saved by the app itself (src/lib/offline.ts), which can
 * then say how old it is; /api and /ws are never touched here, so nothing live or private is ever cached.
 * vite.config.ts fills in the two placeholders at build time, so every release gets a new cache.
 */
const CACHE = 'krikbuzz-__VERSION__';
const FILES = __FILES__;
const SHELL = '/';
const SLOW_NETWORK_MS = 4000;

/** Mid-release, one file could come from the old version. Then this install fails and the browser retries later. */
async function download(file) {
  const res = await fetch(file, { cache: 'reload' });
  const isPage = (res.headers.get('content-type') ?? '').includes('text/html');
  if (!res.ok || isPage !== (file === SHELL)) throw new Error(`unexpected answer for ${file}`);
  if (isPage) {
    const html = await res.clone().text();
    if (!(html.match(/\/assets\/[^"]+\.(js|css)/g) ?? []).every((f) => FILES.includes(f))) throw new Error('the page is from another version');
  }
  return res;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => Promise.all(FILES.map(async (f) => c.put(f, await download(f)))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n.startsWith('krikbuzz-') && n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

/** Newest page first; the saved one when the network is gone, too slow, or the server is restarting. */
async function openPage(request) {
  const saved = await caches.match(SHELL);
  const network = fetch(request);
  if (!saved) return network;
  const timeout = new Promise((resolve) => setTimeout(resolve, SLOW_NETWORK_MS, null));
  const res = await Promise.race([network.catch(() => null), timeout]);
  return res && res.status < 500 ? res : saved;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') event.respondWith(openPage(request));
  else if (FILES.includes(url.pathname)) event.respondWith(caches.match(url.pathname).then((hit) => hit ?? fetch(request)));
});

self.addEventListener('push', (event) => {
  let msg = {};
  try {
    msg = event.data.json();
  } catch {
    /* an empty push still has to show something */
  }
  event.waitUntil(
    self.registration.showNotification(msg.title ?? 'Krikbuzz Live', {
      body: msg.body ?? 'A wicket has fallen.',
      tag: msg.tag ?? 'wicket',
      renotify: true,
      icon: '/icon-192.png',
      badge: '/badge-96.png',
      data: { url: msg.url ?? '/match/demo' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url ?? '/match/demo', self.location.origin);
  if (url.origin !== self.location.origin) return;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((open) => {
      const same = open.find((c) => new URL(c.url).pathname.startsWith(url.pathname));
      return same ? same.focus() : self.clients.openWindow(url.href);
    }),
  );
});
