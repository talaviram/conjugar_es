// The site build supplies the version and inventory before this script.
const home = new URL(self.registration.scope);
const index = new URL("index.html", home);
const cachePrefix = `conjugar:${home.href}:`;
const cacheName = cachePrefix + build.version;
const files = new Set(build.files.map((file) => file === "index.html" ? home.href : new URL(file, home).href));

self.addEventListener("install", (event) => {
  const requests = [...files].map((url) => new Request(url, { cache: "reload" }));
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(requests)));
});

self.addEventListener("activate", (event) => {
  // Let the previous version finish serving its open tabs before discarding its cache.
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith(cachePrefix) && name !== cacheName)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

async function serve(request, url) {
  const cache = await caches.open(cacheName);
  return await cache.match(url) ?? fetch(request);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (request.mode === "navigate" && url.origin === home.origin &&
      [home.pathname, index.pathname].includes(url.pathname)) {
    event.respondWith(serve(request, home.href));
  } else if (files.has(url.href)) {
    event.respondWith(serve(request, url.href));
  }
});
