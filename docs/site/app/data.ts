// Copyright 2026 Adobe. All rights reserved.
// The large generated indexes load on first use and are shared by every sheet; only the counts
// and the AI page load up front.
import { useEffect, useState } from "react";
import statsJson from "../generated/stats.json";
import provenance from "../generated/provenance.json";
import inventoryJson from "../../../.ai/inventory.json";
import aiPage from "../src/pages/ai.md?raw";
import type {
  Behavior,
  ComponentInfo,
  DataStats,
  Guide,
  PackageEntry,
  PlatformSnapshot,
  ReleaseHistory,
  SpecChapterBody,
  SpecIndex,
  TokenEntry,
  TokenTerms,
  TokenTypeInfo,
  UsageIndex,
  VocabularyFile,
} from "./types";
import type { InventoryProject } from "./utils/packages";

export const stats = statsJson as DataStats;
export const buildProvenance = {
  commit: provenance.commit.slice(0, 7),
  date: provenance.committedAt.slice(0, 10),
};
export const inventory = inventoryJson.projects as InventoryProject[];
export const aiMarkdown = aiPage;

export interface CachedLoader<T> {
  (): Promise<T>;
  peek: () => T | null;
}

function once<T>(load: () => Promise<T>): CachedLoader<T> {
  let promise: Promise<T> | undefined;
  let value: T | null = null;
  const fn = (() => {
    if (!promise) {
      promise = load().then(
        (loaded) => {
          value = loaded;
          return loaded;
        },
        (error: unknown) => {
          promise = undefined;
          throw error;
        },
      );
    }
    return promise;
  }) as CachedLoader<T>;
  fn.peek = () => value;
  return fn;
}

export const loadComponents = once(() =>
  import("../generated/components.json").then(
    (m) => m.default as unknown as ComponentInfo[],
  ),
);
export const loadTokens = once(() =>
  import("../generated/tokens.json").then(
    (m) => m.default as unknown as TokenEntry[],
  ),
);
export const loadDeprecatedTokens = once(() =>
  import("../generated/tokens-deprecated.json").then(
    (m) => m.default as unknown as TokenEntry[],
  ),
);
export const loadAllTokens = once(() =>
  Promise.all([loadTokens(), loadDeprecatedTokens()]).then(
    ([live, deprecated]) => [...live, ...deprecated],
  ),
);
export const loadUsage = once(() =>
  import("../generated/usage.json").then(
    (m) => m.default as unknown as UsageIndex,
  ),
);
export const loadGuides = once(() =>
  import("../generated/guides.json").then(
    (m) => m.default as unknown as Guide[],
  ),
);
export const loadSpec = once(() =>
  import("../generated/spec.json").then(
    (m) => m.default as unknown as SpecIndex,
  ),
);

const specChapterModules = import.meta.glob<{ default: SpecChapterBody }>(
  "../generated/spec-chapters/*.json",
);
const specChapterLoaders = new Map<string, CachedLoader<SpecChapterBody>>();

export function specChapterLoader(slug: string): CachedLoader<SpecChapterBody> {
  let loader = specChapterLoaders.get(slug);
  if (!loader) {
    const key = `../generated/spec-chapters/${slug}.json`;
    const loadModule = specChapterModules[key];
    loader = once(() => {
      if (!loadModule)
        return Promise.reject(
          new Error(`Specification chapter "${slug}" was not found.`),
        );
      return loadModule().then((m) => m.default);
    });
    specChapterLoaders.set(slug, loader);
  }
  return loader;
}
export const loadVocabulary = once(() =>
  import("../generated/vocabulary.json").then(
    (m) => m.default as unknown as VocabularyFile[],
  ),
);
export const loadPackages = once(() =>
  import("../generated/packages.json").then(
    (m) => m.default as unknown as PackageEntry[],
  ),
);
export const loadPlatforms = once(() =>
  import("../generated/platforms.json").then(
    (m) => m.default as unknown as PlatformSnapshot[],
  ),
);
export const loadReleases = once(() =>
  import("../generated/releases.json").then(
    (m) => m.default as unknown as ReleaseHistory,
  ),
);
export const loadBehaviors = once(() =>
  import("../generated/behaviors.json").then(
    (m) => m.default as unknown as Record<string, Behavior>,
  ),
);
export const loadTokenTypes = once(() =>
  import("../generated/token-types.json").then(
    (m) => m.default as unknown as TokenTypeInfo[],
  ),
);
export const loadTokenTerms = once(() =>
  import("../generated/token-terms.json").then(
    (m) => m.default as unknown as TokenTerms,
  ),
);

// The loaded value, initialized synchronously if already cached, or null until it arrives.
// A failed load throws into the app's error boundary, and the rejected promise is cleared for retry.
export function useLoaded<T>(
  load: CachedLoader<T> | (() => Promise<T>),
  enabled = true,
): T | null {
  const peek = "peek" in load ? load.peek : undefined;
  const [state, setState] = useState<{ loader: typeof load; value: T | null }>(
    () => ({
      loader: load,
      value: enabled && peek ? peek() : null,
    }),
  );
  const [error, setError] = useState<Error | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const cached = peek?.() ?? null;
    if (cached !== null) {
      setState((prev) =>
        prev.loader === load && prev.value === cached
          ? prev
          : { loader: load, value: cached },
      );
      return;
    }
    let live = true;
    load().then(
      (loaded) => live && setState({ loader: load, value: loaded }),
      (failure: Error) => live && setError(failure),
    );
    return () => {
      live = false;
    };
  }, [load, enabled, peek]);
  if (error) throw error;
  if (!enabled) return null;
  if (state.loader === load && state.value !== null) return state.value;
  return peek?.() ?? null;
}
