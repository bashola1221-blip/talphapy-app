// sw.js - Service Worker for Caching, Pyodide, and Notifications

const CACHE_NAME = 'talphapy-cache-v5';
const PYODIDE_CDN = 'https://cdn.jsdelivr.net/pyodide/';

self.addEventListener('install', (event) => {
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) => {
            return Promise.all(
                keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
            );
        }).then(() => clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const url = event.request.url;

    if (event.request.method !== 'GET') return;

    if (url.startsWith(PYODIDE_CDN)) {
        event.respondWith(
            caches.match(event.request).then((cached) => {
                if (cached) {
                    console.log('Loaded Pyodide from cache:', url);
                    return cached;
                }
                return fetch(event.request).then((networkResponse) => {
                    if (networkResponse && networkResponse.status === 200) {
                        const responseClone = networkResponse.clone();
                        caches.open(CACHE_NAME).then((cache) => {
                            cache.put(event.request, responseClone);
                        });
                    }
                    return networkResponse;
                });
            })
        );
        return;
    }

    if (url.includes('talphapy-app.vercel.app') || url.startsWith(self.location.origin)) {
        event.respondWith(
            caches.match(event.request).then((cached) => {
                if (cached) return cached;
                return fetch(event.request).then((networkResponse) => {
                    if (networkResponse && networkResponse.status === 200) {
                        const responseClone = networkResponse.clone();
                        caches.open(CACHE_NAME).then((cache) => {
                            cache.put(event.request, responseClone);
                        });
                    }
                    return networkResponse;
                });
            })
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
