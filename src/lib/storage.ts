import { validateData } from "./backup";
import { createSeed } from "./seed";
import type { Data, Mutation, Pass } from "./types";

export const STORAGE_KEY = "gwp:v1";
export const RECOVERY_KEY = "gwp:v1:recovery";
type StorageAccess = Pick<Storage, "getItem" | "setItem">;

function invalid(error: string): Mutation {
  return { ok: false, error };
}

function decode(raw: string): Mutation {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return invalid("保存データをJSONとして読み取れません。元の保存内容は保持されています。");
  }
  const checked = validateData(value);
  return checked.ok
    ? checked
    : invalid(`保存データを開けません。${checked.error} 元の保存内容は保持されています。`);
}

function save(storage: StorageAccess, data: Data): Mutation {
  const result = validateData(data);
  if (!result.ok) return result;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(result.data));
    return result;
  } catch {
    return invalid("データを書き込めませんでした。ブラウザーの保存容量や設定を確認してください。");
  }
}

export function readStorage(storage: StorageAccess, now: number): Mutation {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    return raw === null ? save(storage, createSeed(now)) : decode(raw);
  } catch {
    return invalid("ブラウザーの保存領域を開けません。プライバシー設定を確認してください。");
  }
}

export function updateStorage(
  storage: StorageAccess,
  transform: (latest: Data) => Mutation,
): Mutation {
  let raw: string | null;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch {
    return invalid("ブラウザーの保存領域を開けません。プライバシー設定を確認してください。");
  }
  if (raw === null) return invalid("保存データが見つかりません。画面を読み込み直してください。");
  const current = decode(raw);
  if (!current.ok) return current;
  const next = transform(current.data);
  return next.ok ? save(storage, next.data) : next;
}

export function editStoredPass(
  storage: StorageAccess,
  baseline: Pass,
  edit: (latest: Data, pass: Pass) => Mutation,
): Mutation {
  return updateStorage(storage, (latest) => {
    const pass = latest.passes.find(({ id }) => id === baseline.id);
    if (
      !pass ||
      Object.keys(pass).some((key) => pass[key as keyof Pass] !== baseline[key as keyof Pass])
    ) {
      return invalid(
        "この発行記録は別のタブで変更または削除されました。発行履歴から開き直してください。",
      );
    }
    return edit(latest, pass);
  });
}

export function importStorage(storage: StorageAccess, data: Data, expected?: Data): Mutation {
  const baseline = expected === undefined ? null : validateData(expected);
  if (baseline && !baseline.ok) return baseline;
  return updateStorage(storage, (current) => {
    if (baseline && JSON.stringify(current) !== JSON.stringify(baseline.data)) {
      return invalid("別のタブでデータが更新されました。バックアップを選び直してください。");
    }
    return { ok: true, data };
  });
}

export function resetStorage(storage: StorageAccess, now: number): Mutation {
  try {
    const current = storage.getItem(STORAGE_KEY);
    if (current !== null && !decode(current).ok) {
      const recovery = storage.getItem(RECOVERY_KEY);
      if (recovery !== null && recovery !== current) {
        return invalid(
          "異なる復旧用データが保存されています。元の内容を保持するため初期化を中止しました。",
        );
      }
      if (recovery === null) storage.setItem(RECOVERY_KEY, current);
    }
    return save(storage, createSeed(now));
  } catch {
    return invalid("元の保存内容を退避できなかったため、既定データへの復元を中止しました。");
  }
}

export async function withStorageLock<T>(action: () => T): Promise<T> {
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
  return locks ? locks.request(STORAGE_KEY, action) : action();
}
