// Copyright 2026 Adobe. All rights reserved.
// Browser storage with a stable site prefix. Private browsing and browser policy can disable it.
export function createStorage(scope: string) {
  const prefix = `sdd:${scope}:`;
  return {
    get(key: string): string | null {
      try {
        return window.localStorage.getItem(prefix + key);
      } catch {
        return null;
      }
    },
    set(key: string, value: string) {
      try {
        window.localStorage.setItem(prefix + key, value);
      } catch {
        // Storage is unavailable; the setting lasts only for this visit.
      }
    },
  };
}
