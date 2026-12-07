// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import test from "ava";
import {
  classifyLegacy,
  refGroups,
  resolveValues,
  pairwise,
  groupRollups,
  recordMetrics,
  valueDiffs,
} from "../lib/metrics.mjs";
import { legacyNamesFromReadme, sourceRefFromReadme } from "../lib/readme.mjs";
import {
  buildReport,
  stalePlatforms,
  stableSubset,
  usedMetrics,
  SCHEMA_VERSION,
} from "../lib/report.mjs";
import {
  byUuid,
  foundation,
  foundationDtcg,
  input,
  usedSwc,
  legacyEntries,
  platforms,
} from "./fixture.js";

test("recordMetrics counts shipped share over live non-wireframe records", (t) => {
  const m = recordMetrics(foundation, platforms["web-components"].records);
  t.is(m.liveFoundation, 4);
  t.is(m.shippedLive, 3);
  t.is(m.shippedShare, 75);
  t.is(m.overridden, 1);
  t.is(m.overriddenLive, 1);
  t.is(m.extension, 1);
  t.is(m.wireframeApplied, 1);
  t.is(m.foundationExcluded, 2);
});

test("valueDiffs finds changed names and ranks by magnitude", (t) => {
  const d = valueDiffs(foundationDtcg, platforms["web-components"].dtcg);
  t.is(d.names, 1);
  t.is(d.diffs, 1);
  t.is(d.compared, 3);
  t.is(d.biggest[0].delta, 8);
  t.deepEqual(valueDiffs(foundationDtcg, platforms.ios.dtcg).nameList, []);
});

test("classifyLegacy splits deprecated-only names by replacement", (t) => {
  const k = classifyLegacy(
    ["old-same", "old-value", "old-none", "new-same", "nope"],
    legacyEntries,
    byUuid,
  );
  t.is(k.deprecatedOnly, 3);
  t.is(k.sameValueRename, 1);
  t.is(k.valueChanging, 1);
  t.is(k.noReplacement, 1);
  t.is(k.notDeprecatedOnly, 2);
});

test("group with one member and group with a missing member", (t) => {
  const live = new Set(["a", "b", "c"]);
  const r = groupRollups({
    groups: { solo: ["x"], gappy: ["x", "y"], empty: ["z"] },
    live,
    shippedById: { x: new Set(["a", "b"]) },
    impl: { x: { legacyNames: ["n"], recipeGaps: 2 } },
  });
  t.is(r.groups.solo.union, 2);
  t.is(r.groups.solo.intersection, 2);
  t.deepEqual(r.groups.gappy.missing, ["y"]);
  t.is(r.groups.gappy.keptLegacyNamesUnion, 1);
  t.is(r.groups.gappy.perMember[0].uniqueToThisImplementation, 2);
  t.false(r.groups.empty.computed);
  t.is(r.crossGroup.all, 2);
  t.is(r.crossGroup.none, 1);
});

test("two groups: only-one-group counts", (t) => {
  const r = groupRollups({
    groups: { web: ["w"], mobile: ["m"] },
    live: new Set(["a", "b", "c", "d"]),
    shippedById: { w: new Set(["a", "b"]), m: new Set(["a", "c"]) },
    impl: { w: {}, m: {} },
  });
  t.is(r.crossGroup.all, 1);
  t.deepEqual(r.crossGroup.only, { mobile: 1, web: 1 });
  t.is(r.crossGroup.none, 1);
});

test("buildReport: pairwise, notes and not-measured labels", (t) => {
  const r = buildReport(input);
  t.is(r.pairwise.sharedByAll, 2);
  t.is(r.pairwise.sharedByNone, 0);
  t.is(r.platforms.ios.keptLegacyNames, "not computed");
  t.is(r.platforms["react-spectrum"].used, "not measured");
  t.is(r.platforms["web-components"].used.liveRecordsUsed, 3);
  t.true(r.notes.some((n) => n.includes("increased-contrast")));
  t.is(r.platformLevel.groups.mobile.members.length, 1);
});

test("README parsers", (t) => {
  const md =
    "# T\n## Legacy aliases kept\n`b-b`, `a-a`\n## Next\n`zzz`\nspectrum-web-components@43dffef4f47159dbea0954cdbcfc70e5889633df\n";
  t.deepEqual(legacyNamesFromReadme(md), ["a-a", "b-b"]);
  t.is(legacyNamesFromReadme("# nothing\n"), null);
  t.is(sourceRefFromReadme(md), "spectrum-web-components@43dffef4f");
  t.is(sourceRefFromReadme("none"), null);
});

test("usedMetrics maps names through dump-legacy-keys entries", (t) => {
  const u = usedMetrics(foundation, legacyEntries, usedSwc);
  t.is(u.tokenFunctionNames, 5);
  t.is(u.tokenNamesResolved, 2);
  t.deepEqual(u.tokenNamesNotInDataset, ["missing-tok"]);
  t.is(u.tokenNamesOtherEntries, 2);
  t.is(u.varReferenceNames, 2);
  t.is(u.componentLocalNames, 1);
  t.is(u.liveRecordsUsed, 3);
  t.is(u.liveRecordsUsedShare, 75);
});

test("stale manifests are those off the common pin", (t) => {
  const s = stalePlatforms(platforms);
  t.is(s.reference, "foundation@1.0.0".replace(/^.*@/, ""));
  t.deepEqual(s.stale, { ios: "0.9.0" });
  const r = buildReport(input);
  t.truthy(r.platforms.ios.staleManifest);
  t.is(r.platforms["web-components"].staleManifest, null);
  t.deepEqual(r.platformLevel.groups.mobile.staleMembers, ["ios"]);
});

test("group recipe gaps print not recorded when a member has no data", (t) => {
  const r = buildReport(input);
  t.is(r.platformLevel.groups.mobile.recipeGaps.total, "not recorded");
  t.is(r.platformLevel.groups.web.recipeGaps.total, 8);
  t.deepEqual(r.platformLevel.groups.web.recipeGaps.membersWithData, [
    "react-spectrum",
    "web-components",
  ]);
});

test("stableSubset drops entries that differ between runs", (t) => {
  const s = stableSubset(
    { m: { a: { $value: 1 }, b: { $value: 2 } } },
    { m: { a: { $value: 1 }, b: { $value: 3 } } },
  );
  t.deepEqual(s.kept, { m: { a: { $value: 1 } } });
  t.is(s.entries, 1);
  t.is(s.names, 1);
  const r = buildReport(input);
  t.is(r.platforms["web-components"].valueDifferences.unstableNames, 1);
  t.is(r.platforms["web-components"].valueDifferences.names, 1);
});

test("value differences are alpha aware", (t) => {
  const d = valueDiffs(
    { m: { a: { $value: "#00000017" } } },
    { m: { a: { $value: "#00000014" } } },
  );
  t.is(d.biggest[0].delta, 3);
});

test("pairwise computes Jaccard, shared by all", (t) => {
  const r = pairwise({
    a: new Set(["1", "2", "3"]),
    b: new Set(["2", "3", "4"]),
    c: new Set(["3"]),
  });
  t.deepEqual(r.pairs[0], { a: "a", b: "b", both: 2, union: 4, jaccard: 0.5 });
  t.is(r.sharedByAll, 1);
});

test("same-value rename compares raw values after following $ref", (t) => {
  const recs = [
    {
      uuid: "d",
      legacyKey: "o1",
      value: "#fff",
      lifecycle: { deprecatedIn: "1", replacedBy: "r" },
    },
    { uuid: "r", name: { property: "p" }, $ref: "c" },
    { uuid: "t", conceptId: "c", name: { property: "t" }, value: "#ffffff" },
  ];
  const entries = [{ legacyKey: "o1", uuid: "d", deprecated: true }];
  const k = classifyLegacy(
    ["o1"],
    entries,
    new Map(recs.map((x) => [x.uuid, x])),
  );
  t.is(k.valueChanging, 1);
  t.is(k.sameValueRename, 0);
  recs[0].value = "#ffffff";
  const k2 = classifyLegacy(
    ["o1"],
    entries,
    new Map(recs.map((x) => [x.uuid, x])),
  );
  t.is(k2.sameValueRename, 1);
});

test("JSON report shape", (t) => {
  const r = buildReport(input);
  t.is(r.schemaVersion, SCHEMA_VERSION);
  t.deepEqual(Object.keys(r).sort(), [
    "asOf",
    "figma",
    "notes",
    "pairwise",
    "platformLevel",
    "platforms",
    "schemaVersion",
    "skippedPlatforms",
    "stalePlatforms",
  ]);
  t.deepEqual(Object.keys(r.platforms["web-components"]).sort(), [
    "asOf",
    "keptLegacyNames",
    "metrics",
    "recipeGaps",
    "recordsUnstable",
    "shippedNames",
    "shippedSource",
    "staleManifest",
    "used",
    "usedSource",
    "valueDifferences",
  ]);
  t.is(JSON.stringify(r), JSON.stringify(buildReport(input)));
});

test("a $ref resolves to a record uuid, a concept id or a setUuid, and else stays unresolved", (t) => {
  const recs = [
    { uuid: "u1", value: "1px" },
    {
      uuid: "m1",
      conceptId: "cc",
      scope: { options: { scale: "desktop" } },
      value: "2px",
    },
    {
      uuid: "m2",
      conceptId: "cc",
      scope: { options: { scale: "mobile" } },
      value: "3px",
    },
    {
      uuid: "s1",
      setUuid: "ss",
      scope: { options: { scale: "desktop" } },
      value: "4px",
    },
    {
      uuid: "s2",
      setUuid: "ss",
      scope: { options: { scale: "mobile" } },
      value: "5px",
    },
  ];
  const byUuid = new Map(recs.map((x) => [x.uuid, x]));
  const groups = refGroups(byUuid);
  const at = (ref, scale = "mobile") =>
    resolveValues(byUuid, groups, { $ref: ref }, scale);
  t.deepEqual(at("u1"), [JSON.stringify("1px")]);
  t.deepEqual(at("cc", "desktop"), [JSON.stringify("2px")]);
  t.deepEqual(at("cc"), [JSON.stringify("3px")]);
  t.deepEqual(at("ss", "desktop"), [JSON.stringify("4px")]);
  t.deepEqual(at("ss"), [JSON.stringify("5px")]);
  t.is(at("nowhere"), null);
});

test("classifyLegacy follows a $ref to a setUuid instead of calling it unresolved", (t) => {
  const mk = (ref) => [
    {
      uuid: "d",
      legacyKey: "old",
      scope: { options: { scale: "desktop" } },
      $ref: ref,
      lifecycle: { deprecatedIn: "1", replacedBy: "r" },
    },
    {
      uuid: "r",
      name: { property: "p" },
      value: "4px",
      scope: { options: { scale: "desktop" } },
    },
    {
      uuid: "s1",
      setUuid: "ss",
      scope: { options: { scale: "desktop" } },
      value: "4px",
    },
  ];
  const entries = [{ legacyKey: "old", uuid: "d", deprecated: true }];
  const run = (ref) =>
    classifyLegacy(["old"], entries, new Map(mk(ref).map((x) => [x.uuid, x])));
  t.is(run("ss").sameValueRename, 1);
  t.is(run("ss").unresolved, 0);
  t.is(run("gone").unresolved, 1);
});

test("classifyLegacy compares a scale-less legacy record per scale", (t) => {
  const d = { desktop: "24px", mobile: "28px" };
  const build = (replacement) => [
    {
      uuid: "d",
      legacyKey: "old",
      $ref: "ss",
      lifecycle: { deprecatedIn: "1", replacedBy: "r" },
    },
    { uuid: "r", name: { property: "p" }, $ref: "tc" },
    ...["desktop", "mobile"].map((sc) => ({
      uuid: `s-${sc}`,
      setUuid: "ss",
      scope: { options: { scale: sc } },
      value: d[sc],
    })),
    ...["desktop", "mobile"].map((sc) => ({
      uuid: `t-${sc}`,
      conceptId: "tc",
      name: { property: "p" },
      scope: { options: { scale: sc } },
      value: replacement[sc],
    })),
  ];
  const entries = [{ legacyKey: "old", uuid: "d", deprecated: true }];
  const run = (replacement) =>
    classifyLegacy(
      ["old"],
      entries,
      new Map(build(replacement).map((x) => [x.uuid, x])),
    );
  t.is(run(d).sameValueRename, 1);
  t.is(run(d).valueChanging, 0);
  t.is(run({ desktop: "24px", mobile: "30px" }).valueChanging, 1);
});
