const assert = require("node:assert/strict");
const test = require("node:test");
const { parseBackup, serializeBackup, validateData } = require("../src/lib/backup.ts");
const { createCsv, csvField, csvFilename } = require("../src/lib/csv.ts");
const { createSeed } = require("../src/lib/seed.ts");
const {
  editStoredPass,
  importStorage,
  readStorage,
  RECOVERY_KEY,
  resetStorage,
  STORAGE_KEY,
  updateStorage,
  withStorageLock,
} = require("../src/lib/storage.ts");

const now = Date.parse("2026-01-31T16:10:00.000Z");

function memoryStorage() {
  const values = new Map();
  const writes = [];
  return {
    getItem(key) {
      return values.get(key) ?? null;
    },
    setItem(key, value) {
      values.set(key, value);
      writes.push(key);
    },
    removeItem(key) {
      values.delete(key);
    },
    writes,
  };
}

function fixture() {
  const storage = memoryStorage();
  const result = readStorage(storage, now);
  assert.equal(result.ok, true);
  return { storage, data: result.data };
}

function editedPass(latest, pass, changes) {
  return {
    ok: true,
    data: {
      ...latest,
      passes: latest.passes.map((record) =>
        record.id === pass.id ? { ...record, ...changes } : record,
      ),
    },
  };
}

test("JSON backup has a version and round-trips passwords and all data", () => {
  const data = createSeed(now);
  const backup = serializeBackup(data);
  assert.equal(JSON.parse(backup).version, 1);
  assert.deepEqual(parseBackup(backup), { ok: true, data });
});

test("JSON backup accepts a leading UTF-8 BOM", () => {
  assert.equal(parseBackup("\uFEFF" + serializeBackup(createSeed(now))).ok, true);
});

test("JSON backup rejects invalid syntax", () => {
  assert.match(parseBackup("{broken").error, /JSON/);
});

test("JSON backup rejects a different version", () => {
  const data = createSeed(now);
  assert.match(parseBackup(JSON.stringify({ version: 2, data })).error, /バージョン/);
});

test("JSON backup rejects a missing collection", () => {
  assert.equal(parseBackup('{"version":1,"data":{"networks":[]}}').ok, false);
});

test("JSON backup accepts a deliberately empty register", () => {
  const data = { networks: [], passes: [] };
  assert.deepEqual(parseBackup(serializeBackup(data)), { ok: true, data });
});

const badNetworkChanges = [
  ["a blank network SSID", { ssid: "  " }],
  ["a UTF-8 network SSID longer than 32 bytes", { ssid: "架".repeat(11) }],
  ["a zero network limit", { limit: 0 }],
  ["a fractional network limit", { limit: 1.5 }],
  ["a textual disabled flag", { disabled: "false" }],
];

for (const [label, changes] of badNetworkChanges) {
  test(`Backup rejects ${label}`, () => {
    const data = createSeed(now);
    Object.assign(data.networks[0], changes);
    assert.equal(parseBackup(serializeBackup(data)).ok, false);
  });
}

test("Backup rejects duplicate network IDs", () => {
  const data = createSeed(now);
  data.networks[1].id = data.networks[0].id;
  assert.equal(validateData(data).ok, false);
});

test("Backup rejects duplicate SSIDs after normalization", () => {
  const data = createSeed(now);
  data.networks[0].ssid = "Demo-A";
  data.networks[1].ssid = "ｄｅｍｏ-a";
  assert.equal(validateData(data).ok, false);
});

test("Backup rejects duplicate pass IDs", () => {
  const data = createSeed(now);
  data.passes.push({ ...data.passes[0] });
  assert.equal(validateData(data).ok, false);
});

test("Backup preserves historical SSID after removal from the network master", () => {
  const data = createSeed(now);
  const historical = data.passes.find((pass) => pass.collectedAt);
  data.networks = data.networks.filter((network) => network.id !== historical.networkId);
  data.passes = [historical];
  assert.deepEqual(parseBackup(serializeBackup(data)), { ok: true, data });
});

const badPassChanges = [
  ["an unknown recipient kind", () => ({ kind: "employee" })],
  ["a blank password", () => ({ password: " \t " })],
  ["a multiline password", () => ({ password: "demo\npassword" })],
  ["a non-existent date", () => ({ issuedAt: "2026-02-30T12:00:00.000Z" })],
  ["an expiry equal to issuance", (pass) => ({ expiresAt: pass.issuedAt })],
  ["an expiry earlier than issuance", () => ({ expiresAt: "2025-12-01T00:00:00.000Z" })],
  ["a start equal to expiry", (pass) => ({ startedAt: pass.expiresAt })],
  ["a collection before the start", (pass) => ({ collectedAt: pass.issuedAt })],
  [
    "a collection before expiry on an unhanded pass",
    (pass) => ({
      startedAt: null,
      collectedAt: pass.issuedAt,
    }),
  ],
];

for (const [label, changes] of badPassChanges) {
  test(`Backup rejects ${label}`, () => {
    const data = createSeed(now);
    const pass = data.passes.find(
      (record) => record.collectedAt && record.startedAt > record.issuedAt,
    );
    Object.assign(pass, changes(pass));
    assert.equal(parseBackup(serializeBackup(data)).ok, false);
  });
}

test("Storage first open writes a valid dated seed to gwp:v1", () => {
  const { storage, data } = fixture();
  assert.equal(STORAGE_KEY, "gwp:v1");
  assert.deepEqual(storage.writes, [STORAGE_KEY]);
  assert.deepEqual(JSON.parse(storage.getItem(STORAGE_KEY)), data);
});

test("Clock rollback leaves stored future records and raw bytes untouched", () => {
  const { storage, data } = fixture();
  const raw = storage.getItem(STORAGE_KEY);
  const earlier = Date.parse("2025-12-01T00:00:00.000Z");
  assert.deepEqual(readStorage(storage, earlier), { ok: true, data });
  assert.equal(storage.getItem(STORAGE_KEY), raw);
  assert.equal(storage.writes.length, 1);
});

for (const badRaw of ["", "{bad", "null", '{"networks":[],"passes":false}']) {
  test(`Storage preserves malformed raw ${JSON.stringify(badRaw)}`, () => {
    const storage = memoryStorage();
    storage.setItem(STORAGE_KEY, badRaw);
    assert.equal(readStorage(storage, now).ok, false);
    assert.equal(storage.getItem(STORAGE_KEY), badRaw);
    assert.deepEqual(storage.writes, [STORAGE_KEY]);
  });
}

test("Failed writes leave existing storage bytes intact", () => {
  const { storage } = fixture();
  const raw = storage.getItem(STORAGE_KEY);
  const restrictedStorage = {
    getItem: storage.getItem,
    setItem() {
      throw new Error("Quota exhausted");
    },
  };
  assert.equal(updateStorage(restrictedStorage, (data) => ({ ok: true, data })).ok, false);
  assert.equal(storage.getItem(STORAGE_KEY), raw);
});

test("A corrupt primary blocks ordinary mutations and keeps existing bytes", () => {
  const storage = memoryStorage();
  storage.setItem(STORAGE_KEY, "unreadable primary");
  const result = updateStorage(storage, () => {
    assert.fail("Corrupt primary cannot reach a mutation");
  });
  assert.equal(result.ok, false);
  assert.equal(storage.getItem(STORAGE_KEY), "unreadable primary");
});

test("Two tabs cannot save stale edits to the same pass", () => {
  const { storage, data } = fixture();
  const firstTabPass = data.passes[0];
  const secondTabPass = readStorage(storage, now).data.passes[0];
  assert.equal(
    editStoredPass(storage, firstTabPass, (latest, pass) =>
      editedPass(latest, pass, { purpose: "次回の説明資料の確認" }),
    ).ok,
    true,
  );
  const raw = storage.getItem(STORAGE_KEY);
  const result = editStoredPass(storage, secondTabPass, () => {
    assert.fail("Stale data cannot reach the save callback");
  });
  assert.match(result.error, /別のタブ/);
  assert.equal(storage.getItem(STORAGE_KEY), raw);
});

test("A pass removed in another tab is not recreated by a stale form", () => {
  const { storage, data } = fixture();
  const baseline = data.passes[0];
  updateStorage(storage, (latest) => ({
    ok: true,
    data: { ...latest, passes: latest.passes.filter((pass) => pass.id !== baseline.id) },
  }));
  assert.equal(editStoredPass(storage, baseline, () => assert.fail("Pass has vanished")).ok, false);
});

test("Saving a fresh form retains an unrelated change from another tab", () => {
  const { storage, data } = fixture();
  const [first, second] = data.passes;
  editStoredPass(storage, second, (latest, pass) =>
    editedPass(latest, pass, { owner: "受付担当" }),
  );
  const result = editStoredPass(storage, first, (latest, pass) =>
    editedPass(latest, pass, { purpose: "新しい目的" }),
  );
  assert.equal(result.data.passes[0].purpose, "新しい目的");
  assert.equal(result.data.passes[1].owner, "受付担当");
});

test("Explicit reset copies corrupt primary bytes before replacing them", () => {
  const storage = memoryStorage();
  storage.setItem(STORAGE_KEY, "");
  const result = resetStorage(storage, now);
  assert.equal(result.ok, true);
  assert.equal(storage.getItem(RECOVERY_KEY), "");
  assert.deepEqual(storage.writes, [STORAGE_KEY, RECOVERY_KEY, STORAGE_KEY]);
});

test("Reset retains two distinct corrupt copies when one is already in recovery", () => {
  const storage = memoryStorage();
  storage.setItem(STORAGE_KEY, "primary contents");
  storage.setItem(RECOVERY_KEY, "earlier contents");
  assert.equal(resetStorage(storage, now).ok, false);
  assert.equal(storage.getItem(STORAGE_KEY), "primary contents");
  assert.equal(storage.getItem(RECOVERY_KEY), "earlier contents");
});

test("Reset does not replace a corrupt primary when recovery cannot be written", () => {
  const storage = memoryStorage();
  storage.setItem(STORAGE_KEY, "only contents");
  const restrictedStorage = {
    getItem: storage.getItem,
    setItem() {
      throw new Error("Quota exhausted");
    },
  };
  assert.equal(resetStorage(restrictedStorage, now).ok, false);
  assert.equal(storage.getItem(STORAGE_KEY), "only contents");
});

test("Invalid backup data does not overwrite a valid saved copy", () => {
  const { storage, data } = fixture();
  const raw = storage.getItem(STORAGE_KEY);
  const incoming = { ...data, passes: [{ ...data.passes[0], password: "" }] };
  assert.equal(importStorage(storage, incoming, data).ok, false);
  assert.equal(storage.getItem(STORAGE_KEY), raw);
});

test("Valid backup import cannot overwrite a corrupt primary", () => {
  const storage = memoryStorage();
  storage.setItem(STORAGE_KEY, "only damaged copy");
  assert.equal(importStorage(storage, createSeed(now)).ok, false);
  assert.equal(storage.getItem(STORAGE_KEY), "only damaged copy");
});

test("Import is rejected when another tab changes the confirmation snapshot", () => {
  const { storage, data } = fixture();
  editStoredPass(storage, data.passes[0], (latest, pass) =>
    editedPass(latest, pass, { purpose: "別のタブで変更" }),
  );
  const raw = storage.getItem(STORAGE_KEY);
  assert.equal(importStorage(storage, createSeed(now), data).ok, false);
  assert.equal(storage.getItem(STORAGE_KEY), raw);
});

test("A confirmed valid import replaces the saved data", () => {
  const { storage, data } = fixture();
  const replacement = createSeed(now + 86_400_000);
  assert.deepEqual(importStorage(storage, replacement, data), { ok: true, data: replacement });
  assert.deepEqual(readStorage(storage, now), { ok: true, data: replacement });
});

test("Storage lock wrapper returns the action result", async () => {
  assert.equal(await withStorageLock(() => "saved"), "saved");
});

test("CSV uses a UTF-8 BOM and excludes the password header and values", () => {
  const { passes } = createSeed(now);
  const csv = createCsv(passes, now);
  assert.equal(csv.codePointAt(0), 0xfeff);
  assert.doesNotMatch(csv, /パスワード/);
  for (const { password } of passes) assert.equal(csv.includes(password), false);
});

test("CSV includes historical SSID, Japanese kind and state, and JST timestamps", () => {
  const pass = {
    ...createSeed(now).passes[0],
    ssid: "Demo-Historical-Snapshot",
    issuedAt: "2026-01-31T15:01:00.000Z",
    expiresAt: "2026-01-31T17:01:00.000Z",
    startedAt: "2026-01-31T15:05:00.000Z",
  };
  const csv = createCsv([pass], now);
  assert.match(csv, /"来客"/);
  assert.match(csv, /"Demo-Historical-Snapshot"/);
  assert.match(csv, /"2026-02-01 00:01"/);
  assert.match(csv, /"利用中"/);
  assert.equal(csv.split("\r\n").length, 3);
});

test("CSV filename switches months at JST midnight", () => {
  assert.equal(csvFilename(now), "guest-wifi-passes-2026-02-01.csv");
});

test("CSV escapes embedded commas, quotes, and line breaks as one quoted cell", () => {
  assert.equal(csvField('調査, "資料"\n共有'), '"調査, ""資料""\n共有"');
});

const unsafeFields = [
  "=1+1",
  "+SUM(A1)",
  "-2+4",
  "@SUM(A1)",
  " =10",
  "＝10",
  "\tXML",
  "\rXML",
  "\nXML",
];

for (const value of unsafeFields) {
  test(`CSV neutralizes formula input ${JSON.stringify(value)}`, () => {
    assert.equal(csvField(value), `"'${value}"`);
  });
}
