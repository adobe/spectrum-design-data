// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import { createHash } from "node:crypto";

export const FILES = {
  web: { key: "xHBWBBIe2eo5vwoCeNrC4Q", rule: "strip-first-segment" },
  ios: { key: "OQExiy8bX0pRqee71eAWX6", rule: "codesyntax-web" },
  android: { key: "Yzbd4jgLTo6KhEPZKwv1WA", rule: "codesyntax-web" },
};

const MAX_ALIAS_DEPTH = 16;

const sha = (s) => createHash("sha256").update(s).digest("hex");

// Figma returns collection.variableIds in a different order on each call: sort it.
export function canonical(v, key) {
  if (Array.isArray(v)) {
    const a = v.map((x) => canonical(x));
    return key === "variableIds" ? a.sort() : a;
  }
  if (v && typeof v === "object") {
    return Object.fromEntries(
      Object.keys(v)
        .sort()
        .map((k) => [k, canonical(v[k], k)]),
    );
  }
  return v;
}

// The reduced raw form `design-data figma diff --snapshot` reads: a VariablesMeta with only the fields the
// diff loader (sdk/plugins/figma types, import/naming, import/diff) uses. `key` is required by the loader.
// Dropped: descriptions, scopes, variableIds, collection hiddenFromPublishing, codeSyntax other than WEB.
export function reduce(meta) {
  const variables = Object.create(null);
  for (const [id, v] of Object.entries(meta.variables ?? {})) {
    const o = {
      id: v.id,
      key: v.key ?? "",
      name: v.name,
      resolvedType: v.resolvedType,
      variableCollectionId: v.variableCollectionId,
      valuesByMode: v.valuesByMode,
    };
    if (v.remote) o.remote = true;
    if (v.hiddenFromPublishing) o.hiddenFromPublishing = true;
    if (typeof v.codeSyntax?.WEB === "string")
      o.codeSyntax = { WEB: v.codeSyntax.WEB };
    variables[id] = o;
  }
  const variableCollections = Object.create(null);
  for (const [id, c] of Object.entries(meta.variableCollections ?? {})) {
    const o = {
      id: c.id,
      key: c.key ?? "",
      name: c.name,
      defaultModeId: c.defaultModeId,
      modes: c.modes.map((m) => ({ modeId: m.modeId, name: m.name })),
    };
    if (c.remote) o.remote = true;
    variableCollections[id] = o;
  }
  return canonical({ variableCollections, variables });
}

export const SCHEMA_VERSION = 1;
// Bump when the name rules or value resolution change, so committed files are rewritten.
export const RULES_VERSION = 2;

export const contentHash = (meta) => sha(JSON.stringify(canonical(meta)));

// Decides regeneration: the variables hash plus the code that turns it into a file.
export const inputHash = (meta, rule) =>
  sha(`${SCHEMA_VERSION}:${RULES_VERSION}:${rule}:${contentHash(meta)}`);

const firstSegment = (n) => n.split("/")[0];
const stripFirst = (n) => {
  const parts = n.split("/");
  return parts.length > 1 ? parts.slice(1).join("/") : n;
};

export const NAME_RULES = {
  // Web variables carry no codeSyntax: the legacy key is the path minus its collection-style first segment.
  "strip-first-segment": (v) => stripFirst(v.name),
  // Mobile: codeSyntax.WEB when present, else drop the first segment, lowercase, "/" to "-".
  "codesyntax-web": (v) =>
    v.codeSyntax?.WEB ?? stripFirst(v.name).toLowerCase().replaceAll("/", "-"),
};

export function structureHash(meta) {
  // Local only, like the `collections` field of the output.
  const cols = Object.values(meta.variableCollections ?? {}).filter(
    (c) => !c.remote,
  );
  const uniq = (a) => [...new Set(a)].sort();
  return sha(
    JSON.stringify({
      collections: uniq(cols.map((c) => c.name)),
      modes: uniq(cols.flatMap((c) => c.modes.map((m) => m.name))),
      segments: uniq(
        Object.values(meta.variables ?? {})
          .filter((v) => !v.remote)
          .map((v) => firstSegment(v.name)),
      ),
    }),
  );
}

const hex2 = (x) =>
  Math.round(Math.min(1, Math.max(0, x)) * 255)
    .toString(16)
    .padStart(2, "0");

export const colorHex = ({ r, g, b, a = 1 }) =>
  `#${hex2(r)}${hex2(g)}${hex2(b)}${a < 1 ? hex2(a) : ""}`;

const isAlias = (v) => v?.type === "VARIABLE_ALIAS";

// Returns { value } or { unresolved: "remote" | "other" }.
function resolve(meta, value, modeName, depth = 0) {
  if (depth >= MAX_ALIAS_DEPTH) return { unresolved: "other" };
  if (isAlias(value)) {
    const target = meta.variables[value.id];
    if (!target || target.remote) return { unresolved: "remote" };
    const col = meta.variableCollections[target.variableCollectionId];
    const mode =
      col?.modes.find((m) => m.name.toLowerCase() === modeName.toLowerCase())
        ?.modeId ?? col?.defaultModeId;
    const next = target.valuesByMode[mode];
    return next === undefined
      ? { unresolved: "other" }
      : resolve(meta, next, modeName, depth + 1);
  }
  if (
    value &&
    typeof value === "object" &&
    "color" in value &&
    "opacity" in value
  ) {
    // Transparency shape: opacity (alias or literal) is a FLOAT on a 0 to 100 scale.
    const o = resolve(meta, value.opacity, modeName, depth + 1);
    const c = resolve(meta, value.color, modeName, depth + 1);
    const bad = o.unresolved ?? c.unresolved;
    if (bad) return { unresolved: bad };
    if (typeof o.value !== "number" || !c.raw) return { unresolved: "other" };
    const a = Math.round((o.value / 100) * 1e6) / 1e6;
    return {
      value: colorHex({ ...c.raw, a: (c.raw.a ?? 1) * a }),
      raw: { ...c.raw, a: (c.raw.a ?? 1) * a },
    };
  }
  if (value && typeof value === "object" && "r" in value)
    return { value: colorHex(value), raw: value };
  return { value };
}

export function extract(meta, { platform, rule, source }) {
  const nameOf = NAME_RULES[rule];
  if (!nameOf) throw new Error(`unknown name rule: ${rule}`);
  const counts = {
    variables: 0,
    local: 0,
    hidden: 0,
    remote: 0,
    names: 0,
    nameCollisions: 0,
    unresolvedRemoteAliases: 0,
    unresolvedOtherAliases: 0,
  };
  const names = Object.create(null);
  const collided = new Set();
  const vars = Object.values(meta.variables ?? {}).sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : 1,
  );
  for (const v of vars) {
    counts.variables++;
    if (v.remote) {
      counts.remote++;
      continue;
    }
    counts.local++;
    if (v.hiddenFromPublishing) {
      counts.hidden++;
      continue;
    }
    const col = meta.variableCollections[v.variableCollectionId];
    const key = nameOf(v);
    const seen = key in names;
    const entry = (names[key] ??= Object.create(null));
    if (seen) collided.add(key);
    for (const mode of col.modes) {
      const raw = v.valuesByMode[mode.modeId];
      if (raw === undefined) continue;
      const r = resolve(meta, raw, mode.name);
      if (r.unresolved === "remote") counts.unresolvedRemoteAliases++;
      else if (r.unresolved) counts.unresolvedOtherAliases++;
      // On a collision the first resolved value (by sorted variable name, then id) wins.
      const val = r.unresolved ? null : r.value;
      if (!(mode.name in entry) || (entry[mode.name] === null && val !== null))
        entry[mode.name] = val;
    }
  }
  counts.nameCollisions = collided.size;
  const sorted = Object.fromEntries(
    Object.keys(names)
      .sort()
      .map((k) => [
        k,
        Object.fromEntries(
          Object.keys(names[k])
            .sort()
            .map((m) => [m, names[k][m]]),
        ),
      ]),
  );
  counts.names = Object.keys(sorted).length;
  return {
    schemaVersion: SCHEMA_VERSION,
    platform,
    fileKey: source.fileKey,
    fileName: source.fileName,
    version: source.version,
    lastModified: source.lastModified,
    rule,
    contentHash: inputHash(meta, rule),
    structureHash: structureHash(meta),
    counts,
    collections: Object.values(meta.variableCollections ?? {})
      .filter((c) => !c.remote)
      .map((c) => ({ name: c.name, modes: c.modes.map((m) => m.name) }))
      .sort((a, b) => (a.name < b.name ? -1 : 1)),
    names: sorted,
  };
}
