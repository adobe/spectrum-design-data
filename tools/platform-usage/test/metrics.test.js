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
  groupRollups,
  recordMetrics,
  valueDiffs,
} from "../lib/metrics.mjs";
import { legacyNamesFromReadme, sourceRefFromReadme } from "../lib/readme.mjs";
import { buildReport } from "../lib/report.mjs";
import {
  byUuid,
  foundation,
  foundationDtcg,
  input,
  legacyEntries,
  platforms,
} from "./fixture.js";

test("recordMetrics counts shipped share over live non-wireframe records", (t) => {
  const m = recordMetrics(foundation, platforms["web-components"].records);
  t.is(m.liveFoundation, 4);
  t.is(m.shippedLive, 3);
  t.is(m.shippedShare, 75);
  t.is(m.overridden, 1);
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
  t.is(r.pairwise.sharedByAll, 1);
  t.is(r.pairwise.sharedByNone, 0);
  t.is(r.platforms.ios.keptLegacyNames, "not computed");
  t.is(r.platforms["react-spectrum"].used, "not measured");
  t.is(r.platforms["web-components"].used.liveRecordsUsed, 2);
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

test("a platform with unstable CLI output reports no value differences", (t) => {
  const r = buildReport({
    ...input,
    platforms: { ...platforms, ios: { ...platforms.ios, dtcgUnstable: true } },
  });
  t.true(r.platforms.ios.valueDifferences.unstable);
  t.is(r.platforms["web-components"].valueDifferences.names, 1);
  t.true(r.notes.some((n) => n.includes("not stable")));
});
