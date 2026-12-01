const CACHE_PREFIX = "gwp-app-shell-";
const CACHE_NAME = CACHE_PREFIX + "v1";
const ROUTES = ["/", "/passes", "/passes/new", "/networks", "/backup", "/about"];
const APP_ASSETS = [
  "/manifest.webmanifest",
  "/app-icon.svg",
  "/app-icon-192.png",
  "/app-icon-512.png",
];

function appUrl(path) {
  return new URL(path, self.location.origin);
}

function isStaticAsset(url) {
  return (
    url.origin === self.location.origin &&
    (url.pathname.startsWith("/_next/static/") || APP_ASSETS.includes(url.pathname))
  );
}

function routeDependencies(html) {
  const dependencies = new Set();
  for (const [tag] of html.matchAll(/<(?:script|link)\b[^>]*>/gi)) {
    const attributes = tag.matchAll(/\s(?:src|href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi);
    for (const [, doubleQuoted, singleQuoted, unquoted] of attributes) {
      const url = appUrl((doubleQuoted ?? singleQuoted ?? unquoted).replaceAll("&amp;", "&"));
      if (isStaticAsset(url)) dependencies.add(url.href);
    }
  }

  // Next also includes some route chunks in the Flight data embedded in the document.
  for (const [, filename] of html.matchAll(
    /["'](?:\/_next\/)?(static\/(?:chunks|css|media)\/[^\s"'\\]+\.(?:js|css|woff2?))\\?["']/g,
  )) {
    dependencies.add(appUrl("/_next/" + filename).href);
  }
  return dependencies;
}

async function precache() {
  const documents = await Promise.all(
    ROUTES.map(async (route) => {
      const url = appUrl(route);
      const response = await fetch(url, { cache: "reload" });
      if (!response.ok || !response.headers.get("content-type")?.includes("text/html")) {
        throw new Error("Unable to precache document " + route);
      }
      return { url, response, dependencies: routeDependencies(await response.clone().text()) };
    }),
  );

  const assets = new Set(APP_ASSETS.map((path) => appUrl(path).href));
  for (const { dependencies } of documents) {
    for (const asset of dependencies) assets.add(asset);
  }

  const cache = await caches.open(CACHE_NAME);
  await cache.addAll([...assets].map((url) => new Request(url, { cache: "reload" })));
  await Promise.all(documents.map(({ url, response }) => cache.put(url, response)));
}

function fallbackRoute(pathname) {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (ROUTES.includes(path)) return path;
  if (path.startsWith("/passes/new/")) return "/passes/new";
  if (path.startsWith("/passes/")) return "/passes";
  if (path.startsWith("/networks/")) return "/networks";
  return null;
}

async function navigate(request, url) {
  try {
    return await fetch(request);
  } catch {
    const route = fallbackRoute(url.pathname);
    if (route !== null) {
      const cache = await caches.open(CACHE_NAME);
      const shell = await cache.match(appUrl(route));
      if (shell) return shell;
    }

    return new Response("オフラインです。この画面を開くにはネットワーク接続が必要です。", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
}

async function serveAsset(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

self.addEventListener("install", (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    event.respondWith(navigate(request, url));
  } else if (isStaticAsset(url)) {
    event.respondWith(serveAsset(request));
  }
});
