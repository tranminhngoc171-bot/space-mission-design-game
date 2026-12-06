/* ============================================================
   sw.js — Service Worker cho ABANDONN
   ============================================================ */

const CACHE_VERSION = 'v8';
const CACHE_PREFIX = 'abandonn-';
const CACHE_NAME = `${CACHE_PREFIX}${CACHE_VERSION}`;

/* Đường dẫn gốc tương đối theo vị trí của sw.js (hoạt động cả ở /
   lẫn /nasa/ mà không cần hardcode prefix). */
const BASE_URL = new URL('./', self.location.href);
const BASE_PATH = BASE_URL.pathname;

const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/tokens.css',
  './css/boot.css',
  './css/menu.css',
  './css/intro.css',
  './css/story.css',
  './css/settings.css',
  './css/preloader.css',
  './preloader.js',
  './base.js',
  './save-game.js',
  './comms.js',
  './rescue-designer.js',
  './flight.js',
  './beacon.js',
  './intro-video.js',
  './i18n.js',
  './settings.js',
  './audio.js',
  './settings-ui.js',
  './report.js',
  './mission-patch.js',
  './ui-sfx.js',
  './phase2-endings-bridge.js',
  './pwa.js',
  './assets/art/loading-emblem.webp',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
];

function isDevScript(pathname) {
  return /(^|\/)dev-[^/]*\.js$/i.test(pathname);
}

function isHtmlOrJson(request, url) {
  if (request.mode === 'navigate') return true;
  const p = url.pathname.toLowerCase();
  if (p === BASE_PATH || p === BASE_PATH.replace(/\/$/, '')) return true;
  return p.endsWith('.html') || p.endsWith('.json') || p.endsWith('.webmanifest');
}

const RUNTIME_CACHE_FOLDERS = [
  '/assets/',
  '/assets/art/farm/',
  '/assets/art/crew/',
  '/assets/art/banners/',
  '/assets/art/parts/',
  '/assets/art/objectives/',
  '/assets/audio/music/',
];

function isMediaOrAsset(url) {
  const p = url.pathname.toLowerCase();
  for (let i = 0; i < RUNTIME_CACHE_FOLDERS.length; i += 1) {
    if (p.includes(RUNTIME_CACHE_FOLDERS[i])) return true;
  }
  return /\.(webp|png|jpe?g|gif|svg|ico|mp3|ogg|wav|m4a|woff2?)$/.test(p);
}

function isCacheableResponse(request, res) {
  if (!request || request.headers.has('range')) return false;
  if (!res || !res.ok || res.status !== 200) return false;
  if (res.type && res.type !== 'basic' && res.type !== 'cors') return false;
  if (res.headers && res.headers.has('content-range')) return false;
  return true;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.allSettled(
        APP_SHELL.map(async (rel) => {
          const url = new URL(rel, BASE_URL).href;
          try {
            const res = await fetch(url, { cache: 'reload' });
            if (res.ok && res.status === 200) {
              await cache.put(url, res);
            }
          } catch (_) {
            /* Bỏ qua file lỗi để không chặn cài đặt SW */
          }
        })
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

async function networkFirst(request, fallbackUrl) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const res = await fetch(request);
    if (isCacheableResponse(request, res)) {
      cache.put(request, res.clone());
    }
    return res;
  } catch (err) {
    const cached = await cache.match(request);
    if (cached) return cached;
    if (fallbackUrl) {
      const fb = await cache.match(fallbackUrl);
      if (fb) return fb;
    }
    throw err;
  }
}

async function cacheFirst(request) {
  if (request.headers.has('range')) {
    return fetch(request);
  }
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) return cached;
  const res = await fetch(request);
  if (isCacheableResponse(request, res)) {
    cache.put(request, res.clone());
  }
  return res;
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  const networkPromise = fetch(request)
    .then((res) => {
      if (isCacheableResponse(request, res)) {
        cache.put(request, res.clone());
      }
      return res;
    })
    .catch(() => null);
  return cached || (await networkPromise);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  if (request.headers.has('range')) return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (isDevScript(url.pathname)) return;

  if (isHtmlOrJson(request, url)) {
    const fallback = request.mode === 'navigate'
      ? new URL('./index.html', BASE_URL).href
      : null;
    event.respondWith(networkFirst(request, fallback));
    return;
  }

  if (isMediaOrAsset(url)) {
    event.respondWith(cacheFirst(request));
    return;
  }

  event.respondWith(staleWhileRevalidate(request));
});
