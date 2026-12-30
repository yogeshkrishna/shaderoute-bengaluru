const cacheName = 'shaderoute-hotspots-offline-v14';
const scope = new URL(self.registration.scope);
const shellURL = new URL('./', scope).href;
const publicFiles = [
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
  'maps/bengaluru-overview.geojson',
  'maps/bengaluru.geojson',
  'maps/fonts/Noto%20Sans%20Regular/0-255.pbf',
];

function isAppAsset(url) {
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return false;
  const path = url.pathname.slice(scope.pathname.length);
  return path === 'manifest.webmanifest' || /^(assets|icons|maps|fonts)\//.test(path);
}

function localAssetURLs(matches, baseURL) {
  const urls = Array.from(matches, ([, path]) => path).filter((path) => !path.startsWith('#'));
  return [...new Set(urls.map((path) => {
    const url = new URL(path, baseURL);
    url.hash = '';
    return url;
  }).filter(isAppAsset).map((url) => url.href))];
}

async function seedOfflineApp() {
  const cache = await caches.open(cacheName);
  const shell = await fetch(shellURL, { cache: 'reload' });
  if (!shell.ok) throw new Error('ShadeRoute could not prepare its offline home screen.');

  const html = await shell.clone().text();
  // Vite adds fingerprinted scripts and styles to the built HTML.
  const entryAssets = localAssetURLs(html.matchAll(/<(?:link|script)\b[^>]*?\b(?:href|src)=["']([^"']+)["']/gi), shellURL);
  await cache.addAll([...new Set([...publicFiles.map((path) => new URL(path, scope).href), ...entryAssets])]);

  const linkedAssets = await Promise.all(entryAssets.map(async (url) => {
    const { pathname } = new URL(url);
    if (pathname.endsWith('.css')) {
      const css = await (await cache.match(url)).text();
      return localAssetURLs(css.matchAll(/url\(\s*["']?([^\s"')]+)["']?\s*\)/g), url);
    }
    if (pathname.endsWith('.js')) {
      const script = await (await cache.match(url)).text();
      // MapLibre's Vite worker URL lives inside the entry script, rather than in the HTML.
      return localAssetURLs(script.matchAll(/["'`]((?:(?:\/[\w.-]+)*\/assets\/|\.\.?\/)[\w./-]+-[\w-]{6,}\.m?js)["'`]/g), url);
    }
    return [];
  }));
  const dependencies = [...new Set(linkedAssets.flat())].filter((url) => !entryAssets.includes(url));
  if (dependencies.length) await cache.addAll(dependencies);

  await cache.put(shellURL, shell);
}

self.addEventListener('install', (event) => {
  event.waitUntil(seedOfflineApp().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => /^shaderoute-(?:(?:hot)?spots-)?offline-/.test(key) && key !== cacheName)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

async function navigationResponse(request) {
  const cache = await caches.open(cacheName);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);
  try {
    const response = await fetch(request, { signal: controller.signal });
    if (response.ok && new URL(request.url).pathname === scope.pathname) {
      await cache.put(shellURL, response.clone()).catch(() => {});
    }
    if (response.ok || response.status < 500) return response;
  } catch {
    // Use the pre-cached app shell if the network is unavailable.
  } finally {
    clearTimeout(timeout);
  }
  return await cache.match(shellURL) ?? Response.error();
}

async function assetResponse(request) {
  const cache = await caches.open(cacheName);
  // These same-origin static files have one representation per URL. Some hosts
  // send Vary: Origin, while precache requests and browser module requests use
  // different Origin headers for the same file.
  const cached = await cache.match(request, { ignoreVary: true });
  if (cached) return cached;

  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone()).catch(() => {});
  return response;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('range')) return;

  const url = new URL(request.url);
  if (url.origin === scope.origin && request.mode === 'navigate' && url.pathname === scope.pathname) {
    event.respondWith(navigationResponse(request));
  } else if (isAppAsset(url)) {
    event.respondWith(assetResponse(request));
  }
});

self.addEventListener('push', (event) => {
  let alert;
  try { alert = event.data?.json(); }
  catch { return; }
  if (alert?.type !== 'hotspot-resolved' || !/^[0-9a-f-]{36}$/i.test(alert.resolutionId)) return;

  event.waitUntil(self.registration.showNotification('Heat hotspot resolved', {
    body: 'An area you reported was marked resolved. Open ShadeRoute for the update.',
    icon: new URL('icons/icon-192.png', scope).href,
    badge: new URL('icons/icon-192.png', scope).href,
    tag: `resolution-${alert.resolutionId}`,
    data: { type: 'hotspot-resolved' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  if (event.notification.data?.type !== 'hotspot-resolved') return;
  event.notification.close();
  const target = new URL('./?view=updates', scope);

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existing = windows.find((window) => window.url.startsWith(scope.href));
    if (existing) {
      try {
        const updates = await existing.navigate(target.href);
        if (updates) return await updates.focus();
      } catch {
        // Open a fresh app window if the existing one can no longer navigate.
      }
    }
    return await self.clients.openWindow(target.href);
  })());
});
