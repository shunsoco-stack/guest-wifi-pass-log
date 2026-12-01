const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { runInNewContext } = require("node:vm");

const source = readFileSync(path.join(__dirname, "../public/sw.js"), "utf8");
const origin = "https://wifi.test";
const routes = new Map([
  ["/", "home"],
  ["/passes", "history"],
  ["/passes/new", "issue"],
  ["/networks", "networks"],
  ["/backup", "backup"],
  ["/about", "about"],
]);

function fixture({ failingPath, invalidDocument } = {}) {
  const listeners = new Map();
  const stores = new Map();
  const requests = [];
  let offline = false;
  let skipped = false;
  let claimed = false;

  async function fetch(request) {
    const url = new URL(request.url ?? request);
    requests.push(url.pathname + url.search);
    if (offline) throw new TypeError("Offline");
    if (url.pathname === failingPath) return new Response("Missing", { status: 404 });
    const page = routes.get(url.pathname);
    if (!page) return new Response("Asset " + url.pathname);
    return new Response(
      `<title>${page}</title>
      <link rel='stylesheet' href='/_next/static/chunks/${page}.css?v=1&amp;x=2'>
      <script src="${origin}/_next/static/chunks/${page}.js" async></script>
      <script src="/_next/static/chunks/shared.js"></script>
      <script src="https://third-party.test/_next/static/chunks/third-party.js"></script>
      <script>self.__next_f.push([1,"\\"static/chunks/${page}-flight.js\\""]);</script>`,
      {
        headers: { "Content-Type": url.pathname === invalidDocument ? "text/plain" : "text/html" },
      },
    );
  }

  const keyOf = (request) => new URL(request.url ?? request).href;
  const caches = {
    keys: async () => [...stores.keys()],
    delete: async (name) => stores.delete(name),
    open: async (name) => {
      if (!stores.has(name)) stores.set(name, new Map());
      const data = stores.get(name);
      return {
        match: async (key) => data.get(keyOf(key))?.clone(),
        put: async (key, response) => data.set(keyOf(key), response.clone()),
        addAll: async (keys) => {
          const entries = await Promise.all(
            keys.map(async (key) => {
              const response = await fetch(key);
              if (!response.ok) throw new TypeError("Asset failed");
              return [keyOf(key), response];
            }),
          );
          for (const [key, response] of entries) data.set(key, response);
        },
      };
    },
  };
  const self = {
    location: { origin },
    addEventListener(name, handler) {
      listeners.set(name, handler);
    },
    skipWaiting: async () => {
      skipped = true;
    },
    clients: {
      claim: async () => {
        claimed = true;
      },
    },
  };
  runInNewContext(source, { self, URL, Request, Response, fetch, caches });

  function dispatch(name) {
    let completion;
    listeners.get(name)({
      waitUntil: (promise) => {
        completion = promise;
      },
    });
    return completion;
  }

  function fetchEvent(url, { mode = "navigate", method = "GET" } = {}) {
    let completion;
    listeners.get("fetch")({
      request: { url: new URL(url, origin).href, mode, method },
      respondWith: (promise) => {
        completion = promise;
      },
    });
    return completion;
  }

  return {
    requests,
    stores,
    caches,
    dispatch,
    fetchEvent,
    goOffline: () => {
      offline = true;
    },
    state: () => ({ skipped, claimed }),
  };
}

test("Service Worker precaches the six page documents and fixed application assets", async () => {
  const worker = fixture();
  await worker.dispatch("install");
  assert.equal(worker.state().skipped, true);
  const cache = [...worker.stores.values()][0];
  const expected = [
    ...routes.keys(),
    "/manifest.webmanifest",
    "/app-icon.svg",
    "/app-icon-192.png",
    "/app-icon-512.png",
  ];
  for (const entry of expected) assert.ok(cache.has(origin + entry), entry);
});

for (const [route, page] of routes) {
  test(`Service Worker precaches ${route} scripts, linked CSS and embedded Flight chunks`, async () => {
    const worker = fixture();
    await worker.dispatch("install");
    const cache = [...worker.stores.values()][0];
    for (const asset of [`${page}.js`, `${page}.css?v=1&x=2`, `${page}-flight.js`]) {
      assert.ok(cache.has(`${origin}/_next/static/chunks/${asset}`), asset);
    }
  });
}

test("Service Worker downloads shared dependencies only once and ignores other origins", async () => {
  const worker = fixture();
  await worker.dispatch("install");
  assert.equal(worker.requests.filter((path) => path.endsWith("/shared.js")).length, 1);
  assert.equal(
    worker.requests.some((path) => path.endsWith("/third-party.js")),
    false,
  );
});

test("Service Worker install waits for every required route and fails on missing assets", async () => {
  const worker = fixture({ failingPath: "/_next/static/chunks/networks.js" });
  await assert.rejects(worker.dispatch("install"), /Asset failed/);
  assert.equal(worker.state().skipped, false);
});

test("Service Worker install rejects route responses that are not documents", async () => {
  const worker = fixture({ invalidDocument: "/passes/new" });
  await assert.rejects(worker.dispatch("install"), /Unable to precache document/);
  assert.equal(worker.state().skipped, false);
});

test("Service Worker activation removes only outdated caches owned by this app", async () => {
  const worker = fixture();
  await worker.caches.open("gwp-app-shell-old");
  await worker.caches.open("unrelated");
  await worker.dispatch("install");
  await worker.dispatch("activate");
  assert.equal(worker.stores.has("gwp-app-shell-old"), false);
  assert.equal(worker.stores.has("unrelated"), true);
  assert.equal(worker.state().claimed, true);
});

const deepRoutes = [
  ["/passes?status=expired", "history"],
  ["/passes?record=sample", "history"],
  ["/passes/new?edit=sample", "issue"],
  ["/passes/record/sample", "history"],
  ["/passes/new/sample/edit/", "issue"],
  ["/networks/details/sample", "networks"],
  ["/backup/", "backup"],
  ["/about", "about"],
];
for (const [route, page] of deepRoutes) {
  test(`Service Worker returns the ${page} shell for ${route} without a prior page visit`, async () => {
    const worker = fixture();
    await worker.dispatch("install");
    worker.goOffline();
    const response = await worker.fetchEvent(route);
    assert.equal(response.status, 200);
    assert.match(await response.text(), new RegExp(`<title>${page}</title>`));
  });
}

test("Service Worker serves route-specific assets from precache while offline", async () => {
  const worker = fixture();
  await worker.dispatch("install");
  worker.goOffline();
  const response = await worker.fetchEvent("/_next/static/chunks/networks.js", { mode: "cors" });
  assert.equal(await response.text(), "Asset /_next/static/chunks/networks.js");
});

test("Service Worker caches newly requested same-origin build assets", async () => {
  const worker = fixture();
  const asset = "/_next/static/chunks/lazy.js";
  await worker.fetchEvent(asset, { mode: "cors" });
  worker.goOffline();
  const response = await worker.fetchEvent(asset, { mode: "cors" });
  assert.equal(await response.text(), "Asset " + asset);
  assert.equal(worker.requests.filter((path) => path === asset).length, 1);
});

test("Service Worker responds with an offline status for an unrelated path", async () => {
  const worker = fixture();
  await worker.dispatch("install");
  worker.goOffline();
  const response = await worker.fetchEvent("/unrelated");
  assert.equal(response.status, 503);
  assert.match(await response.text(), /オフライン/);
});

test("Service Worker leaves cross-origin, write and RSC requests untouched", () => {
  const worker = fixture();
  assert.equal(worker.fetchEvent("https://outside.test/"), undefined);
  assert.equal(worker.fetchEvent("/passes", { method: "POST" }), undefined);
  assert.equal(worker.fetchEvent("/passes?_rsc=abc", { mode: "cors" }), undefined);
});
