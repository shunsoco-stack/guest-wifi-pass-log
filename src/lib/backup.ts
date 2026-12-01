import { isIsoDate } from "./dates";
import { isSsid, MAX_NETWORK_LIMIT, ssidKey } from "./networks";
import type { Data, Mutation, Network, Pass } from "./types";

const VERSION = 1;

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown, limit: number): value is string {
  return typeof value === "string" && value.length <= limit && value.trim().length > 0;
}

function readNetwork(value: unknown): Network | null {
  if (!object(value)) return null;
  const { id, ssid, limit, notes, disabled } = value;
  if (
    !text(id, 128) ||
    typeof ssid !== "string" ||
    !isSsid(ssid) ||
    typeof limit !== "number" ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > MAX_NETWORK_LIMIT ||
    typeof notes !== "string" ||
    notes.length > 300 ||
    typeof disabled !== "boolean"
  )
    return null;
  return { id, ssid, limit, notes, disabled };
}

function readPass(value: unknown): Pass | null {
  if (!object(value)) return null;
  const {
    id,
    recipient,
    kind,
    owner,
    purpose,
    networkId,
    ssid,
    password,
    issuedAt,
    expiresAt,
    startedAt,
    collectedAt,
  } = value;
  if (
    !text(id, 128) ||
    !text(recipient, 80) ||
    (kind !== "visitor" && kind !== "vendor") ||
    !text(owner, 80) ||
    !text(purpose, 200) ||
    !text(networkId, 128) ||
    typeof ssid !== "string" ||
    !isSsid(ssid) ||
    !text(password, 128) ||
    /[\r\n]/.test(password) ||
    !isIsoDate(issuedAt) ||
    !isIsoDate(expiresAt) ||
    expiresAt <= issuedAt
  )
    return null;
  if (
    startedAt !== null &&
    (!isIsoDate(startedAt) || startedAt < issuedAt || startedAt >= expiresAt)
  )
    return null;
  if (collectedAt !== null && (!isIsoDate(collectedAt) || collectedAt < (startedAt ?? expiresAt)))
    return null;
  return {
    id,
    recipient,
    kind,
    owner,
    purpose,
    networkId,
    ssid,
    password,
    issuedAt,
    expiresAt,
    startedAt,
    collectedAt,
  };
}

export function validateData(value: unknown): Mutation {
  if (!object(value) || !Array.isArray(value.networks) || !Array.isArray(value.passes)) {
    return { ok: false, error: "ネットワークと発行記録の配列が必要です。" };
  }
  const networks: Network[] = [];
  const passes: Pass[] = [];
  const networkIds = new Set<string>();
  const ssids = new Set<string>();
  const passIds = new Set<string>();
  for (const [index, entry] of value.networks.entries()) {
    const network = readNetwork(entry);
    if (!network)
      return {
        ok: false,
        error: `ネットワーク ${index + 1} 件目のSSID・上限・設定を確認してください。`,
      };
    const key = ssidKey(network.ssid);
    if (networkIds.has(network.id) || ssids.has(key))
      return { ok: false, error: "重複するネットワーク識別子またはSSIDが含まれています。" };
    networks.push(network);
    networkIds.add(network.id);
    ssids.add(key);
  }
  for (const [index, entry] of value.passes.entries()) {
    const pass = readPass(entry);
    if (!pass)
      return {
        ok: false,
        error: `発行記録 ${index + 1} 件目の項目または日時の順序を確認してください。`,
      };
    if (passIds.has(pass.id))
      return { ok: false, error: "重複する発行記録の識別子が含まれています。" };
    passes.push(pass);
    passIds.add(pass.id);
  }
  return { ok: true, data: { networks, passes } };
}

export function serializeBackup(data: Data) {
  return JSON.stringify({ version: VERSION, data }, null, 2);
}

export function parseBackup(source: string): Mutation {
  let value: unknown;
  try {
    value = JSON.parse(source.replace(/^\uFEFF/, ""));
  } catch {
    return { ok: false, error: "JSONとして読み取れません。バックアップの内容を確認してください。" };
  }
  if (!object(value) || value.version !== VERSION) {
    return {
      ok: false,
      error: "このアプリのバックアップ形式に対応していません（バージョン1が必要です）。",
    };
  }
  return validateData(value.data);
}
