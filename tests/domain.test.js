const assert = require("node:assert/strict");
const test = require("node:test");
const {
  DAY,
  HOUR,
  MINUTE,
  isIsoDate,
  jstDate,
  jstDateTime,
  jstDayStart,
  jstInputValue,
  jstTime,
  parseJstInput,
} = require("../src/lib/dates.ts");
const { deleteNetwork, isSsid, saveNetwork, ssidKey } = require("../src/lib/networks.ts");
const {
  PASS_KIND_LABELS,
  PASS_STATUS_LABELS,
  activePasses,
  cancelPass,
  collectPass,
  filterPasses,
  getDashboard,
  getPassStatus,
  issuePass,
  peakConcurrent,
  startPass,
  updatePass,
} = require("../src/lib/passes.ts");
const { createSeed } = require("../src/lib/seed.ts");

const now = Date.parse("2026-11-30T15:05:00.000Z");
const at = (minutes = 0) => new Date(now + minutes * MINUTE).toISOString();
const details = {
  recipient: "設備の担当",
  kind: "vendor",
  owner: "受付係",
  purpose: "点検の報告",
  networkId: "guest",
  password: "fiction-30",
  issuedAt: at(-2),
  expiresAt: at(120),
};
const network = {
  id: "guest",
  ssid: "Demo-Guest",
  limit: 2,
  notes: "受付の接続先",
  disabled: false,
};
const vendor = { ...network, id: "vendor", ssid: "Demo-Vendor" };
const disabled = { ...network, id: "closed", ssid: "Demo-Closed", disabled: true };
const data = (passes = [], networks = [network, vendor, disabled]) => ({ networks, passes });
const input = (changes = {}) => ({ ...details, id: "new", startNow: false, ...changes });
const pass = (changes = {}) => ({
  ...details,
  id: "existing",
  ssid: network.ssid,
  startedAt: null,
  collectedAt: null,
  ...changes,
});
const active = (changes = {}) => pass({ startedAt: at(-1), ...changes });
const ids = (passes) => passes.map(({ id }) => id);

function success(result) {
  assert.equal(result.ok, true, result.error);
  return result.data;
}

function failure(result, message) {
  assert.equal(result.ok, false);
  assert.match(result.error, message);
}

for (const [local, utc] of [
  ["2026-12-01T00:00", "2026-11-30T15:00:00.000Z"],
  ["2027-01-01T00:00", "2026-12-31T15:00:00.000Z"],
  ["2028-02-29T08:35", "2028-02-28T23:35:00.000Z"],
  ["2027-03-31T23:59", "2027-03-31T14:59:00.000Z"],
]) {
  test(`日本時間の入力をUTCへ変換する ${local}`, () => assert.equal(parseJstInput(local), utc));
  test(`UTCから日本時間の入力値へ変換する ${utc}`, () => assert.equal(jstInputValue(utc), local));
}

for (const local of [
  "2026-02-29T12:00",
  "2026-04-31T12:00",
  "2026-12-01T24:00",
  "2026-12-01T00:60",
  "2026-12-01T0:00",
  "2026-12-01T00:05:00",
  "2026-12-01T00:05Z",
  "",
]) {
  test(`無効な日本時間の入力を拒否する ${JSON.stringify(local)}`, () => {
    assert.equal(parseJstInput(local), null);
  });
}

test("日本時間の日付はUTCの15時に切り替わる", () => {
  assert.equal(jstDate("2026-11-30T14:59:59.999Z"), "2026-11-30");
  assert.equal(jstDate("2026-11-30T15:00:00.000Z"), "2026-12-01");
});
test("日本時間の時刻は秒を省く", () => assert.equal(jstTime(new Date(now + 59999)), "00:05"));
test("日本時間の日時は日付と時刻を空白で区切る", () => {
  assert.equal(jstDateTime(now), "2026-12-01 00:05");
});
test("日本時間の日始めは前日のUTC15時になる", () => {
  assert.equal(jstDayStart(now), Date.parse("2026-11-30T15:00:00.000Z"));
});
test("正規のISO日時を受理する", () => assert.equal(isIsoDate(at()), true));
for (const value of ["2026-02-30T00:00:00.000Z", "2026-12-01T00:05:00+09:00", null, 0]) {
  test(`正規のISO日時でない値を拒否する ${JSON.stringify(value)}`, () => {
    assert.equal(isIsoDate(value), false);
  });
}

for (const [label, record, expected] of [
  ["期限前の未渡し", pass(), "pending"],
  ["期限前の利用中", active(), "active"],
  ["期限の1ミリ秒前", active({ expiresAt: new Date(now + 1).toISOString() }), "active"],
  ["期限と同じ時刻", active({ expiresAt: at() }), "expired"],
  ["未渡しの期限切れ", pass({ expiresAt: at(-1) }), "expired"],
  ["期限前の回収", active({ collectedAt: at() }), "collected"],
  ["期限後の回収", active({ expiresAt: at(-1), collectedAt: at() }), "collected"],
]) {
  test(`状態を判定する ${label}`, () => assert.equal(getPassStatus(record, now), expected));
}

test("状態名と種別に日本語の表示名がある", () => {
  assert.deepEqual(Object.values(PASS_STATUS_LABELS), ["未渡し", "利用中", "回収済み", "期限切れ"]);
  assert.deepEqual(Object.values(PASS_KIND_LABELS), ["来客", "業者"]);
});

const period = (from, to) => ({ issuedAt: at(from), expiresAt: at(to) });
for (const [label, periods, expected] of [
  ["記録なし", [], 0],
  ["1区間", [period(0, 10)], 1],
  ["離れた区間", [period(0, 10), period(20, 30)], 1],
  ["終了と開始が同時刻", [period(0, 10), period(10, 20)], 1],
  ["同じ時間に3件", [period(0, 10), period(0, 10), period(0, 10)], 3],
  ["別々に重なる区間", [period(4, 12), period(6, 10), period(2, 6)], 2],
]) {
  test(`同時利用の最大数を求める ${label}`, () => assert.equal(peakConcurrent(periods), expected));
}

test("利用中の一覧は接続先と現在の状態を照合する", () => {
  const entries = [
    active(),
    pass({ id: "pending" }),
    active({ id: "expired", expiresAt: at() }),
    active({ id: "collected", collectedAt: at() }),
    active({ id: "other", networkId: "vendor", ssid: vendor.ssid }),
  ];
  assert.deepEqual(ids(activePasses(data(entries), "guest", now)), ["existing"]);
});

test("未渡しで発行すると発行時点のSSIDを記録する", () => {
  const store = data();
  const issued = success(issuePass(store, input(), now)).passes[0];
  assert.deepEqual(issued, pass({ id: "new" }));
  assert.deepEqual(store.passes, []);
});
test("渡して発行すると利用開始時刻を記録する", () => {
  const issued = success(issuePass(data(), input({ startNow: true }), now)).passes[0];
  assert.equal(issued.startedAt, at());
  assert.equal(getPassStatus(issued, now), "active");
});
test("発行時に入力の前後空白を整理しパスワードは入力どおりに保存する", () => {
  const changes = { recipient: " 担当 ", owner: " 受付 ", purpose: " 点検 ", password: " demo-1 " };
  const issued = success(issuePass(data(), input(changes), now)).passes[0];
  assert.equal(issued.recipient, "担当");
  assert.equal(issued.owner, "受付");
  assert.equal(issued.purpose, "点検");
  assert.equal(issued.password, " demo-1 ");
});

for (const [label, changes, message] of [
  ["渡し先が空欄", { recipient: " " }, /渡し先/],
  ["渡し先が81文字", { recipient: "あ".repeat(81) }, /80文字/],
  ["種別が未定義", { kind: "other" }, /種別/],
  ["担当者が空欄", { owner: "" }, /担当者/],
  ["目的が空欄", { purpose: "　" }, /目的/],
  ["仮パスワードが空欄", { password: "" }, /パスワード/],
  ["仮パスワードが空白だけ", { password: " 　" }, /パスワード/],
  ["仮パスワードに改行", { password: "demo\nline" }, /改行/],
  ["仮パスワードが129文字", { password: "a".repeat(129) }, /128文字/],
  ["発行日時が不正", { issuedAt: "2026-02-30T00:00:00.000Z" }, /正しい日時/],
  ["期限が発行より前", { expiresAt: at(-3) }, /発行日時より後/],
  ["期限が発行と同じ", { expiresAt: at(-2) }, /発行日時より後/],
  ["発行日時が未来", { issuedAt: at(1) }, /現在より後/],
  ["期限が現在と同じ", { expiresAt: at() }, /現在より後/],
  ["接続先が未選択", { networkId: "" }, /ネットワークを選んで/],
  ["接続先が停止中", { networkId: "closed" }, /利用停止中/],
  ["識別子が重複", { id: "existing" }, /重複/],
]) {
  test(`発行を拒否する ${label}`, () =>
    failure(issuePass(data([pass()]), input(changes), now), message));
}

const full = data([active(), active({ id: "second" })]);
test("上限いっぱいの接続先では未渡しの発行も拒否する", () => {
  failure(issuePass(full, input(), now), /Demo-Guest.*2件/);
});
test("上限ちょうどまで利用開始を伴う発行ができる", () => {
  const issued = success(issuePass(data([active()]), input({ startNow: true }), now));
  assert.equal(activePasses(issued, "guest", now).length, 2);
});
test("別SSIDの利用中パスは発行上限に含めない", () => {
  const issued = success(issuePass(full, input({ networkId: "vendor" }), now));
  assert.equal(issued.passes.at(-1).ssid, vendor.ssid);
});
test("期限切れと回収済みのパスは発行上限に含めない", () => {
  const expired = active({ expiresAt: at() });
  const collected = active({ id: "collected", collectedAt: at() });
  assert.equal(success(issuePass(data([expired, collected]), input(), now)).passes.length, 3);
});
test("未渡しのパスは発行上限に含めない", () => {
  const store = data([pass(), pass({ id: "second" }), pass({ id: "third" })]);
  assert.equal(success(issuePass(store, input(), now)).passes.length, 4);
});

test("未渡しのパスを利用開始にできる", () => {
  const revised = success(startPass(data([pass()]), "existing", now)).passes[0];
  assert.equal(revised.startedAt, at());
});
for (const [label, store, message] of [
  ["発行記録がない", data(), /見つかりません/],
  ["すでに利用中", data([active()]), /未渡し/],
  ["期限切れ", data([pass({ expiresAt: at() })]), /有効期限内/],
  ["時計が発行前", data([pass({ issuedAt: at(1) })]), /端末の時計/],
  ["接続先が消えている", data([pass()], []), /削除/],
  ["接続先が停止中", data([pass({ networkId: "closed" })]), /利用停止中/],
  [
    "接続先が満員",
    data([pass(), ...full.passes.map((item, index) => ({ ...item, id: `active-${index}` }))]),
    /同時利用上限/,
  ],
]) {
  test(`利用開始を拒否する ${label}`, () => failure(startPass(store, "existing", now), message));
}

for (const [label, record] of [
  ["利用中", active()],
  ["利用開始後に期限切れ", active({ expiresAt: at() })],
  ["未渡しで期限切れ", pass({ expiresAt: at() })],
]) {
  test(`回収時刻を記録する ${label}`, () => {
    const revised = success(collectPass(data([record]), record.id, now)).passes[0];
    assert.equal(revised.collectedAt, at());
  });
}
for (const [label, record, message] of [
  ["未渡しで有効期限内", pass(), /利用中または期限切れ/],
  ["回収済み", active({ collectedAt: at() }), /利用中または期限切れ/],
  ["時計が利用開始より前", active({ startedAt: at(1) }), /端末の時計/],
]) {
  test(`回収を拒否する ${label}`, () =>
    failure(collectPass(data([record]), record.id, now), message));
}
test("取消対象の記録だけを除く", () => {
  const store = data([pass(), pass({ id: "other" })]);
  assert.deepEqual(ids(success(cancelPass(store, "existing", now)).passes), ["other"]);
  assert.equal(store.passes.length, 2);
});
for (const [label, record, message] of [
  ["利用中", active(), /利用開始後/],
  ["利用後の期限切れ", active({ expiresAt: at() }), /回収として記録/],
  ["未渡しで期限切れを回収済み", pass({ collectedAt: at(), expiresAt: at() }), /回収済み/],
]) {
  test(`取消を拒否する ${label}`, () =>
    failure(cancelPass(data([record]), record.id, now), message));
}

test("未渡しパスの接続先とSSIDを変更できる", () => {
  const revised = success(
    updatePass(data([pass()]), "existing", { ...details, networkId: "vendor" }, now),
  );
  assert.equal(revised.passes[0].networkId, "vendor");
  assert.equal(revised.passes[0].ssid, vendor.ssid);
});
test("利用中のパスを延長する際は自分を二重に数えない", () => {
  const store = data([active(), active({ id: "other" })]);
  const revised = success(updatePass(store, "existing", { ...details, expiresAt: at(180) }, now));
  assert.equal(revised.passes[0].expiresAt, at(180));
});
test("期限切れのパスは同じ期限のまま目的を訂正できる", () => {
  const expiresAt = at(-1);
  const revised = success(
    updatePass(
      data([pass({ expiresAt })]),
      "existing",
      { ...details, expiresAt, purpose: "訂正後" },
      now,
    ),
  );
  assert.equal(revised.passes[0].purpose, "訂正後");
  assert.equal(getPassStatus(revised.passes[0], now), "expired");
});
for (const [label, record, changes, message] of [
  ["開始後に接続先を変更", active(), { networkId: "vendor" }, /利用開始後/],
  ["開始後に発行時刻を変更", active(), { issuedAt: at(-3) }, /利用開始後/],
  [
    "開始時刻より前に期限を変更",
    active({ startedAt: at(20) }),
    { expiresAt: at(15) },
    /利用開始日時より後/,
  ],
  ["停止中の接続先に変更", pass(), { networkId: "closed" }, /利用停止中/],
  ["回収済みを編集", active({ collectedAt: at() }), { purpose: "訂正" }, /回収済み/],
]) {
  test(`編集を拒否する ${label}`, () => {
    failure(updatePass(data([record]), record.id, { ...details, ...changes }, now), message);
  });
}

test("SSIDの照合時に空白と文字幅と英字大小を正規化する", () => {
  assert.equal(ssidKey("　Ｄｅｍｏ-Ｇｕｅｓｔ "), "demo-guest");
});
for (const [label, sample, expected] of [
  ["ASCIIの32バイト", "a".repeat(32), true],
  ["ASCIIの33バイト", "a".repeat(33), false],
  ["日本語を含む32バイト", `${"仮".repeat(10)}ab`, true],
  ["日本語の33バイト", "仮".repeat(11), false],
  ["途中に制御文字", "demo\tssid", false],
  ["空白だけ", "　 ", false],
]) {
  test(`SSIDの入力範囲を検証する ${label}`, () => assert.equal(isSsid(sample), expected));
}
test("接続先を追加してSSIDと備考の前後空白を整理する", () => {
  const item = { ...network, id: "another", ssid: " New-Demo ", notes: " 備考 " };
  const store = success(saveNetwork(data(), item, now));
  assert.deepEqual(store.networks.at(-1), { ...item, ssid: "New-Demo", notes: "備考" });
});
test("既存ネットワークを停止しても利用中の記録を残す", () => {
  const store = success(saveNetwork(data([active()]), { ...network, disabled: true }, now));
  assert.equal(store.networks[0].disabled, true);
  assert.equal(getPassStatus(store.passes[0], now), "active");
});
for (const [label, changes, message] of [
  ["SSIDが文字幅と大小だけ違う", { ssid: "Ｄｅｍｏ-ＶＥＮＤＯＲ" }, /すでに登録/],
  ["上限が0", { limit: 0 }, /整数/],
  ["上限が小数", { limit: 2.5 }, /整数/],
  ["上限が1000", { limit: 1000 }, /999/],
  ["備考が301文字", { notes: "あ".repeat(301) }, /300文字/],
]) {
  test(`ネットワークの保存を拒否する ${label}`, () =>
    failure(saveNetwork(data(), { ...network, ...changes }, now), message));
}
test("利用中の件数より下に上限を下げない", () => {
  failure(saveNetwork(full, { ...network, limit: 1 }, now), /現在の同時利用数/);
});
test("利用中のパスがある接続先を削除できない", () => {
  failure(deleteNetwork(data([active()]), network.id, now), /利用中/);
});
test("利用停止中でも利用中のパスが残れば削除できない", () => {
  failure(deleteNetwork(data([active({ networkId: "closed" })]), "closed", now), /利用中/);
});
test("利用中のパスがなくなれば削除できSSIDが履歴に残る", () => {
  const store = success(deleteNetwork(data([active({ collectedAt: at() })]), network.id, now));
  assert.equal(
    store.networks.some(({ id }) => id === network.id),
    false,
  );
  assert.equal(store.passes[0].ssid, network.ssid);
});

const renamed = { ...network, ssid: "Demo-Replacement" };
test("発行後にSSIDが変更された未渡しパスは利用開始できない", () => {
  const store = data([pass()], [renamed]);
  failure(startPass(store, "existing", now), /SSID/);
});
test("未渡しパスを保存し直すと変更後のSSIDで利用開始できる", () => {
  const store = data([pass()], [renamed]);
  const revised = success(updatePass(store, "existing", details, now));
  assert.equal(revised.passes[0].ssid, renamed.ssid);
  assert.equal(success(startPass(revised, "existing", now)).passes[0].startedAt, at());
});
test("利用中のパスは備考の訂正時も発行時のSSIDを保持する", () => {
  const store = data([active()], [renamed]);
  const revised = success(
    updatePass(store, "existing", { ...details, purpose: "点検目的の追記" }, now),
  );
  assert.equal(revised.passes[0].ssid, network.ssid);
});
test("接続先の識別子が異なっても同じSSIDの利用中パスを上限に含める", () => {
  const reused = { ...vendor, ssid: network.ssid, limit: 1 };
  const store = data([active()], [renamed, reused]);
  failure(issuePass(store, input({ networkId: reused.id }), now), /同時利用上限/);
});
test("利用開始済みのパスを延長するときは保持しているSSIDの現在の上限を見る", () => {
  const reused = { ...vendor, ssid: network.ssid, limit: 1 };
  const expired = active({ id: "expired", expiresAt: at(-1) });
  const occupying = active({ id: "other", networkId: reused.id, ssid: reused.ssid });
  const store = data([expired, occupying], [renamed, reused]);
  failure(updatePass(store, "expired", { ...expired, expiresAt: at(60) }, now), /同時利用上限/);
});
test("保持しているSSIDに空きがあれば期限切れの利用開始済みパスを延長できる", () => {
  const reused = { ...vendor, ssid: network.ssid, limit: 2 };
  const expired = active({ id: "expired", expiresAt: at(-1) });
  const occupying = active({ id: "other", networkId: reused.id, ssid: reused.ssid });
  const store = data([expired, occupying], [renamed, reused]);
  const revised = success(updatePass(store, "expired", { ...expired, expiresAt: at(60) }, now));
  const extended = revised.passes.find((item) => item.id === "expired");
  assert.equal(extended.expiresAt, at(60));
  assert.equal(extended.ssid, network.ssid);
});

const history = data([
  pass({
    id: "older",
    issuedAt: at(-6),
    expiresAt: at(180),
    kind: "visitor",
    recipient: "下見担当",
  }),
  active({ id: "soon", issuedAt: at(-4), expiresAt: at(1), recipient: "Ａ班の担当" }),
  active({ id: "edge", issuedAt: at(-1), expiresAt: at(120), networkId: "vendor" }),
  pass({ id: "later", expiresAt: new Date(now + 2 * HOUR + 1).toISOString() }),
  active({ id: "done", expiresAt: at(4), collectedAt: at() }),
  pass({ id: "due", issuedAt: at(-20), expiresAt: at() }),
  pass({ id: "oldest", issuedAt: at(-30), expiresAt: at(-6) }),
]);

for (const [label, filters, expected] of [
  ["日本時間の同日", { from: "2026-12-01", to: "2026-12-01" }, ["edge", "later", "done", "soon"]],
  ["終了日は範囲に含む", { to: "2026-11-30" }, ["older", "due", "oldest"]],
  ["種別", { kind: "visitor" }, ["older"]],
  ["SSIDに対応する識別子", { networkId: "vendor" }, ["edge"]],
  ["状態", { status: "expired" }, ["due", "oldest"]],
  ["渡し先の部分一致", { recipient: " a班 " }, ["soon"]],
  ["条件を組み合わせる", { kind: "vendor", status: "active", networkId: "vendor" }, ["edge"]],
  ["一致なし", { kind: "visitor", status: "active" }, []],
]) {
  test(`発行履歴を絞り込む ${label}`, () =>
    assert.deepEqual(ids(filterPasses(history, filters, now)), expected));
}
for (const [label, section, expected] of [
  ["当日の発行を発行順で上から表示", "today", ["edge", "later", "done", "soon"]],
  ["期限まで2時間ちょうどを含めて表示", "expiring", ["soon", "edge"]],
  ["期限切れ未回収を古い期限から表示", "overdue", ["oldest", "due"]],
  ["利用停止の接続先を表示", "disabled", ["closed"]],
]) {
  test(`ホームに表示する ${label}`, () =>
    assert.deepEqual(ids(getDashboard(history, now)[section]), expected));
}

for (const local of [
  "2026-12-01T00:00",
  "2026-12-01T00:05",
  "2027-01-31T23:57",
  "2028-02-29T09:40",
]) {
  const openedAt = Date.parse(parseJstInput(local));
  const seeded = createSeed(openedAt);
  const dashboard = getDashboard(seeded, openedAt);
  test(`シードは今日とそれ以前の発行が混ざる ${local}`, () => {
    assert.ok(dashboard.today.length >= 2 && dashboard.today.length < seeded.passes.length);
    assert.ok(dashboard.today.every(({ issuedAt }) => jstDate(issuedAt) === local.slice(0, 10)));
  });
  test(`シードには利用中と期限間近と期限切れがある ${local}`, () => {
    assert.ok(
      seeded.passes.filter((record) => getPassStatus(record, openedAt) === "active").length >= 3,
    );
    assert.ok(dashboard.expiring.length > 0);
    assert.ok(dashboard.overdue.length > 0);
  });
  test(`シードには数日前の回収履歴がある ${local}`, () => {
    const collected = seeded.passes.filter(({ collectedAt }) => collectedAt);
    assert.ok(collected.length > 1);
    assert.ok(collected.every(({ collectedAt }) => Date.parse(collectedAt) <= openedAt - 2 * DAY));
  });
  test(`シードの発行日時と利用履歴は前後関係が正しい ${local}`, () => {
    for (const { issuedAt, expiresAt, startedAt, collectedAt } of seeded.passes) {
      assert.ok(issuedAt < expiresAt && Date.parse(issuedAt) <= openedAt);
      if (startedAt) assert.ok(issuedAt <= startedAt && startedAt < expiresAt);
      if (collectedAt) assert.ok(startedAt <= collectedAt && Date.parse(collectedAt) <= openedAt);
    }
  });
}
test("シードには目的と有効期間や操作時刻に自然なばらつきがある", () => {
  const { networks, passes } = createSeed(now);
  assert.ok(networks.length >= 2 && networks.length <= 4);
  assert.equal(networks.filter((item) => item.disabled).length, 1);
  assert.deepEqual(new Set(passes.map(({ kind }) => kind)), new Set(["visitor", "vendor"]));
  assert.equal(new Set(passes.map(({ purpose }) => purpose)).size, passes.length);
  assert.equal(new Set(passes.map(({ password }) => password)).size, passes.length);
  const lengths = passes.map(
    ({ issuedAt, expiresAt }) => Date.parse(expiresAt) - Date.parse(issuedAt),
  );
  assert.ok(new Set(lengths).size >= 6);
  assert.ok(
    passes.every(({ ssid, password }) => ssid.startsWith("Demo-") && password.startsWith("demo-")),
  );
});
