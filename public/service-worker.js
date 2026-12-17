/* Copyright (c) JOSIDIA. Parchar source attribution. */
const CACHE_NAME = "parchar-shell-v339";
const OFFLINE_URL = "/offline.html";

const CORE_ASSETS = [
  "/assets/ui/ad-on.svg",
  "/assets/ui/ad-off.svg",
  "/assets/ui/ad-play.svg",
  "/assets/ui/plus.svg",
  "/assets/ui/music.svg",
  "/index.html",
  "/descargar.html",
  "/loading.html",
  "/places.html",
  "/sites.html",
  "/events.html",
  "/events.js",
  "/events-admin.js",
  "/assets/ui/calendar-days.svg",
  "/rutas-bici.html",
  "/clients.html",
  "/admin.html",
  "/social.html",
  "/styles.css",
  "/app.js",
  "/theme.js",
  "/brand.js",
  "/update.js",
  "/ads.js",
  "/places.js",
  "/sites.js",
  "/site-disclosure.js",
  "/bike.js",
  "/bike-navigation.js",
  "/vendor/leaflet/leaflet.css",
  "/vendor/leaflet/leaflet.js",
  "/clients.js?v=100",
  "/admin.js",
  "/password-visibility.js",
  "/social.js",
  "/manifest.webmanifest",
  "/assets/parchar-logo.png",
  "/assets/parchar-uniform-patch.webp",
  "/models/parchar-astronaut.glb",
  "/models/josidia03-exterior-v4.glb",
  "/models/josidia03-flight-lod-exterior-v5.json",
  "/assets/spacecraft-orange-spherical.webp",
  "/assets/parchar-logo-home.png",
  "/assets/icons/parchar-pin.png",
  "/assets/icons/icon-192.png",
  "/assets/icons/icon-512.png",
  "/assets/icons/parchar-location-pin.png",
  "/assets/icons/apple-touch-icon-180.png",
  "/assets/ui/menu.svg",
  "/assets/ui/bell.svg",
  "/assets/ui/search.svg",
  "/assets/ui/map-pin.svg",
  "/assets/ui/utensils.svg",
  "/assets/ui/megaphone.svg",
  "/assets/ui/shield.svg",
  "/assets/ui/wine.svg",
  "/assets/ui/footprints.svg",
  "/assets/ui/bike.svg",
  "/assets/ui/map-pinned.svg",
  "/assets/ui/waves.svg",
  "/assets/ui/mountain.svg",
  "/assets/ui/sandwich.svg",
  "/assets/ui/store.svg",
  "/assets/ui/christmas-motifs.svg",
  "/assets/ui/feria-flores-motifs.svg",
  "/assets/ui/dia-madres-motifs.svg",
  "/assets/ui/amor-motifs.svg",
  "/assets/ui/halloween-motifs.svg",
  "/assets/ui/amor-amistad-motifs.svg",
  "/assets/ui/category-glass-atlas.png",
  "/assets/ui/charcos-waterfall-glass.png",
  "/assets/ui/pautar-glass.png",
  "/assets/ui/admin-glass.png",
  "/assets/ui/moon.svg",
  "/assets/ui/sun.svg",
  "/assets/ui/arrow-left.svg",
  "/assets/ui/user-round.svg",
  "/assets/ui/message-circle.svg",
  OFFLINE_URL,
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("message", (event) => {
  if (
    event.data?.type ===
    "SKIP_WAITING"
  ) {
    self.skipWaiting();
  }
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;

  if (request.method !== "GET") {
    return;
  }

  const url = new URL(request.url);

  if (url.origin !== self.location.origin) {
    return;
  }

  if (url.pathname.startsWith("/api/")) {
    event.respondWith(fetch(request));
    return;
  }

  if (request.mode === "navigate") {
    if (url.searchParams.has("app-refresh")) {
      event.respondWith(
        fetch(new Request(request, { cache: "no-store" })).catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          return (await cache.match(url.pathname, { ignoreSearch: true })) ||
            (await cache.match(OFFLINE_URL));
        })
      );
      return;
    }
    const refresh = fetch(request).then(async (response) => {
      if (response.status === 200) {
        const html = await response.clone().text();
        // Do not replace the installed app with a hosting-provider waiting page.
        if (html.includes('class="splash"') || html.includes('class="theme-body') || html.includes('class="spatial-body"') || html.includes('class="planet-body"')) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response.clone());
        }
      }
      return response;
    });
    event.waitUntil(refresh.catch(() => {}));
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        // Moderation must not reopen an outdated fullscreen layout from the PWA cache.
        if (url.pathname === "/creative-admin.html") return refresh;
        const cached = await cache.match(
          url.pathname === "/" ||
          (url.pathname === "/index.html" && url.searchParams.get("source") === "pwa")
            ? "/loading.html"
            : request,
          { ignoreSearch: true }
        );
        if (cached) return cached;
        try {
          return await refresh;
        } catch {
          return (
            (await cache.match(request, {
              ignoreSearch: true,
            })) ||
            (await cache.match("/index.html")) ||
            (await cache.match(OFFLINE_URL))
          );
        }
      })
    );
    return;
  }

  const shouldRefreshFromNetwork =
    /\.(?:css|html|js|webmanifest)$/i.test(
      url.pathname
    );

  if (shouldRefreshFromNetwork) {
    const refresh = fetch(request).then(async (response) => {
      const type = response.headers.get("content-type") || "";
      const isExpectedType = url.pathname.endsWith(".html")
        ? type.includes("text/html")
        : url.pathname.endsWith(".css")
          ? type.includes("text/css")
          : url.pathname.endsWith(".js")
            ? /(?:javascript|ecmascript)/i.test(type)
            : /json|manifest/i.test(type);
      if (response.status === 200 && isExpectedType) {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, response.clone());
      }
      return response;
    });
    event.waitUntil(refresh.catch(() => {}));
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const worldAsset = /^\/(?:creative[a-z0-9.-]*|spatial-wall[a-z0-9.-]*|planet[a-z0-9.-]*)\.(?:js|css)$/i.test(url.pathname);
        const cached = await cache.match(request, { ignoreSearch: !worldAsset });
        if (cached) return cached;
        return refresh;
      })
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) {
        return cached;
      }

      return fetch(request).then((networkResponse) => {
        if (
          !networkResponse ||
          networkResponse.status !== 200
        ) {
          return networkResponse;
        }

        const responseCopy =
          networkResponse.clone();
        caches.open(CACHE_NAME).then((cache) => {
          cache.put(request, responseCopy);
        });

        return networkResponse;
      });
    })
  );
});
