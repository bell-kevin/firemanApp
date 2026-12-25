// Keeps a copy of the whole app on the device, so it opens with no signal.
// The build fills in the list of files and a version made from their contents.

const VERSION = "__VERSION__";
const FILES = ["__FILES__"];
const CACHE = `worksheet-${VERSION}`;

// Every file or none: a copy with a file missing would fail at a fire.
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: "reload" }))))
  );
  // A newer version waits here. It never takes over by itself, because that
  // could happen in the middle of an incident. The page says when. Once every
  // page of the app is closed, the browser lets it in at the next opening.
});

self.addEventListener("message", (event) => {
  if (event.data === "use-new-version") self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("worksheet-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// The copy on the device always comes first, so a weak signal can't slow the
// app down either.
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || !request.url.startsWith(self.registration.scope)) return;
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const saved = await cache.match(request.mode === "navigate" ? "./index.html" : request, { ignoreSearch: true, ignoreVary: true });
      return saved ?? fetch(request);
    })
  );
});
