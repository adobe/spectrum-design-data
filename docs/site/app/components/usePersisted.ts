// Copyright 2026 Adobe. All rights reserved.
import { useCallback, useSyncExternalStore } from "react";
import { STORAGE_SCOPE } from "../../scripts/site-config.mjs";
import { createStorage } from "../storage";

const SCOPE = STORAGE_SCOPE;
const PREFIX = `sdd:${SCOPE}:`;
const storage = createStorage(SCOPE);

const listeners = new Map<string, Set<() => void>>();
let storageBound = false;

function ensureStorageListener() {
  if (storageBound || typeof window === "undefined") return;
  storageBound = true;
  window.addEventListener("storage", (event) => {
    if (!event.key || !event.key.startsWith(PREFIX)) return;
    const key = event.key.slice(PREFIX.length);
    listeners.get(key)?.forEach((notify) => notify());
  });
}

function subscribeKey(key: string, notify: () => void) {
  ensureStorageListener();
  let set = listeners.get(key);
  if (!set) {
    set = new Set();
    listeners.set(key, set);
  }
  set.add(notify);
  return () => {
    set?.delete(notify);
    if (set?.size === 0) listeners.delete(key);
  };
}

function emitKey(key: string) {
  listeners.get(key)?.forEach((notify) => notify());
}

// State that survives a reload and stays in sync across simultaneously mounted panels and tabs.
// `parse` guards against stale or hand-edited values.
export function usePersisted<T>(
  key: string,
  fallback: T,
  parse: (raw: unknown) => T | null,
) {
  const raw = useSyncExternalStore(
    useCallback((onStoreChange) => subscribeKey(key, onStoreChange), [key]),
    () => storage.get(key),
    () => null,
  );

  let value = fallback;
  if (raw !== null) {
    try {
      value = parse(JSON.parse(raw)) ?? fallback;
    } catch {
      value = fallback;
    }
  }

  const setValue = useCallback(
    (next: T | ((prev: T) => T)) => {
      const currentRaw = storage.get(key);
      let current = fallback;
      if (currentRaw !== null) {
        try {
          current = parse(JSON.parse(currentRaw)) ?? fallback;
        } catch {
          current = fallback;
        }
      }
      const resolved =
        typeof next === "function" ? (next as (prev: T) => T)(current) : next;
      storage.set(key, JSON.stringify(resolved));
      emitKey(key);
    },
    [key, fallback, parse],
  );

  return [value, setValue] as const;
}

export const oneOf =
  <T extends string>(allowed: readonly T[]) =>
  (raw: unknown): T | null =>
    allowed.includes(raw as T) ? (raw as T) : null;
