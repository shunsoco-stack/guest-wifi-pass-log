import { HOUR, isIsoDate, jstDate } from "./dates";
import { ssidKey } from "./networks";
import type {
  Data,
  Mutation,
  Network,
  Pass,
  PassDetails,
  PassFilters,
  PassInput,
  PassKind,
  PassStatus,
} from "./types";

export const PASS_STATUS_LABELS: Record<PassStatus, string> = {
  pending: "未渡し",
  active: "利用中",
  collected: "回収済み",
  expired: "期限切れ",
};
export const PASS_KIND_LABELS: Record<PassKind, string> = { visitor: "来客", vendor: "業者" };

export function getPassStatus(pass: Pass, now: number): PassStatus {
  if (pass.collectedAt !== null) return "collected";
  if (Date.parse(pass.expiresAt) <= now) return "expired";
  return pass.startedAt === null ? "pending" : "active";
}

export function getDashboard(data: Data, now: number) {
  const today = jstDate(now);
  const open = data.passes.filter((pass) => pass.collectedAt === null);
  const byExpiry = (first: Pass, second: Pass) => first.expiresAt.localeCompare(second.expiresAt);
  return {
    today: data.passes.filter((pass) => jstDate(pass.issuedAt) === today).sort(byIssue),
    expiring: open
      .filter(
        (pass) => Date.parse(pass.expiresAt) > now && Date.parse(pass.expiresAt) <= now + 2 * HOUR,
      )
      .sort(byExpiry),
    overdue: open.filter((pass) => Date.parse(pass.expiresAt) <= now).sort(byExpiry),
    disabled: data.networks.filter((network) => network.disabled),
  };
}

function byIssue(first: Pass, second: Pass) {
  return second.issuedAt.localeCompare(first.issuedAt);
}

export function filterPasses(data: Data, filters: PassFilters, now: number) {
  const recipient = filters.recipient?.trim().normalize("NFKC").toLowerCase();
  return data.passes
    .filter((pass) => {
      const date = jstDate(pass.issuedAt);
      return (
        (!filters.from || date >= filters.from) &&
        (!filters.to || date <= filters.to) &&
        (!filters.kind || pass.kind === filters.kind) &&
        (!filters.networkId || pass.networkId === filters.networkId) &&
        (!filters.status || getPassStatus(pass, now) === filters.status) &&
        (!recipient || pass.recipient.normalize("NFKC").toLowerCase().includes(recipient))
      );
    })
    .sort(byIssue);
}

type Period = Pick<Pass, "issuedAt" | "expiresAt">;

export function peakConcurrent(periods: Period[]) {
  const edges = periods.flatMap(({ issuedAt, expiresAt }) => [
    { time: Date.parse(issuedAt), change: 1 },
    { time: Date.parse(expiresAt), change: -1 },
  ]);
  edges.sort((first, second) => first.time - second.time || first.change - second.change);
  let active = 0;
  let peak = 0;
  for (const { change } of edges) {
    active += change;
    peak = Math.max(peak, active);
  }
  return peak;
}

export function activePasses(
  data: Data,
  networkId: string,
  now: number,
  ssid = data.networks.find((network) => network.id === networkId)?.ssid,
) {
  return data.passes.filter(
    (pass) =>
      (pass.networkId === networkId || pass.ssid === ssid) && getPassStatus(pass, now) === "active",
  );
}

function capacityError(
  data: Data,
  network: Network,
  candidate: Period,
  now: number,
  except?: string,
) {
  const start = Date.parse(candidate.issuedAt);
  const end = Date.parse(candidate.expiresAt);
  const overlaps = activePasses(data, network.id, now).flatMap((pass) => {
    if (
      pass.id === except ||
      pass.issuedAt >= candidate.expiresAt ||
      pass.expiresAt <= candidate.issuedAt
    )
      return [];
    const overlapStart = Math.max(start, Date.parse(pass.issuedAt));
    const overlapEnd = Math.min(end, Date.parse(pass.expiresAt));
    return [
      {
        issuedAt: new Date(overlapStart).toISOString(),
        expiresAt: new Date(overlapEnd).toISOString(),
      },
    ];
  });
  if (peakConcurrent([candidate, ...overlaps]) <= network.limit) return null;
  return `「${network.ssid}」の同時利用上限（${network.limit}件）を超えます。有効期限または接続先を変更してください。`;
}

function invalid(error: string): Mutation {
  return { ok: false, error };
}

function replace(data: Data, revised: Pass): Mutation {
  return {
    ok: true,
    data: { ...data, passes: data.passes.map((pass) => (pass.id === revised.id ? revised : pass)) },
  };
}

function cleanDetails(input: PassDetails): PassDetails {
  return {
    recipient: input.recipient.trim(),
    kind: input.kind,
    owner: input.owner.trim(),
    purpose: input.purpose.trim(),
    networkId: input.networkId,
    password: input.password,
    issuedAt: input.issuedAt,
    expiresAt: input.expiresAt,
  };
}

function detailsError(input: PassDetails, now: number, existing?: Pass) {
  if (!input.recipient || input.recipient.length > 80)
    return "渡し先（仮名）を1〜80文字で入力してください。";
  if (input.kind !== "visitor" && input.kind !== "vendor")
    return "種別は「来客」または「業者」を選んでください。";
  if (!input.owner || input.owner.length > 80)
    return "担当者（仮名）を1〜80文字で入力してください。";
  if (!input.purpose || input.purpose.length > 200) return "目的を1〜200文字で入力してください。";
  if (!input.password.trim() || input.password.length > 128 || /[\r\n]/.test(input.password))
    return "仮のパスワードを改行なしの1〜128文字で入力してください。";
  if (!isIsoDate(input.issuedAt) || !isIsoDate(input.expiresAt))
    return "発行日時と有効期限を正しい日時で入力してください。";
  if (input.expiresAt <= input.issuedAt) return "有効期限は発行日時より後に設定してください。";
  if (Date.parse(input.issuedAt) > now && input.issuedAt !== existing?.issuedAt)
    return "発行日時には現在より後の日時を指定できません。";
  if (Date.parse(input.expiresAt) <= now && input.expiresAt !== existing?.expiresAt)
    return "有効期限は現在より後の日時を設定してください。";
  if (existing?.startedAt && input.expiresAt <= existing.startedAt)
    return "有効期限は利用開始日時より後に設定してください。";
  return null;
}

export function issuePass(data: Data, input: PassInput, now: number): Mutation {
  const details = cleanDetails(input);
  const error = detailsError(details, now);
  if (error) return invalid(error);
  if (!input.id || data.passes.some((pass) => pass.id === input.id))
    return invalid("発行記録の識別子が重複しています。");
  const network = data.networks.find(({ id }) => id === details.networkId);
  if (!network) return invalid("発行先のネットワークを選んでください。");
  if (network.disabled) return invalid(`「${network.ssid}」は利用停止中のため発行できません。`);
  const capacity = capacityError(data, network, details, now);
  if (capacity) return invalid(capacity);
  const pass: Pass = {
    ...details,
    id: input.id,
    ssid: network.ssid,
    startedAt: input.startNow ? new Date(now).toISOString() : null,
    collectedAt: null,
  };
  return { ok: true, data: { ...data, passes: [...data.passes, pass] } };
}

export function updatePass(data: Data, id: string, input: PassDetails, now: number): Mutation {
  const pass = data.passes.find((record) => record.id === id);
  if (!pass) return invalid("編集する発行記録が見つかりません。");
  if (pass.collectedAt) return invalid("回収済みの発行記録は編集できません。");
  const details = cleanDetails(input);
  const error = detailsError(details, now, pass);
  if (error) return invalid(error);
  const networkChanged = details.networkId !== pass.networkId;
  const periodChanged = details.issuedAt !== pass.issuedAt || details.expiresAt !== pass.expiresAt;
  if (pass.startedAt && (networkChanged || details.issuedAt !== pass.issuedAt)) {
    return invalid("利用開始後は接続先と発行日時を変更できません。");
  }
  const network = data.networks.find((item) => item.id === details.networkId);
  const ssid = !pass.startedAt && network ? network.ssid : pass.ssid;
  if (networkChanged || periodChanged || ssid !== pass.ssid) {
    if (pass.startedAt) {
      const current = data.networks.find((item) => ssidKey(item.ssid) === ssidKey(pass.ssid));
      if (current) {
        if (current.disabled)
          return invalid(`「${current.ssid}」は利用停止中のため、接続先や有効期間を変更できません。`);
        const capacity = capacityError(data, current, details, now, id);
        if (capacity) return invalid(capacity);
      }
    } else {
      if (!network)
        return invalid("指定した接続先は削除されています。利用可能なネットワークを選んでください。");
      if (network.disabled)
        return invalid(`「${network.ssid}」は利用停止中のため、接続先や有効期間を変更できません。`);
      const capacity = capacityError(data, network, details, now, id);
      if (capacity) return invalid(capacity);
    }
  }
  return replace(data, { ...pass, ...details, ssid });
}

export function startPass(data: Data, id: string, now: number): Mutation {
  const pass = data.passes.find((record) => record.id === id);
  if (!pass) return invalid("利用開始する発行記録が見つかりません。");
  if (getPassStatus(pass, now) !== "pending")
    return invalid("未渡しで有効期限内のパスだけ利用開始できます。");
  if (Date.parse(pass.issuedAt) > now)
    return invalid("現在時刻が発行日時より前です。端末の時計を確認してください。");
  const network = data.networks.find((item) => item.id === pass.networkId);
  if (!network) return invalid("接続先が削除されているため、利用開始できません。");
  if (network.disabled)
    return invalid(`「${network.ssid}」は利用停止中のため、利用開始できません。`);
  if (network.ssid !== pass.ssid)
    return invalid(
      "接続先のSSIDが変更されています。発行記録を編集し、SSIDと仮のパスワードを確認して保存してください。",
    );
  const capacity = capacityError(data, network, pass, now, id);
  if (capacity) return invalid(capacity);
  return replace(data, { ...pass, startedAt: new Date(now).toISOString() });
}

export function collectPass(data: Data, id: string, now: number): Mutation {
  const pass = data.passes.find((record) => record.id === id);
  if (!pass) return invalid("回収する発行記録が見つかりません。");
  const status = getPassStatus(pass, now);
  if (status !== "active" && status !== "expired")
    return invalid("利用中または期限切れのパスだけ回収できます。");
  if (now < Date.parse(pass.startedAt ?? pass.issuedAt))
    return invalid("現在時刻が利用開始日時より前です。端末の時計を確認してください。");
  return replace(data, { ...pass, collectedAt: new Date(now).toISOString() });
}

export function cancelPass(data: Data, id: string): Mutation {
  const pass = data.passes.find((record) => record.id === id);
  if (!pass) return invalid("取り消す発行記録が見つかりません。");
  if (pass.startedAt)
    return invalid("利用開始後の発行は取り消せません。回収として記録してください。");
  if (pass.collectedAt) return invalid("回収済みの発行は取り消せません。");
  return { ok: true, data: { ...data, passes: data.passes.filter((record) => record.id !== id) } };
}
