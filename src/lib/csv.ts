import { jstDate, jstDateTime } from "./dates";
import { getPassStatus, PASS_KIND_LABELS, PASS_STATUS_LABELS } from "./passes";
import type { Pass } from "./types";

const columns = [
  "渡し先",
  "種別",
  "担当者",
  "目的",
  "SSID",
  "発行日時（JST）",
  "有効期限（JST）",
  "状態",
  "利用開始（JST）",
  "回収（JST）",
];

export function csvField(value: string) {
  const normalized = value.normalize("NFKC");
  const unsafe = /^[=+\-@]/.test(normalized.trimStart()) || /^[\t\r\n]/.test(value);
  const safe = unsafe ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function createCsv(passes: Pass[], now: number) {
  const rows = passes.map((pass) => [
    pass.recipient,
    PASS_KIND_LABELS[pass.kind],
    pass.owner,
    pass.purpose,
    pass.ssid,
    jstDateTime(pass.issuedAt),
    jstDateTime(pass.expiresAt),
    PASS_STATUS_LABELS[getPassStatus(pass, now)],
    pass.startedAt ? jstDateTime(pass.startedAt) : "",
    pass.collectedAt ? jstDateTime(pass.collectedAt) : "",
  ]);
  return (
    "\uFEFF" + [columns, ...rows].map((row) => row.map(csvField).join(",")).join("\r\n") + "\r\n"
  );
}

export function csvFilename(now: number) {
  return `guest-wifi-passes-${jstDate(now)}.csv`;
}
