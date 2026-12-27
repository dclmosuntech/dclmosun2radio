// ==========================================================================
// DCLM OSUN II — Lightweight Quota-Saver Offline Assets Cache Worker
// Caches heavy static scriptures, hymns, doctrines, and audio locally so
// repeat visits & offline playback consume zero Vercel bandwidth.
// Never caches HTML app shells, live streams, APK updates, or Supabase APIs.
// ==========================================================================

const CACHE_NAME = 'dclm-static-media-v1';

const CACHEABLE_PATH_PREFIXES = [
    '/kjv-bible.js',
    '/bible/',
    '/ghs-hymns.js',
    '/doctrines.js',
    '/audio/',
    '/vendor/',
    '/assets/',
    '/dclm logo.png',
    '/dclm%20logo.png'
];

self.addEventListener('install', () => {
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
        ).then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;

    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return;
    if (req.headers.has('range')) return;

    const pathname = url.pathname;
    const isCacheableStatic = CACHEABLE_PATH_PREFIXES.some(
        (prefix) => pathname === prefix || pathname.startsWith(prefix)
    );
    if (!isCacheableStatic) return;

    event.respondWith(
        caches.open(CACHE_NAME).then((cache) =>
            cache.match(req).then((cached) => {
                if (cached) return cached;
                return fetch(req).then((networkRes) => {
                    if (networkRes && networkRes.ok && networkRes.status === 200) {
                        cache.put(req, networkRes.clone()).catch(() => {});
                    }
                    return networkRes;
                });
            })
        )
    );
});
