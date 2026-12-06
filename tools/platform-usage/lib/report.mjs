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
  isWireframe,
  liveFoundation,
  nameOf,
  pairwise,
  pct,
  recordMetrics,
  sorted,
  valueDiffs,
} from "./metrics.mjs";

const NOT_MEASURED = "not measured";
const NOT_RECORDED = "not recorded";

/** Names a used-set (token() / --swc- references) resolves to, as a share of the live foundation. */
export function usedMetrics(foundation, usedNames) {
  const live = foundation.filter(
    (r) => !isWireframe(r) && !r.lifecycle?.deprecatedIn,
  );
  const used = new Set(usedNames);
  const hit = live.filter((r) => used.has(nameOf(r)));
  const resolved = new Set(hit.map(nameOf));
  return {
    referencedNames: used.size,
    resolveToLiveRecords: resolved.size,
    unresolvedNames: used.size - resolved.size,
    liveRecordsUsed: hit.length,
    liveRecordsUsedShare: pct(hit.length, live.length),
  };
}

export function buildReport(input) {
  const { foundation, foundationDtcg, legacyEntries, byUuid, groups } = input;
  const live = liveFoundation(foundation);
  const ids = sorted(Object.keys(input.platforms));
  const platforms = {};
  const shippedById = {};
  const impl = {};
  for (const id of ids) {
    const p = input.platforms[id];
    const m = recordMetrics(foundation, p.records);
    shippedById[id] = m.shipped;
    const { shipped, ...metrics } = m;
    const { nameList: _n, ...diffs } = p.dtcgUnstable
      ? { unstable: true, biggest: [] }
      : valueDiffs(foundationDtcg, p.dtcg);
    const legacy = p.legacyNames
      ? classifyLegacy(p.legacyNames, legacyEntries, byUuid)
      : "not computed";
    const fByUuid = new Map(foundation.map((r) => [r.uuid, r]));
    impl[id] = {
      legacyNames: p.legacyNames
        ? p.legacyNames.filter(
            (n) =>
              legacyEntries.some((e) => e.legacyKey === n && e.deprecated) &&
              !legacyEntries.some((e) => e.legacyKey === n && !e.deprecated),
          )
        : null,
      recipeGaps: p.recipeGaps ?? 0,
      overriddenIn: new Set(
        p.records
          .filter(
            (r) =>
              fByUuid.has(r.uuid) &&
              JSON.stringify(fByUuid.get(r.uuid)) !== JSON.stringify(r),
          )
          .map((r) => r.uuid),
      ),
    };
    platforms[id] = {
      asOf: {
        foundationPin: p.foundationPin ?? NOT_RECORDED,
        sourceRef: p.sourceRef ?? NOT_RECORDED,
      },
      metrics,
      valueDifferences: diffs,
      keptLegacyNames: legacy,
      recipeGaps: p.recipeGaps ?? null,
      wireframeNote:
        "wireframe records are intentionally kept at web platform level; to be excluded only in legacy-format outputs",
      used:
        id === "web-components" && input.usedSwc
          ? usedMetrics(foundation, input.usedSwc)
          : NOT_MEASURED,
    };
  }
  const pw = pairwise(shippedById);
  const roll = groupRollups({ groups, live, shippedById, impl });
  const notes = [];
  if (ids.some((id) => platforms[id].valueDifferences.unstable)) {
    notes.push(
      "A platform marked not stable resolves differently between two CLI runs (the contrast-default bug); its value differences are not reported so that the report stays reproducible.",
    );
  }
  if (ids.includes("ios")) {
    notes.push(
      "iOS value differences are inflated by the increased-contrast-wins-by-default bug; do not publish the iOS value-difference numbers.",
    );
  }
  notes.push(
    '"Shipped" is the share of live foundation records a platform applies; "used" is measured only for web-components, from component CSS references.',
  );
  return {
    asOf: { ...input.asOf, liveNonWireframeFoundationRecords: live.size },
    skippedPlatforms: input.skipped,
    notes,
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

export function renderMarkdown(r) {
  const ids = Object.keys(r.platforms);
  const L = [];
  L.push("# Platform metrics report", "");
  L.push("## As of", "");
  const a = r.asOf;
  L.push(`- Repo commit: ${a.repoSha}`);
  L.push(`- CLI version: ${a.cliVersion}`);
  if (a.date) L.push(`- Date: ${a.date}`);
  L.push(
    `- Live, non-wireframe foundation records: ${f(a.liveNonWireframeFoundationRecords)}`,
  );
  for (const id of ids) {
    const p = r.platforms[id].asOf;
    L.push(
      `- ${id}: foundation pin ${p.foundationPin}; source ref ${p.sourceRef}`,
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
    row("**Used** (referenced by component CSS)", (p) =>
      p.used === "not measured"
        ? "not measured"
        : `${p.used.liveRecordsUsedShare}% (${f(p.used.liveRecordsUsed)} records, ${f(p.used.referencedNames)} names, ${f(p.used.unresolvedNames)} unresolved)`,
    ),
  );
  L.push(row("Overridden records", (p) => f(p.metrics.overridden)));
  L.push(
    row("Platform-only (extension) records", (p) => f(p.metrics.extension)),
  );
  L.push(
    row("Names with value differing from foundation (4 modes)", (p) =>
      p.valueDifferences.unstable
        ? "not stable (CLI output differs between runs)"
        : `${f(p.valueDifferences.names)} (${f(p.valueDifferences.diffs)}/${f(p.valueDifferences.compared)})`,
    ),
  );
  L.push(
    row("Recipe gaps (SPEC-076)", (p) =>
      p.recipeGaps === null ? "not recorded" : f(p.recipeGaps),
    ),
  );
  L.push(
    row("Wireframe records still applied", (p) =>
      f(p.metrics.wireframeApplied),
    ),
  );
  L.push(
    "",
    "Wireframe records are intentionally kept at web platform level; to be excluded only in legacy-format outputs.",
    "",
  );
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
    for (const d of b)
      L.push(
        `- \`${d.name}\` (${d.mode}): ${JSON.stringify(d.foundation)} -> ${JSON.stringify(d.platform)}${d.delta === null ? "" : `, delta ${d.delta}`}`,
      );
    L.push("");
  }
  L.push("## Pairwise overlap (live, non-wireframe records)", "");
  L.push(
    "| A | B | Both | Union | Jaccard |",
    "| --- | --- | --- | --- | --- |",
  );
  for (const p of r.pairwise.pairs)
    L.push(
      `| ${p.a} | ${p.b} | ${f(p.both)} | ${f(p.union)} | ${p.jaccard.toFixed(2)} |`,
    );
  L.push(
    "",
    `Shared by all: ${f(r.pairwise.sharedByAll)}. Shared by none: ${f(r.pairwise.sharedByNone)}.`,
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
    L.push(
      `- Union (at least one member): ${f(v.union)} (${v.unionShare}% of foundation)`,
    );
    L.push(
      `- Intersection (all members): ${f(v.intersection)} (${v.intersectionShare}% of foundation)`,
    );
    L.push(`- Kept legacy names (union): ${f(v.keptLegacyNamesUnion)}`);
    L.push(`- Recipe gaps (total): ${f(v.recipeGaps)}`, "");
    L.push(
      "| Implementation | Shipped | Share | Unique to this implementation | Beyond group intersection | Overridden in intersection |",
      "| --- | --- | --- | --- | --- | --- |",
    );
    for (const m of v.perMember)
      L.push(
        `| ${m.id} | ${f(m.shipped)} | ${m.share}% | ${f(m.uniqueToThisImplementation)} | ${f(m.beyondGroupIntersection)} (${m.beyondGroupIntersectionPct}%) | ${m.overriddenInGroupIntersection === null ? "n/a" : f(m.overriddenInGroupIntersection)} |`,
      );
    L.push("");
  }
  const c = pl.crossGroup;
  L.push("### Foundation split (by platform group)", "");
  L.push(`- Shipped by every group: ${f(c.all)} (${c.allShare}%)`);
  for (const g of c.groups)
    L.push(`- ${g} only: ${f(c.only[g])} (${c.onlyShare[g]}%)`);
  if (c.partial) L.push(`- Some groups, not all: ${f(c.partial)}`);
  L.push(`- Neither / no group: ${f(c.none)} (${c.noneShare}%)`, "");
  return L.join("\n");
}
