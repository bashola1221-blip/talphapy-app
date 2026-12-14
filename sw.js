// sw.js - Service Worker (v9)
// Pyodide is kept in its own cache so app updates NEVER force re-downloading Python.

const CACHE_NAME = 'talphapy-cache-v9';
const PYODIDE_CACHE = 'talphapy-pyodide-v1';
const PYODIDE_CDN = 'https://cdn.jsdelivr.net/pyodide/';

self.addEventListener('install', (event) => {
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) => {
            return Promise.all(
                keys
                    .filter((key) => key.startsWith('talphapy-cache-') && key !== CACHE_NAME)
                    .map((key) => caches.delete(key))
            );
            // Note: PYODIDE_CACHE is intentionally NOT deleted
        }).then(() => clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const url = event.request.url;
    if (event.request.method !== 'GET') return;

    // 1. PYODIDE — Cache First (never delete this cache)
    if (url.startsWith(PYODIDE_CDN)) {
        event.respondWith(
            caches.open(PYODIDE_CACHE).then((cache) =>
                cache.match(event.request).then((cached) => {
                    if (cached) return cached;
                    return fetch(event.request).then((response) => {
                        if (response && response.status === 200) {
                            cache.put(event.request, response.clone());
                        }
                        return response;
                    });
                })
            )
        );
        return;
    }

    // 2. APP FILES — Network First, fallback to Cache (so updates show immediately)
    if (url.includes('talphapy-app.vercel.app') || url.startsWith(self.location.origin)) {
        event.respondWith(
            fetch(event.request)
                .then((response) => {
                    if (response && response.status === 200) {
                        const copy = response.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
                    }
                    return response;
                })
                .catch(() => caches.match(event.request))
        );
    }
});

self.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'SHOW_REMINDER') {
        const { title, body, icon } = event.data.payload;
        self.registration.showNotification(title, {
            body: body,
            icon: icon || 'https://i.postimg.cc/RZngpbRM/IMG-20261102-WA0804.jpg',
            badge: icon || 'https://i.postimg.cc/RZngpbRM/IMG-20261102-WA0804.jpg',
            vibrate: [200, 100, 200],
            requireInteraction: true
        });
    }
});
