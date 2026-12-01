import { activePasses, peakConcurrent } from "./passes";
import type { Data, Mutation, Network } from "./types";

export const MAX_NETWORK_LIMIT = 999;
export function ssidKey(ssid: string) {
  return ssid.trim().normalize("NFKC").toLowerCase();
}

export function isSsid(ssid: string) {
  return (
    ssid.trim().length > 0 &&
    !/[\x00-\x1f\x7f]/u.test(ssid) &&
    new TextEncoder().encode(ssid).length <= 32
  );
}

export function saveNetwork(data: Data, input: Network, now: number): Mutation {
  const network = { ...input, ssid: input.ssid.trim(), notes: input.notes.trim() };
  if (!network.id) return { ok: false, error: "ネットワークの識別子がありません。" };
  if (!isSsid(network.ssid))
    return { ok: false, error: "SSIDを制御文字なしの1〜32バイトで入力してください。" };
  if (!Number.isInteger(network.limit) || network.limit < 1 || network.limit > MAX_NETWORK_LIMIT) {
    return { ok: false, error: "同時利用の上限を1〜999の整数で入力してください。" };
  }
  if (network.notes.length > 300)
    return { ok: false, error: "備考は300文字以内で入力してください。" };
  if (
    data.networks.some(
      (other) => other.id !== network.id && ssidKey(other.ssid) === ssidKey(network.ssid),
    )
  ) {
    return { ok: false, error: `SSID「${network.ssid}」はすでに登録されています。` };
  }
  if (peakConcurrent(activePasses(data, network.id, now, network.ssid)) > network.limit) {
    return {
      ok: false,
      error:
        "現在の同時利用数より小さい上限には変更できません。パスを回収してから変更してください。",
    };
  }
  const exists = data.networks.some(({ id }) => id === network.id);
  const networks = exists
    ? data.networks.map((other) => (other.id === network.id ? network : other))
    : [...data.networks, network];
  return { ok: true, data: { ...data, networks } };
}

export function deleteNetwork(data: Data, id: string, now: number): Mutation {
  const network = data.networks.find((record) => record.id === id);
  if (!network) return { ok: false, error: "削除するネットワークが見つかりません。" };
  if (activePasses(data, id, now).length) {
    return {
      ok: false,
      error: `「${network.ssid}」には利用中のパスがあります。回収してから削除してください。`,
    };
  }
  return {
    ok: true,
    data: { ...data, networks: data.networks.filter((record) => record.id !== id) },
  };
}
