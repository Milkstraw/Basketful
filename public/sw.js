// P3-01 service worker: caches the app shell (the built JS/CSS/HTML/icons)
// so the installed app still opens offline. Deliberately hand-written
// instead of vite-plugin-pwa/Workbox — the whole job is "cache same-origin
// GET requests, never touch Supabase or the Netlify functions", which is a
// few lines; a generated Workbox bundle would be more to audit, not less.
//
// Hard rule: this worker must never intercept a request to *.supabase.co,
// the local Supabase stack (127.0.0.1:54321), or /.netlify/functions/*.
// Data is always live (spec 12 "PWA") — only the shell is cached. Every
// early `return` below (before respondWith) means "let the browser handle
// this request untouched", which is what keeps that promise.
//
// REL-04: /version.json is excluded too. It is how a running app learns a
// newer deploy exists, so a cached copy would only ever agree with it.
const CACHE_NAME = 'basketful-shell-v1';
const SHELL_ASSETS = ['/', '/index.html', '/manifest.webmanifest'];

function isExcluded(url) {
  if (url.pathname.startsWith('/.netlify/functions/')) return true;
  if (url.pathname === '/version.json') return true;
  if (url.hostname.endsWith('.supabase.co')) return true;
  if (url.hostname === '127.0.0.1' && url.port === '54321') return true;
  return false;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (isExcluded(url)) return;
  if (url.origin !== self.location.origin) return;

  // Navigations (typing the URL, a fresh tab, iOS relaunching the installed
  // app): try the network first, fall back to the cached shell when offline.
  if (request.mode === 'navigate') {
    // A good response refreshes the cached shell, so offline opens the latest
    // deploy rather than whichever one installed the worker.
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', copy));
          }
          return response;
        })
        .catch(() => caches.match('/index.html').then((cached) => cached ?? Response.error())),
    );
    return;
  }

  // Everything else same-origin (hashed build assets, icons, fonts): serve
  // from cache immediately if we have it, and refresh the cache in the
  // background so the next load picks up a new deploy.
  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached ?? Response.error());
      return cached ?? network;
    }),
  );
});

// #71: list notifications. Every push must show a notification: iOS revokes
// permission from an app that receives pushes without showing them. The
// payload is { title, url } from netlify/functions/notify-list-additions.mts.
function readPush(data) {
  try {
    const { title, url } = data ? data.json() : {};
    if (typeof title === 'string' && typeof url === 'string') return { title, url };
  } catch {
    // A payload that is not ours still has to show something.
  }
  return { title: 'Basketful', url: '/' };
}

self.addEventListener('push', (event) => {
  const { title, url } = readPush(event.data);
  event.waitUntil(
    self.registration.showNotification(title, { icon: '/icons/icon-192.png', data: { url } }),
  );
});

// Focus an open window and take it to the list, or open one there.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data?.url ?? '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window' }).then((windows) => {
      const open = windows.find((w) => 'focus' in w);
      return open ? open.focus().then((w) => w.navigate(url)) : self.clients.openWindow(url);
    }),
  );
});
