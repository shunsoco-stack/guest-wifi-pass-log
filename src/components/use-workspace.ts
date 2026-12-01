"use client";

import { useSyncExternalStore } from "react";
import { readStorage, STORAGE_KEY, withStorageLock } from "@/lib/storage";
import type { Data } from "@/lib/types";

type Result = { ok: true; data: Data } | { ok: false; error: string };
type Snapshot = { now: number | null; data: Data | null; error: string | null };

const initial: Snapshot = { now: null, data: null, error: null };
const listeners = new Set<() => void>();
let snapshot = initial;
let stopListening: (() => void) | undefined;

function publish(next: Snapshot) {
  snapshot = next;
  for (const listener of listeners) listener();
}

function storageError(): Result {
  return {
    ok: false,
    error: "このブラウザーの保存領域にアクセスできません。ブラウザーの設定を確認してください。",
  };
}

function publishResult(result: Result) {
  publish(
    result.ok
      ? { now: Date.now(), data: result.data, error: null }
      : { now: Date.now(), data: null, error: result.error },
  );
}

async function refresh() {
  try {
    await withStorageLock(() => publishResult(readStorage(window.localStorage, Date.now())));
  } catch {
    publishResult(storageError());
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!stopListening) {
    queueMicrotask(refresh);
    const timer = window.setInterval(() => {
      if (snapshot.now !== null) publish({ ...snapshot, now: Date.now() });
    }, 1000);
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY || event.key === null) void refresh();
    };
    const onFocus = () => void refresh();
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", onFocus);
    stopListening = () => {
      window.clearInterval(timer);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", onFocus);
    };
  }

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      stopListening?.();
      stopListening = undefined;
    }
  };
}

export function useWorkspace() {
  return useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => initial,
  );
}

export async function transact(action: (storage: Storage, now: number) => Result): Promise<Result> {
  try {
    return await withStorageLock(() => {
      const result = action(window.localStorage, Date.now());
      if (result.ok) publishResult(result);
      return result;
    });
  } catch {
    return storageError();
  }
}
