// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

// Pure functions: no I/O, no clock. Read the committed platforms/<id>/usage.json
// (written by the usage extractors) as the shipped and used source.

import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { liveFoundation, pct } from "./metrics.mjs";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const KINDS = ["release", "next"];
export const MAX_USAGE_BYTES = 10 * 1024 * 1024;
const isStr = (v) => typeof v === "string" && v.length > 0;
const isStrArray = (v) =>
  Array.isArray(v) && v.every((x) => typeof x === "string");

/** Shape check for a usage.json; throws a message naming the platform and the field. */
export function parseUsage(id, json) {
  const bad = (why) => {
    throw new Error(`platforms/${id}/usage.json: ${why}`);
  };
  if (json === null || typeof json !== "object" || Array.isArray(json)) {
    bad("not a JSON object");
  }
  if (json.schemaVersion !== 1) {
    bad(`schemaVersion ${JSON.stringify(json.schemaVersion)} is not 1`);
  }
  const s = json.source;
  if (s === null || typeof s !== "object" || Array.isArray(s)) {
    bad("source is not an object");
  }
  for (const k of ["repo", "ref", "sha"]) {
    if (!isStr(s[k])) bad(`source.${k} is missing or not a non-empty string`);
  }
  if (s.date != null && !(typeof s.date === "string" && DATE.test(s.date))) {
    bad("source.date is not a YYYY-MM-DD string");
  }
  if (s.kind != null && !KINDS.includes(s.kind)) {
    bad(`source.kind is not one of ${KINDS.join(", ")}`);
  }
  if (!isStrArray(json.names)) bad("names is not an array of strings");
  const r = json.referenced;
  if (r !== undefined) {
    if (!r || !isStrArray(r.tokenCalls) || !isStrArray(r.cssVars)) {
      bad("referenced needs tokenCalls and cssVars arrays of strings");
    }
  }
  return {
    source: {
      repo: s.repo,
      ref: s.ref,
      sha: s.sha,
      kind: s.kind ?? null,
      date: s.date ?? null,
    },
    names: [...new Set(json.names)].sort(),
    referenced: r
      ? {
          tokenNames: [...new Set(r.tokenCalls)].sort(),
          varNames: [...new Set(r.cssVars)].sort(),
        }
      : null,
  };
}

/** Live, non-wireframe token records by legacy name (deprecated and relationship entries excluded). */
export function liveNameIndex(foundation, legacyEntries) {
  const live = liveFoundation(foundation);
  const byName = new Map();
  for (const e of legacyEntries) {
    if (e.source !== "token" || e.deprecated || !live.has(e.uuid)) continue;
    if (!byName.has(e.legacyKey)) byName.set(e.legacyKey, new Set());
    byName.get(e.legacyKey).add(e.uuid);
  }
  return { live, byName };
}

/**
 * The records a package ships: live foundation records whose legacy name the
 * package defines. Every defined name lands in exactly one class: live,
 * deprecatedOnly (only deprecated entries carry it), otherEntries (only
 * wireframe, relationship or other entries) or notInFoundation (platform-owned).
 */
export function shippedFromUsage(foundation, legacyEntries, names) {
  const { live, byName } = liveNameIndex(foundation, legacyEntries);
  const entriesByKey = new Map();
  for (const e of legacyEntries) {
    if (!entriesByKey.has(e.legacyKey)) entriesByKey.set(e.legacyKey, []);
    entriesByKey.get(e.legacyKey).push(e);
  }
  const shipped = new Set();
  const counts = {
    live: 0,
    deprecatedOnly: 0,
    otherEntries: 0,
    notInFoundation: 0,
  };
  for (const n of names) {
    if (byName.has(n)) {
      counts.live++;
      for (const u of byName.get(n)) shipped.add(u);
      continue;
    }
    const entries = entriesByKey.get(n) ?? [];
    if (!entries.length) counts.notInFoundation++;
    else if (entries.some((e) => e.deprecated)) counts.deprecatedOnly++;
    else counts.otherEntries++;
  }
  return {
    shipped,
    shippedLive: shipped.size,
    shippedShare: pct(shipped.size, live.size),
    names: { defined: names.length, ...counts },
  };
}

export const sourceTag = (u) => ({
  repo: u.source.repo,
  ref: u.source.ref,
  sha: u.source.sha,
  releaseKind: u.source.kind,
  date: u.source.date,
});

/**
 * The parsed platforms/<id>/usage.json under `root`, or null when the platform
 * has none (only ENOENT). A symlink, a non-file or a file over MAX_USAGE_BYTES
 * is an error naming the file.
 */
export function loadUsage(root, id) {
  const rel = `platforms/${id}/usage.json`;
  const p = join(root, rel);
  let st;
  try {
    st = lstatSync(p);
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw new Error(`${rel}: cannot be read (${e.code ?? e.name})`);
  }
  if (st.isSymbolicLink()) throw new Error(`${rel}: is a symlink`);
  if (!st.isFile()) throw new Error(`${rel}: is not a regular file`);
  if (st.size > MAX_USAGE_BYTES) {
    throw new Error(`${rel}: is larger than ${MAX_USAGE_BYTES} bytes`);
  }
  let json;
  try {
    json = JSON.parse(readFileSync(p, "utf8"));
  } catch (e) {
    throw new Error(`${rel}: not valid JSON (${e.name})`);
  }
  return parseUsage(id, json);
}

/**
 * How a platform enters the report: `full` (a configured manifest: records and
 * value differences), `usage-only` (a usage.json but no usable manifest: shipped
 * and names only; `manifest` says why) or `skipped` with the reason.
 */
export function classifyPlatform({ hasManifest, configured, usage }) {
  if (hasManifest && configured) return { mode: "full" };
  if (usage) {
    return {
      mode: "usage-only",
      manifest: hasManifest ? "not-configured" : "missing",
    };
  }
  return {
    mode: "skipped",
    reason: `${hasManifest ? "no .design-data.toml entry" : "no manifest"}, no usage.json`,
  };
}
