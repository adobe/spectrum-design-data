// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

// Pure metric functions: no I/O, no clock. Records are the raw token records the
// design-data CLI emits (`query --format json`).

export const DEFAULT_GROUPS = {
  web: ["web-components", "react-spectrum"],
  mobile: ["ios", "android"],
};

export const MODES = [
  ["light", "desktop"],
  ["light", "mobile"],
  ["dark", "desktop"],
  ["dark", "mobile"],
];

const byStr = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const sorted = (iter) => [...iter].sort(byStr);
const pct = (n, d) => (d === 0 ? 0 : Math.round((n / d) * 1000) / 10);
export const stable = (v) =>
  JSON.stringify(v, (_k, x) =>
    x && typeof x === "object" && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => byStr(a, b)))
      : x,
  );

export const isLive = (r) => !r.lifecycle?.deprecatedIn;
export const isWireframe = (r) => r.name?.colorScheme === "wireframe";
export const nameOf = (r) => r.legacyKey ?? r.name?.legacyKey ?? null;

export function liveFoundation(foundation) {
  return new Set(
    foundation.filter((r) => isLive(r) && !isWireframe(r)).map((r) => r.uuid),
  );
}

// RGBA channels (0-255) of a #rrggbb or #rrggbbaa string, else null.
const channels = (hex) =>
  typeof hex === "string" && /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(hex)
    ? [1, 3, 5, 7].map((i) =>
        hex.length > i + 1 ? parseInt(hex.slice(i, i + 2), 16) : 255,
      )
    : null;

function magnitude(a, b) {
  const ca = channels(a);
  const cb = channels(b);
  if (ca && cb) return Math.max(...ca.map((c, i) => Math.abs(c - cb[i])));
  if (typeof a?.value === "number" && typeof b?.value === "number") {
    return Math.abs(a.value - b.value);
  }
  return null;
}

/** Names whose resolved value differs from the foundation, across `modes`. */
export function valueDiffs(foundationDtcg, platformDtcg, top = 10) {
  const names = new Set();
  const rows = [];
  let compared = 0;
  for (const mode of sorted(Object.keys(platformDtcg))) {
    const f = foundationDtcg[mode] ?? {};
    const p = platformDtcg[mode];
    for (const name of sorted(Object.keys(p))) {
      if (!(name in f)) continue;
      compared++;
      if (stable(f[name].$value) === stable(p[name].$value)) continue;
      names.add(name);
      rows.push({
        name,
        mode,
        foundation: f[name].$value,
        platform: p[name].$value,
        delta: magnitude(f[name].$value, p[name].$value),
      });
    }
  }
  rows.sort(
    (a, b) =>
      (b.delta ?? -1) - (a.delta ?? -1) ||
      byStr(a.name, b.name) ||
      byStr(a.mode, b.mode),
  );
  return {
    names: names.size,
    nameList: sorted(names),
    diffs: rows.length,
    compared,
    biggest: rows.slice(0, top),
  };
}

/** Per-implementation record metrics against the foundation. */
export function recordMetrics(foundation, records) {
  const fByUuid = new Map(foundation.map((r) => [r.uuid, r]));
  const live = liveFoundation(foundation);
  const applied = new Set(records.map((r) => r.uuid));
  let overridden = 0;
  let overriddenLive = 0;
  let extension = 0;
  let wireframeApplied = 0;
  for (const r of records) {
    const f = fByUuid.get(r.uuid);
    if (!f) extension++;
    else if (stable(f) !== stable(r)) {
      overridden++;
      if (live.has(r.uuid)) overriddenLive++;
    }
    if (isWireframe(r)) wireframeApplied++;
  }
  const shipped = new Set([...applied].filter((u) => live.has(u)));
  return {
    applied: records.length,
    foundationExcluded: foundation.filter((r) => !applied.has(r.uuid)).length,
    liveFoundation: live.size,
    shippedLive: shipped.size,
    shippedShare: pct(shipped.size, live.size),
    overridden,
    overriddenLive,
    extension,
    wireframeApplied,
    shipped,
  };
}

const scaleOf = (r) => r.scope?.options?.scale ?? r.name?.scale ?? null;

/**
 * Records grouped by the ids a `$ref` may name besides a record uuid: a
 * `conceptId` or a `setUuid` (mode-set group id that survives only on sibling
 * records). These are the same targets sdk/core accepts (`resolve_alias_key`,
 * `find_relationship_target`, SPEC-055), but members are picked by scale only:
 * the engine takes one child by context score (tokens) or the first match
 * (relationships). Here, when several records match one scale, all their values
 * are kept and compared.
 */
export function refGroups(byUuid) {
  const groups = new Map();
  for (const x of byUuid.values()) {
    for (const id of new Set([x.conceptId, x.setUuid])) {
      if (!id) continue;
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push(x);
    }
  }
  return groups;
}

// Resolved values of a record for `scale`. A `$ref` is a record uuid, a
// concept id or a setUuid (whose member records differ by scale); null when
// it names none of them.
export function resolveValues(byUuid, byConcept, rec, scale, depth = 0) {
  if (!rec || depth > 10) return null;
  if (rec.value !== undefined) return [stable(rec.value)];
  if (!rec.$ref) return null;
  const direct = byUuid.get(rec.$ref);
  const targets = direct ? [direct] : (byConcept.get(rec.$ref) ?? []);
  const pick = targets.filter((t) => scaleOf(t) === scale);
  const out = [];
  for (const t of pick.length ? pick : targets) {
    const v = resolveValues(byUuid, byConcept, t, scale, depth + 1);
    if (!v) return null;
    out.push(...v);
  }
  return out.length ? out : null;
}

/**
 * Split names that match only deprecated records by how the deprecation
 * replaced them. `entries` is `dump-legacy-keys` output; `byUuid` maps every
 * token and relationship record uuid to its record.
 */
export function classifyLegacy(names, entries, byUuid) {
  const live = new Set(
    entries.filter((e) => !e.deprecated).map((e) => e.legacyKey),
  );
  const dep = new Map();
  for (const e of entries.filter((e) => e.deprecated)) {
    if (!dep.has(e.legacyKey)) dep.set(e.legacyKey, []);
    dep.get(e.legacyKey).push(e);
  }
  const siblings = new Map();
  const byConcept = refGroups(byUuid);
  for (const x of byUuid.values()) {
    if (!x.name || !isLive(x)) continue;
    const k = stable({ ...x.name, scale: null });
    if (!siblings.has(k)) siblings.set(k, []);
    siblings.get(k).push(x);
  }
  const out = {
    listed: names.length,
    deprecatedOnly: 0,
    valueChanging: 0,
    sameValueRename: 0,
    noReplacement: 0,
    replacementDeprecated: 0,
    unresolved: 0,
    notDeprecatedOnly: 0,
  };
  for (const name of names) {
    const es = dep.get(name);
    if (!es || live.has(name)) {
      out.notDeprecatedOnly++;
      continue;
    }
    out.deprecatedOnly++;
    const recs = es.map((e) => byUuid.get(e.uuid)).filter(Boolean);
    const withRepl = recs.filter((r) => r.lifecycle?.replacedBy);
    if (!withRepl.length) {
      out.noReplacement++;
      continue;
    }
    let verdict = "same";
    for (const r of withRepl) {
      const target = byUuid.get(r.lifecycle.replacedBy);
      if (!target) {
        verdict = "unresolved";
        break;
      }
      if (!isLive(target)) {
        verdict = "chain";
        break;
      }
      const key = (x) => stable({ ...x.name, scale: null });
      const sibs = target.name
        ? (siblings.get(key(target)) ?? [target])
        : [target];
      // A record with no scale of its own (a deprecated legacy record) is
      // compared per scale, desktop with desktop and mobile with mobile.
      const scaleOfRecord = scaleOf(r);
      const scales = scaleOfRecord
        ? [scaleOfRecord]
        : [
            ...new Set(
              [...sibs, ...(byConcept.get(r.$ref) ?? [])]
                .map(scaleOf)
                .filter(Boolean),
            ),
          ];
      for (const sc of scales.length ? scales : [null]) {
        const same = sibs.filter((x) => scaleOf(x) === sc);
        const a = resolveValues(byUuid, byConcept, r, sc);
        const b = (same.length ? same : sibs).map((c) =>
          resolveValues(byUuid, byConcept, c, sc),
        );
        if (!a || b.includes(null)) {
          verdict = "unresolved";
          break;
        }
        if (new Set([...a, ...b.flat()]).size > 1) verdict = "value";
      }
      if (verdict === "unresolved") break;
    }
    if (verdict === "chain") out.replacementDeprecated++;
    else if (verdict === "unresolved") out.unresolved++;
    else if (verdict === "value") out.valueChanging++;
    else out.sameValueRename++;
  }
  return out;
}

export function pairwise(shippedById) {
  const ids = sorted(Object.keys(shippedById));
  const pairs = [];
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const a = shippedById[ids[i]];
      const b = shippedById[ids[j]];
      const both = [...a].filter((u) => b.has(u)).length;
      const union = a.size + b.size - both;
      pairs.push({
        a: ids[i],
        b: ids[j],
        both,
        union,
        jaccard: union === 0 ? 0 : Math.round((both / union) * 100) / 100,
      });
    }
  }
  const all = [...(ids.length ? shippedById[ids[0]] : [])].filter((u) =>
    ids.every((id) => shippedById[id].has(u)),
  ).length;
  return { pairs, sharedByAll: all };
}

/**
 * Platform-level rollups: implementations grouped into platforms. `live` is the
 * set of live non-wireframe foundation uuids, `shippedById` each implementation's
 * shipped subset of it. `extra` holds per-implementation overridden-in-set
 * counts, kept legacy names and recipe gaps.
 */
export function groupRollups({ groups, live, shippedById, impl }) {
  const present = new Set(Object.keys(shippedById));
  const unionByGroup = {};
  const out = { groups: {} };
  for (const g of sorted(Object.keys(groups))) {
    const members = sorted(groups[g].filter((m) => present.has(m)));
    const missing = sorted(groups[g].filter((m) => !present.has(m)));
    if (!members.length) {
      out.groups[g] = { members, missing, computed: false };
      continue;
    }
    const sets = members.map((m) => shippedById[m]);
    const union = new Set(sets.flatMap((s) => [...s]));
    const inter = new Set(
      [...union].filter((u) => sets.every((s) => s.has(u))),
    );
    unionByGroup[g] = union;
    const names = members.flatMap((m) => impl[m].legacyNames ?? []);
    const legacyKnown = members.every((m) => impl[m].legacyNames);
    out.groups[g] = {
      members,
      missing,
      computed: true,
      union: union.size,
      unionShare: pct(union.size, live.size),
      intersection: inter.size,
      intersectionShare: pct(inter.size, live.size),
      perMember: members.map((m) => {
        const others = members.filter((o) => o !== m);
        const s = shippedById[m];
        const unique = [...s].filter(
          (u) => !others.some((o) => shippedById[o].has(u)),
        );
        const beyond = [...s].filter((u) => !inter.has(u)).length;
        return {
          id: m,
          shipped: s.size,
          share: pct(s.size, live.size),
          uniqueToThisImplementation: unique.length,
          beyondGroupIntersection: beyond,
          beyondGroupIntersectionPct: pct(beyond, s.size),
          overriddenInGroupIntersection: impl[m].overriddenIn
            ? [...inter].filter((u) => impl[m].overriddenIn.has(u)).length
            : null,
        };
      }),
      keptLegacyNamesUnion: legacyKnown ? new Set(names).size : "not computed",
      recipeGaps: (() => {
        const withData = members.filter((m) => impl[m].recipeGaps != null);
        return {
          total:
            withData.length === members.length
              ? withData.reduce((n, m) => n + impl[m].recipeGaps, 0)
              : "not recorded",
          membersWithData: withData,
        };
      })(),
      staleMembers: members.filter((m) => impl[m].stale),
    };
  }
  const gs = sorted(Object.keys(unionByGroup));
  const cross = { all: 0, none: 0, partial: 0, only: {} };
  for (const g of gs) cross.only[g] = 0;
  for (const u of live) {
    const inG = gs.filter((g) => unionByGroup[g].has(u));
    if (inG.length === 0) cross.none++;
    else if (inG.length === gs.length) cross.all++;
    else if (inG.length === 1) cross.only[inG[0]]++;
    else cross.partial++;
  }
  out.crossGroup = {
    groups: gs,
    staleGroups: gs.filter((g) => out.groups[g].staleMembers.length),
    liveFoundation: live.size,
    all: cross.all,
    allShare: pct(cross.all, live.size),
    none: cross.none,
    noneShare: pct(cross.none, live.size),
    only: cross.only,
    onlyShare: Object.fromEntries(
      gs.map((g) => [g, pct(cross.only[g], live.size)]),
    ),
    partial: cross.partial,
  };
  return out;
}

export { pct, sorted };
