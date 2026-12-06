// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import {
  classifyLegacy,
  groupRollups,
  liveFoundation,
  pairwise,
  pct,
  recordMetrics,
  sorted,
  stable,
  valueDiffs,
} from "./metrics.mjs";

export const SCHEMA_VERSION = 1;
const NOT_MEASURED = "not measured";
const NOT_RECORDED = "not recorded";

/**
 * "Used": live, non-wireframe foundation records whose legacy name is referenced
 * by component CSS (`tokenNames` from token("..."), `varNames` from var(--swc-...)).
 * Names come from `dump-legacy-keys` entries, because most records derive their name.
 * A var() name that matches no live token is a component-local custom property.
 */
export function usedMetrics(foundation, legacyEntries, used) {
  const live = liveFoundation(foundation);
  const byName = new Map();
  const anyEntry = new Set(legacyEntries.map((e) => e.legacyKey));
  for (const e of legacyEntries) {
    if (e.source !== "token" || e.deprecated || !live.has(e.uuid)) continue;
    if (!byName.has(e.legacyKey)) byName.set(e.legacyKey, new Set());
    byName.get(e.legacyKey).add(e.uuid);
  }
  const tokens = new Set(used.tokenNames);
  const vars = new Set(used.varNames);
  const all = new Set([...tokens, ...vars]);
  const hit = new Set();
  for (const n of all) for (const u of byName.get(n) ?? []) hit.add(u);
  const tokenMissing = sorted([...tokens].filter((n) => !byName.has(n)));
  const notInDataset = tokenMissing.filter((n) => !anyEntry.has(n));
  const componentLocal = sorted(
    [...vars].filter((n) => !tokens.has(n) && !byName.has(n)),
  );
  return {
    tokenFunctionNames: tokens.size,
    tokenNamesResolved: tokens.size - tokenMissing.length,
    tokenNamesNotInDataset: notInDataset,
    tokenNamesOtherEntries: tokenMissing.length - notInDataset.length,
    varReferenceNames: vars.size,
    componentLocalNames: componentLocal.length,
    referencedNames: all.size,
    resolvedNames: [...all].filter((n) => byName.has(n)).length,
    liveRecordsUsed: hit.size,
    liveRecordsUsedShare: pct(hit.size, live.size),
  };
}

const pinOf = (v) => (v ? String(v).replace(/^.*@(?=\d)/, "") : null);
const cmpVer = (a, b) => a.localeCompare(b, "en", { numeric: true });

/** Platforms whose manifest pin differs from the pin most platforms use (ties: the newest). */
export function stalePlatforms(platforms) {
  const pins = Object.fromEntries(
    Object.entries(platforms)
      .map(([id, p]) => [id, pinOf(p.foundationPin)])
      .filter(([, v]) => v),
  );
  const counts = {};
  for (const v of Object.values(pins)) counts[v] = (counts[v] ?? 0) + 1;
  const ref = Object.keys(counts).sort(
    (a, b) => counts[b] - counts[a] || cmpVer(b, a),
  )[0];
  return {
    reference: ref ?? null,
    stale: Object.fromEntries(
      Object.entries(pins)
        .filter(([, v]) => v !== ref)
        .map(([id, v]) => [id, v]),
    ),
  };
}

/** Keep only dtcg entries equal in two runs; count the rest. */
export function stableSubset(a, b) {
  const kept = {};
  const names = new Set();
  let entries = 0;
  for (const mode of Object.keys(a)) {
    kept[mode] = {};
    for (const [name, v] of Object.entries(a[mode])) {
      if (stable(v) === stable(b[mode]?.[name])) kept[mode][name] = v;
      else {
        entries++;
        names.add(name);
      }
    }
  }
  return { kept, entries, names: names.size };
}

export function buildReport(input) {
  const { foundation, foundationDtcg, legacyEntries, byUuid, groups } = input;
  const live = liveFoundation(foundation);
  const ids = sorted(Object.keys(input.platforms));
  const { reference: refPin, stale } = stalePlatforms(input.platforms);
  const platforms = {};
  const shippedById = {};
  const impl = {};
  const fByUuid = new Map(foundation.map((r) => [r.uuid, r]));
  for (const id of ids) {
    const p = input.platforms[id];
    const m = recordMetrics(foundation, p.records);
    shippedById[id] = m.shipped;
    const { shipped, ...metrics } = m;
    let valueDifferences;
    if (p.dtcg2) {
      const sub = stableSubset(p.dtcg, p.dtcg2);
      const { nameList: _n, ...d } = valueDiffs(foundationDtcg, sub.kept);
      valueDifferences = {
        ...d,
        unstableEntries: sub.entries,
        unstableNames: sub.names,
      };
    } else {
      const { nameList: _n, ...d } = valueDiffs(foundationDtcg, p.dtcg);
      valueDifferences = { ...d, unstableEntries: null, unstableNames: null };
    }
    const legacy = p.legacyNames
      ? classifyLegacy(p.legacyNames, legacyEntries, byUuid)
      : "not computed";
    impl[id] = {
      legacyNames: p.legacyNames
        ? p.legacyNames.filter(
            (n) =>
              legacyEntries.some((e) => e.legacyKey === n && e.deprecated) &&
              !legacyEntries.some((e) => e.legacyKey === n && !e.deprecated),
          )
        : null,
      recipeGaps: p.recipeGaps ?? null,
      stale: id in stale,
      overriddenIn: new Set(
        p.records
          .filter(
            (r) =>
              fByUuid.has(r.uuid) && stable(fByUuid.get(r.uuid)) !== stable(r),
          )
          .map((r) => r.uuid),
      ),
    };
    platforms[id] = {
      asOf: {
        foundationPin: p.foundationPin ?? NOT_RECORDED,
        sourceRef: p.sourceRef ?? NOT_RECORDED,
        sourceRefDetail: p.sourceRefDetail ?? null,
      },
      staleManifest:
        id in stale
          ? `stale manifest: figures not comparable (pin ${stale[id]}, other platforms use ${refPin})`
          : null,
      recordsUnstable: p.recordsUnstable ?? null,
      metrics,
      valueDifferences,
      keptLegacyNames: legacy,
      recipeGaps: p.recipeGaps ?? null,
      used:
        id === "web-components" && input.usedSwc
          ? usedMetrics(foundation, legacyEntries, input.usedSwc)
          : NOT_MEASURED,
    };
  }
  const pw = pairwise(shippedById);
  const roll = groupRollups({ groups, live, shippedById, impl });
  const notes = [
    "Wireframe records are kept at the web platform level; they are excluded only from legacy-format outputs.",
    '"Shipped" is the share of live foundation records a platform applies; "used" is measured only for web-components, from component CSS references.',
    'Kept legacy names: a name counts as "same-value rename" when the raw value, after following $ref, equals the replacement\'s value for the same scale. This is not a comparison across the four modes.',
  ];
  if (Object.keys(stale).length) {
    notes.push(
      `Stale manifest (${Object.keys(stale).join(", ")}): its pin differs from the pin the other platforms use, so its shipped share, overlap and rollup figures are not comparable.`,
    );
  }
  if (ids.some((id) => platforms[id].valueDifferences.unstableEntries > 0)) {
    notes.push(
      "Value differences come from the CLI's DTCG output. Entries that differ between two CLI runs are left out and counted as unstable; only the stable entries are compared. This check applies to DTCG-derived value differences only.",
    );
  }
  if (ids.includes("ios")) {
    notes.push(
      "iOS value differences are inflated by the increased-contrast-wins-by-default bug.",
    );
  }
  if (ids.some((id) => platforms[id].recordsUnstable)) {
    notes.push(
      "A platform marked records unstable returned different records in two CLI runs: its shipped figures are not reproducible.",
    );
  }
  return {
    schemaVersion: SCHEMA_VERSION,
    asOf: { ...input.asOf, liveNonWireframeFoundationRecords: live.size },
    skippedPlatforms: input.skipped,
    notes,
    stalePlatforms: Object.keys(stale),
    platforms,
    pairwise: {
      ...pw,
      sharedByNone: [...live].filter((u) =>
        ids.every((id) => !shippedById[id].has(u)),
      ).length,
    },
    platformLevel: {
      label:
        "Platform level (derived by grouping implementations; there is no platform-level manifest yet)",
      ...roll,
    },
  };
}

const f = (v) =>
  typeof v === "number" ? v.toLocaleString("en-US") : String(v);
const STALE = "STALE MANIFEST: figures not comparable";

export function renderMarkdown(r) {
  const ids = Object.keys(r.platforms);
  const stale = new Set(r.stalePlatforms);
  const L = [];
  L.push("# Platform metrics report", "");
  L.push("## As of", "");
  const a = r.asOf;
  L.push(`- Repo commit: ${a.repoSha}`);
  L.push(`- Dataset version: ${a.datasetVersion ?? NOT_RECORDED}`);
  L.push(`- CLI version: ${a.cliVersion}`);
  if (a.date) L.push(`- Date: ${a.date}`);
  L.push(
    `- Live, non-wireframe foundation records: ${f(a.liveNonWireframeFoundationRecords)}`,
  );
  for (const id of ids) {
    const p = r.platforms[id].asOf;
    L.push(
      `- ${id}: foundation pin ${p.foundationPin}; source ref ${p.sourceRef}${p.sourceRefDetail ? ` (${p.sourceRefDetail})` : ""}`,
    );
  }
  L.push(
    `- Skipped (no manifest): ${r.skippedPlatforms.length ? r.skippedPlatforms.join(", ") : "none"}`,
  );
  L.push("", "## Notes", "", ...r.notes.map((n) => `- ${n}`), "");
  const row = (label, fn) =>
    `| ${label} | ${ids.map((id) => fn(r.platforms[id])).join(" | ")} |`;
  L.push("## Implementation level", "");
  L.push(
    `| Metric | ${ids.join(" | ")} |`,
    `| --- | ${ids.map(() => "---").join(" | ")} |`,
  );
  L.push(row("Manifest status", (p) => p.staleManifest ?? "current"));
  L.push(row("Applied token records", (p) => f(p.metrics.applied)));
  L.push(
    row("Foundation records excluded", (p) => f(p.metrics.foundationExcluded)),
  );
  L.push(
    row(
      "**Shipped: share of live foundation**",
      (p) => `**${p.metrics.shippedShare}%** (${f(p.metrics.shippedLive)})`,
    ),
  );
  L.push(
    row("**Used** (live records whose name component CSS references)", (p) =>
      p.used === NOT_MEASURED
        ? NOT_MEASURED
        : `${p.used.liveRecordsUsedShare}% (${f(p.used.liveRecordsUsed)} records, ${f(p.used.resolvedNames)} names)`,
    ),
  );
  L.push(row("Overridden records", (p) => f(p.metrics.overridden)));
  L.push(
    row("Platform-only (extension) records", (p) => f(p.metrics.extension)),
  );
  L.push(
    row("Names with value differing from foundation (4 modes)", (p) => {
      const v = p.valueDifferences;
      return `${f(v.names)} (${f(v.diffs)}/${f(v.compared)})${v.unstableNames ? `; ${f(v.unstableNames)} names unstable, left out; this figure varies from run to run` : ""}`;
    }),
  );
  L.push(
    row("Recipe gaps (SPEC-076)", (p) =>
      p.recipeGaps === null ? NOT_RECORDED : f(p.recipeGaps),
    ),
  );
  L.push(
    row("Wireframe records still applied", (p) =>
      f(p.metrics.wireframeApplied),
    ),
  );
  L.push("");
  const swc = Object.values(r.platforms).find((p) => p.used !== NOT_MEASURED);
  if (swc) {
    const u = swc.used;
    L.push("### Used (web-components)", "");
    L.push(
      `- token() names: ${f(u.tokenFunctionNames)}; resolving to a live record: ${f(u.tokenNamesResolved)}; in the dataset only as deprecated, relationship or wireframe entries: ${f(u.tokenNamesOtherEntries)}; in no dataset entry: ${f(u.tokenNamesNotInDataset.length)}${u.tokenNamesNotInDataset.length ? ` (${u.tokenNamesNotInDataset.join(", ")})` : ""}`,
    );
    L.push(
      `- var(--swc-*) names: ${f(u.varReferenceNames)}; component-local custom properties (not tokens): ${f(u.componentLocalNames)}`,
    );
    L.push(
      `- Referenced names resolving to a live token: ${f(u.resolvedNames)} of ${f(u.referencedNames)}; live records used: ${f(u.liveRecordsUsed)} (${u.liveRecordsUsedShare}%). One name can match several records (modes, scales), so records are not tokens.`,
      "",
    );
  }
  L.push("### Kept legacy names (deprecated-only)", "");
  L.push(
    `| Platform | Listed | Deprecated-only | Value-changing | Same-value rename | No replacement | Replacement deprecated | Unresolved |`,
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
  );
  for (const id of ids) {
    const k = r.platforms[id].keptLegacyNames;
    L.push(
      k === "not computed"
        ? `| ${id} | not computed (no list in the platform README) | | | | | | |`
        : `| ${id} | ${f(k.listed)} | ${f(k.deprecatedOnly)} | ${f(k.valueChanging)} | ${f(k.sameValueRename)} | ${f(k.noReplacement)} | ${f(k.replacementDeprecated)} | ${f(k.unresolved)} |`,
    );
  }
  L.push("", "### Biggest value differences", "");
  for (const id of ids) {
    const b = r.platforms[id].valueDifferences.biggest;
    L.push(`**${id}**: ${b.length ? "" : "none"}`);
    for (const d of b) {
      L.push(
        `- \`${d.name}\` (${d.mode}): ${JSON.stringify(d.foundation)} -> ${JSON.stringify(d.platform)}${d.delta === null ? "" : `, max channel delta ${d.delta}/255`}`,
      );
    }
    L.push("");
  }
  L.push("## Pairwise overlap (live, non-wireframe records)", "");
  L.push(
    "| A | B | Both | Union | Jaccard | Note |",
    "| --- | --- | --- | --- | --- | --- |",
  );
  for (const p of r.pairwise.pairs) {
    const s = [p.a, p.b].filter((x) => stale.has(x));
    L.push(
      `| ${p.a} | ${p.b} | ${f(p.both)} | ${f(p.union)} | ${p.jaccard.toFixed(2)} | ${s.length ? `${STALE} (${s.join(", ")})` : ""} |`,
    );
  }
  L.push(
    "",
    `Shared by all: ${f(r.pairwise.sharedByAll)}. Shared by none: ${f(r.pairwise.sharedByNone)}.${stale.size ? ` ${STALE} (${[...stale].join(", ")} included).` : ""}`,
    "",
  );
  const pl = r.platformLevel;
  L.push(`## ${pl.label}`, "");
  for (const [g, v] of Object.entries(pl.groups)) {
    L.push(`### ${g}`, "");
    if (!v.computed) {
      L.push(
        `No member present (missing: ${v.missing.join(", ")}). Not computed.`,
        "",
      );
      continue;
    }
    L.push(
      `Members: ${v.members.join(", ")}${v.missing.length ? `. Missing (computed from the members that exist): ${v.missing.join(", ")}` : ""}${v.members.length === 1 ? ". Single member: union equals intersection." : ""}`,
      "",
    );
    if (v.staleMembers.length) {
      L.push(`${STALE} (${v.staleMembers.join(", ")}).`, "");
    }
    L.push(
      `- Union (at least one member): ${f(v.union)} (${v.unionShare}% of foundation)`,
    );
    L.push(
      `- Intersection (all members): ${f(v.intersection)} (${v.intersectionShare}% of foundation)`,
    );
    L.push(`- Kept legacy names (union): ${f(v.keptLegacyNamesUnion)}`);
    L.push(
      `- Recipe gaps (total): ${f(v.recipeGaps.total)}${v.recipeGaps.total === NOT_RECORDED ? ` (members with data: ${v.recipeGaps.membersWithData.join(", ") || "none"})` : ` (members included: ${v.recipeGaps.membersWithData.join(", ")})`}`,
      "",
    );
    L.push(
      "| Implementation | Shipped | Share | Unique to this implementation | Beyond group intersection | Overridden in intersection |",
      "| --- | --- | --- | --- | --- | --- |",
    );
    for (const m of v.perMember) {
      L.push(
        `| ${m.id} | ${f(m.shipped)} | ${m.share}% | ${f(m.uniqueToThisImplementation)} | ${f(m.beyondGroupIntersection)} (${m.beyondGroupIntersectionPct}%) | ${m.overriddenInGroupIntersection === null ? "n/a" : f(m.overriddenInGroupIntersection)} |`,
      );
    }
    L.push("");
  }
  const c = pl.crossGroup;
  L.push("### Foundation split (by platform group)", "");
  if (c.staleGroups.length) {
    L.push(
      `${STALE} (groups with a stale member: ${c.staleGroups.join(", ")}).`,
      "",
    );
  }
  L.push(`- Shipped by every group: ${f(c.all)} (${c.allShare}%)`);
  for (const g of c.groups) {
    L.push(`- ${g} only: ${f(c.only[g])} (${c.onlyShare[g]}%)`);
  }
  if (c.partial) L.push(`- Some groups, not all: ${f(c.partial)}`);
  L.push(`- Neither / no group: ${f(c.none)} (${c.noneShare}%)`, "");
  return L.join("\n");
}
