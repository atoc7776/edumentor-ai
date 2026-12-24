const CACHE_NAME = 'edumentor-static-v1';

const STATIC_ASSETS = [
  '/manifest.webmanifest',
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
];

const BLOCKED_HOST_SUBSTRINGS = [
  'firestore.googleapis.com',
  'firebase.googleapis.com',
  'firebaseinstallations.googleapis.com',
  'identitytoolkit.googleapis.com',
  'securetoken.googleapis.com',
  'firebaseio.com',
  'cloudfunctions.net',
  'generativelanguage.googleapis.com',
  'googleapis.com',
  'gstatic.com',
];

function shouldBypass(request, url) {
  // Only handle GET requests
  if (request.method !== 'GET') return true;

  // Never cache authenticated requests
  if (request.headers.has('authorization')) return true;

  // Ignore non-http(s) schemes (e.g. chrome-extension://)
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return true;

  // Never intercept Firebase, Firestore, Auth, Gemini, or external API hosts
  if (url.origin !== self.location.origin) {
    return true;
  }

  // Extra safety check against host substrings
  if (BLOCKED_HOST_SUBSTRINGS.some((sub) => url.hostname.includes(sub))) {
    return true;
  }

  // Never cache backend API routes (Gemini proxy, quiz generation, etc.)
  if (url.pathname.startsWith('/api/')) return true;

  // Skip Vite dev module / HMR routes
  if (
    url.pathname.startsWith('/@vite') ||
    url.pathname.startsWith('/@react-refresh') ||
    url.pathname.startsWith('/@fs') ||
    url.pathname.startsWith('/node_modules') ||
    url.pathname.startsWith('/src/')
  ) {
    return true;
  }

  return false;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(STATIC_ASSETS).catch(() => undefined))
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
  const request = event.request;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (shouldBypass(request, url)) {
    return;
  }

  // For document navigations: network-first so auth state and app updates are always fresh
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => caches.match('/')),
    );
    return;
  }

  // Only serve static PWA shell assets from cache (icons & manifest)
  if (STATIC_ASSETS.includes(url.pathname)) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response && response.ok && response.type === 'basic') {
              const copy = response.clone();
              void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
            }
            return response;
          }),
      ),
    );
  }
});
