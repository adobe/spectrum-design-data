// Copyright 2026 Adobe. All rights reserved.
// @adobe/design-data-visual solves a component recipe into a scene: part boxes and the token-bound
// measurements between them. The .wasm loads once, from beside the package's own file.
import * as visual from "@adobe/design-data-visual";
import type { Scene } from "../utils/plan";
import { variantUrl } from "./variants";

// The package's types describe its Node build; the browser build also default-exports `init`.
const { Engine } = visual;
const init = (visual as unknown as { default: () => Promise<unknown> }).default;
type Engine = InstanceType<typeof Engine>;

let ready: Promise<unknown> | undefined;

export interface SlotFill {
  component: string;
  options?: Record<string, unknown>;
  state?: string;
}

export type IconOverride = "none" | { set: string; name: string };

export interface SceneRequest {
  component: string;
  size: string;
  colorScheme: "light" | "dark";
  scale: "desktop" | "mobile";
  states: string[];
  options: Record<string, unknown>;
  label: string;
  slots?: Record<string, SlotFill[]>;
  icon?: IconOverride;
  width?: number;
}

// Engines are kept in an LRU cache per variant file with active-call lease counts so an evicted
// WASM Engine is never freed while an in-flight solve() still holds or awaits it.
interface EngineEntry {
  promise: Promise<Engine>;
  leases: number;
  evicted: boolean;
  freed: boolean;
}

const engines = new Map<string, EngineEntry>();
const LIMIT = 48;

function releaseIfEvicted(entry: EngineEntry) {
  if (!entry.evicted || entry.leases > 0 || entry.freed) return;
  entry.freed = true;
  entry.promise.then((engine) => engine.free()).catch(() => undefined);
}

function acquireEngine(url: string): EngineEntry {
  const existing = engines.get(url);
  if (existing) {
    // Refresh recency for true LRU eviction.
    engines.delete(url);
    engines.set(url, existing);
    existing.leases++;
    return existing;
  }

  const entry: EngineEntry = {
    promise: (async () => {
      // A failed init or fetch is forgotten, so the next request tries again.
      ready ??= init().catch((error: unknown) => {
        ready = undefined;
        throw error;
      });
      await ready;
      const response = await fetch(url);
      if (!response.ok)
        throw new Error(`Couldn't load ${url} (${response.status})`);
      return new Engine(await response.text());
    })(),
    leases: 1,
    evicted: false,
    freed: false,
  };

  entry.promise.catch(() => {
    if (engines.get(url) === entry) engines.delete(url);
  });
  engines.set(url, entry);

  while (engines.size > LIMIT) {
    const oldestKey = engines.keys().next().value;
    if (!oldestKey) break;
    const oldest = engines.get(oldestKey);
    engines.delete(oldestKey);
    if (oldest) {
      oldest.evicted = true;
      releaseIfEvicted(oldest);
    }
  }

  return entry;
}

export async function solve(request: SceneRequest): Promise<Scene> {
  const url = variantUrl(
    request.component,
    request.size,
    request.colorScheme,
    request.scale,
  );
  if (!url)
    throw new Error(
      `No ${request.size} ${request.colorScheme} ${request.scale} recipe for ${request.component}`,
    );
  const entry = acquireEngine(url);
  try {
    const engine = await entry.promise;
    const payload: Record<string, unknown> = {
      component: request.component,
      size: request.size,
      states: request.states,
      options: request.options,
      mode: { colorScheme: request.colorScheme, scale: request.scale },
      label: request.label,
    };
    if (request.slots !== undefined) payload.slots = request.slots;
    if (request.icon !== undefined) payload.icon = request.icon;
    if (request.width !== undefined) payload.width = request.width;
    return JSON.parse(engine.scene(JSON.stringify(payload))) as Scene;
  } finally {
    entry.leases--;
    releaseIfEvicted(entry);
  }
}
