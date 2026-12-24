// Při každé změně tohoto souboru nebo ikon zvyš číslo verze.
const CACHE_NAME = 'zdaracek-v39';
// Sem si aplikace sama ukládá nahrávky a noty (viz index.html), nemazat.
const MEDIA_CACHE = 'zdaracek-offline-media-v1';

// Soubory aplikace
const APP_FILES = [
  './index.html',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './vendor/pdfjs/pdf.min.js',
  './vendor/pdfjs/pdf.worker.min.js',
  './fonts/karma-latin-400-normal.woff2',
  './fonts/karma-latin-600-normal.woff2',
  './fonts/karma-latin-700-normal.woff2',
  './fonts/karma-latin-ext-400-normal.woff2',
  './fonts/karma-latin-ext-600-normal.woff2',
  './fonts/karma-latin-ext-700-normal.woff2'
];

// Knihovny, bez kterých se aplikace offline nespustí
const LIBRARIES = [
  'https://www.gstatic.com/firebasejs/9.23.0/firebase-app-compat.js',
  'https://www.gstatic.com/firebasejs/9.23.0/firebase-firestore-compat.js',
  'https://www.gstatic.com/firebasejs/9.23.0/firebase-auth-compat.js',
  'https://www.gstatic.com/firebasejs/9.23.0/firebase-messaging-compat.js',
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2'
];

// === 1. OZNÁMENÍ (FIREBASE) ===
// Když se Firebase nenačte, offline režim musí fungovat dál.
try {
  importScripts(LIBRARIES[0], LIBRARIES[3]);

  firebase.initializeApp({
    apiKey: "AIzaSyAnmWp8zCp8wLOgSAwN_mb_uLpFvASBiCQ",
    authDomain: "zdaracek-app.firebaseapp.com",
    projectId: "zdaracek-app",
    storageBucket: "zdaracek-app.firebasestorage.app",
    messagingSenderId: "369201752333",
    appId: "1:369201752333:web:8b77821b485d9e2a59a844"
  });

  firebase.messaging().onBackgroundMessage((payload) => {
    const title = payload.notification?.title || 'Nová aktualita Žďáráček';
    return self.registration.showNotification(title, {
      body: payload.notification?.body || 'Podívej se, co je ve sboru nového!',
      icon: './icons/icon-192.png',
      badge: './icons/icon-192.png',
      vibrate: [200, 100, 200],
      data: { url: './' }
    });
  });
} catch (err) {
  console.warn('Oznámení nejsou dostupná:', err);
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      if (clientList.length > 0) {
        return clientList[0].focus();
      }
      return clients.openWindow('./');
    })
  );
});

// === 2. INSTALACE A ÚKLID STARÝCH VERZÍ ===
const fetchLibrary = (url) => fetch(url, { mode: 'cors', credentials: 'omit' });

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await cache.addAll(APP_FILES.map((url) => new Request(url, { cache: 'reload' })));
      // Výpadek jedné knihovny nesmí zastavit instalaci
      await Promise.allSettled(LIBRARIES.map(async (url) => {
        const response = await fetchLibrary(url);
        if (response.ok) await cache.put(url, response);
      }));
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key.startsWith('zdaracek-') && key !== CACHE_NAME && key !== MEDIA_CACHE)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

// === 3. NAČÍTÁNÍ ===
function save(event, key, response) {
  const copy = response.clone();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.put(key, copy)).catch(() => {})
  );
}

// Stránka: nejdřív internet, bez něj uložená verze
async function loadPage(event) {
  try {
    const response = await fetch(event.request);
    if (response.ok) save(event, './index.html', response);
    return response;
  } catch (err) {
    const cached = await caches.match('./index.html');
    if (cached) return cached;
    throw err;
  }
}

// Ostatní soubory: nejdřív uložená verze, jinak internet
async function loadFile(event, key, load) {
  const cached = await caches.match(key);
  if (cached) return cached;
  const response = await load();
  if (response.status === 200) save(event, key, response);
  return response;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  const scope = new URL(self.registration.scope);

  if (LIBRARIES.includes(url.href)) {
    event.respondWith(loadFile(event, url.href, () => fetchLibrary(url.href)));
    return;
  }

  // Databáze, nahrávky, mapy, videa a ostatní weby jdou přímo přes internet a neukládají se.
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  // Nahrávky si do telefonu ukládá sama aplikace (MEDIA_CACHE), tady by se uložily podruhé.
  if (url.pathname.startsWith(scope.pathname + 'nahravky/')) return;

  if (url.pathname === scope.pathname || url.pathname === scope.pathname + 'index.html') {
    event.respondWith(loadPage(event));
  } else if (!url.search) {
    event.respondWith(loadFile(event, request, () => fetch(request)));
  }
});
