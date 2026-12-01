import { DAY, HOUR, jstDayStart, MINUTE } from "./dates";
import type { Data, Network, Pass } from "./types";

export function createSeed(now: number): Data {
  const guest: Network = {
    id: "demo-guest",
    ssid: "Demo-Midorimachi-Guest",
    limit: 5,
    notes: "受付と打ち合わせ室の来客用。",
    disabled: false,
  };
  const vendor: Network = {
    id: "demo-vendor",
    ssid: "Demo-Midori-Service",
    limit: 3,
    notes: "設備点検や保守作業の業者用。",
    disabled: false,
  };
  const closed: Network = {
    id: "demo-annex",
    ssid: "Demo-Midori-Annex",
    limit: 2,
    notes: "別館の無線機器交換が終わるまで停止。",
    disabled: true,
  };
  const today = jstDayStart(now);
  const ago = (minutes: number) => now - minutes * MINUTE;
  const ahead = (minutes: number) => now + minutes * MINUTE;
  const clock = (days: number, hour: number, minute: number) =>
    today - days * DAY + hour * HOUR + minute * MINUTE;
  const iso = (time: number) => new Date(time).toISOString();

  function record(
    id: string,
    network: Network,
    recipient: string,
    owner: string,
    purpose: string,
    password: string,
    times: { issued: number; expires: number; started?: number; collected?: number },
  ): Pass {
    return {
      id,
      networkId: network.id,
      ssid: network.ssid,
      recipient,
      owner,
      purpose,
      password,
      kind: network === vendor ? "vendor" : "visitor",
      issuedAt: iso(times.issued),
      expiresAt: iso(times.expires),
      startedAt: times.started === undefined ? null : iso(times.started),
      collectedAt: times.collected === undefined ? null : iso(times.collected),
    };
  }

  return {
    networks: [guest, vendor, closed],
    passes: [
      record(
        "demo-catalog",
        guest,
        "資料確認の来客",
        "受付・森野",
        "打ち合わせ資料の確認",
        "demo-catalog-83",
        { issued: Math.max(today, ago(37)), started: Math.max(today, ago(29)), expires: ahead(42) },
      ),
      record(
        "demo-aircon",
        vendor,
        "空調点検担当",
        "設備・園田",
        "点検端末からの報告書送信",
        "demo-vent-J4",
        {
          issued: Math.max(today, ago(54)),
          started: Math.max(today, ago(44)),
          expires: ahead(105),
        },
      ),
      record(
        "demo-exhibit",
        guest,
        "展示準備の来客",
        "企画・青葉",
        "展示レイアウトの共有",
        "demo-layout-27",
        { issued: ago(111), started: ago(96), expires: ahead(187) },
      ),
      record(
        "demo-printer",
        vendor,
        "複合機の保守担当",
        "総務・森野",
        "診断端末の接続確認",
        "demo-print-T8",
        { issued: ago(171), started: ago(140), expires: ahead(246) },
      ),
      record(
        "demo-booklet",
        guest,
        "パンフレット制作の来客",
        "企画・青葉",
        "校正データの受け渡し",
        "demo-proof-K2",
        {
          issued: now - DAY - 173 * MINUTE,
          started: now - DAY - 165 * MINUTE,
          expires: now - DAY - 63 * MINUTE,
        },
      ),
      record(
        "demo-meter",
        vendor,
        "電力計の交換担当",
        "設備・園田",
        "作業完了写真の送信",
        "demo-meter-58",
        { issued: ago(268), started: ago(251), expires: ago(71) },
      ),
      record(
        "demo-guide",
        guest,
        "見学の案内担当",
        "受付・森野",
        "見学資料の共有",
        "demo-tour-F6",
        { issued: Math.max(today, ago(14)), expires: ahead(309) },
      ),
      record(
        "demo-training",
        guest,
        "研修の進行担当",
        "総務・森野",
        "研修スライドの確認",
        "demo-slide-49",
        {
          issued: clock(3, 9, 5),
          started: clock(3, 9, 18),
          expires: clock(3, 13, 0),
          collected: clock(3, 11, 44),
        },
      ),
      record(
        "demo-telephone",
        vendor,
        "電話設備の点検担当",
        "設備・園田",
        "点検チェックリストの同期",
        "demo-voice-N7",
        {
          issued: clock(5, 14, 6),
          started: clock(5, 14, 21),
          expires: clock(5, 17, 0),
          collected: clock(5, 16, 22),
        },
      ),
      record(
        "demo-map",
        closed,
        "会場下見の来客",
        "企画・青葉",
        "別館の案内図を確認",
        "demo-map-P3",
        {
          issued: clock(8, 10, 12),
          started: clock(8, 10, 36),
          expires: clock(8, 12, 30),
          collected: clock(8, 12, 8),
        },
      ),
    ],
  };
}
