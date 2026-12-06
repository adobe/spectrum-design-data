// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "ava";
import { compactReport, toLine } from "../lib/history.mjs";
import { buildReport, renderMarkdown } from "../lib/report.mjs";
import {
  classifyPlatform,
  liveNameIndex,
  loadUsage,
  MAX_USAGE_BYTES,
  parseUsage,
  shippedFromUsage,
} from "../lib/shipped.mjs";
import { validateHistoryText } from "../lib/validate-history.mjs";
import {
  foundation,
  input,
  inputWithAndroid,
  legacyEntries,
  platforms,
  usages,
} from "./fixture.js";

const golden = join(
  dirname(fileURLToPath(import.meta.url)),
  "golden-android.txt",
);

const raw = (extra = {}) => ({
  schemaVersion: 1,
  source: {
    repo: "r/x",
    ref: "v1",
    sha: "abc",
    kind: "release",
    date: "2026-01-01",
  },
  names: ["b", "a", "b"],
  ...extra,
});

test("parseUsage keeps the source, sorts and dedupes names, and reads references", (t) => {
  const u = parseUsage(
    "p",
    raw({ referenced: { tokenCalls: ["z", "y"], cssVars: ["y"] } }),
  );
  t.deepEqual(u.names, ["a", "b"]);
  t.is(u.source.sha, "abc");
  t.is(u.source.date, "2026-01-01");
  t.deepEqual(u.referenced, { tokenNames: ["y", "z"], varNames: ["y"] });
  t.is(parseUsage("p", raw()).referenced, null);
});

test("parseUsage refuses a shape it does not know, naming the platform", (t) => {
  const bad = (json, re) =>
    t.throws(() => parseUsage("p", json), { message: re });
  bad(null, /platforms\/p\/usage.json: not a JSON object/);
  bad([], /not a JSON object/);
  bad(raw({ schemaVersion: 2 }), /schemaVersion 2 is not 1/);
  bad(raw({ schemaVersion: undefined }), /schemaVersion/);
  bad(raw({ source: undefined }), /source is not an object/);
  bad(raw({ source: { repo: "r", ref: "v1" } }), /source.sha is missing/);
  bad(raw({ names: "a" }), /names is not an array of strings/);
  bad(raw({ names: ["a", 1] }), /names is not an array of strings/);
  bad(raw({ referenced: {} }), /referenced needs tokenCalls and cssVars/);
  bad(
    raw({ referenced: { tokenCalls: [1], cssVars: [] } }),
    /referenced needs/,
  );
});

test("shippedFromUsage ships live records by legacy name and classifies every name once", (t) => {
  const entries = [
    ...legacyEntries,
    {
      legacyKey: "rel-only",
      uuid: "f1",
      source: "relationship",
      deprecated: false,
    },
  ];
  const s = shippedFromUsage(foundation, entries, [
    "rel-only", // a relationship entry on a live uuid is not a token name
    "n-f1", // live
    "n-f3", // live
    "gone-1", // only a deprecated entry
    "old-same", // only a deprecated entry (no source field)
    "n-f5", // wireframe: not live, not deprecated
    "new-same", // a non-token entry
    "own-x", // in no foundation record
  ]);
  t.deepEqual([...s.shipped].sort(), ["f1", "f3"]);
  t.is(s.shippedLive, 2);
  t.is(s.shippedShare, 50);
  t.deepEqual(s.names, {
    defined: 8,
    live: 2,
    deprecatedOnly: 2,
    otherEntries: 3,
    notInFoundation: 1,
  });
});

test("one name ships every live record that carries it, and a deprecated record is never shipped", (t) => {
  const entries = [
    ...legacyEntries,
    { legacyKey: "n-f1", uuid: "f2", source: "token", deprecated: false },
    { legacyKey: "n-f1", uuid: "f6", source: "token", deprecated: false },
  ];
  const s = shippedFromUsage(foundation, entries, ["n-f1"]);
  t.deepEqual([...s.shipped].sort(), ["f1", "f2"]);
  t.is(s.names.live, 1);
  const { byName, live } = liveNameIndex(foundation, entries);
  t.is(live.size, 4);
  t.false(byName.get("n-f1").has("f6"));
});

test("shipped comes from usage.json names, and the manifest-applied share is kept for comparison", (t) => {
  const r = buildReport(input);
  const ios = r.platforms.ios;
  t.is(ios.metrics.shippedLive, 3);
  t.is(ios.metrics.shippedShare, 75);
  t.is(ios.metrics.manifestShippedLive, 2);
  t.is(ios.metrics.manifestShippedShare, 50);
  t.is(ios.shippedSource.kind, "usage.json");
  t.is(ios.shippedSource.ref, "2.0.0");
  t.is(ios.shippedSource.sha, usages.ios.source.sha);
  t.is(ios.shippedSource.releaseKind, "release");
  t.is(ios.shippedSource.date, "2026-01-02");
  t.deepEqual(ios.shippedNames, {
    defined: 3,
    live: 3,
    deprecatedOnly: 0,
    otherEntries: 0,
    notInFoundation: 0,
  });
  t.deepEqual(r.platforms["web-components"].shippedNames, {
    defined: 6,
    live: 3,
    deprecatedOnly: 1,
    otherEntries: 1,
    notInFoundation: 1,
  });
});

test("a platform without usage.json falls back to its manifest records", (t) => {
  const rs = buildReport(input).platforms["react-spectrum"];
  t.deepEqual(rs.shippedSource, { kind: "manifest" });
  t.is(rs.shippedNames, null);
  t.is(rs.metrics.shippedLive, 2);
  t.false("manifestShippedLive" in rs.metrics);
  t.is(rs.usedSource, null);
  t.is(rs.used, "not measured");
});

test("usage.json names drive the overlap and the rollups", (t) => {
  const r = buildReport(input);
  // ios now ships f2, so f1 and f2 are shared by all three.
  t.is(r.pairwise.sharedByAll, 2);
  const only = (names) =>
    buildReport({
      ...input,
      platforms: {
        ...platforms,
        ios: { ...platforms.ios, usage: { ...usages.ios, names } },
      },
    });
  t.is(only(["n-f4"]).pairwise.sharedByAll, 0);
  t.is(only(["n-f4"]).platforms.ios.metrics.shippedLive, 1);
  t.is(r.platformLevel.groups.mobile.perMember[0].shipped, 3);
});

test("overridden live counts only records the platform ships", (t) => {
  const wc = (names) =>
    buildReport({
      ...input,
      platforms: {
        ...platforms,
        "web-components": {
          ...platforms["web-components"],
          usage: { ...usages["web-components"], names },
        },
      },
    }).platforms["web-components"].metrics;
  t.is(wc(["n-f1", "n-f3"]).overriddenLive, 1);
  t.is(wc(["n-f1"]).overriddenLive, 0);
  t.is(wc(["n-f1"]).overridden, 1);
});

test("used is measured only from references in usage.json", (t) => {
  const r = buildReport(input).platforms;
  t.is(r["web-components"].used.liveRecordsUsed, 3);
  t.is(r["web-components"].used.liveRecordsUsedShare, 75);
  t.is(r["web-components"].usedSource.kind, "usage.json");
  t.is(r["web-components"].usedSource.ref, "gen2-1.0.0");
  t.is(r.ios.used, "not measured");
  t.is(r.ios.usedSource, null);
  const noRefs = buildReport({
    ...input,
    platforms: {
      ...platforms,
      "web-components": {
        ...platforms["web-components"],
        usage: { ...usages["web-components"], referenced: null },
      },
    },
  }).platforms["web-components"];
  t.is(noRefs.used, "not measured");
  t.is(noRefs.usedSource, null);
});

test("a platform with only a usage.json (android) reports shipped and leaves manifest figures n/a", (t) => {
  const r = buildReport(inputWithAndroid);
  const a = r.platforms.android;
  t.is(a.metrics.shippedLive, 2);
  t.is(a.metrics.shippedShare, 50);
  t.is(a.metrics.applied, null);
  t.is(a.metrics.foundationExcluded, null);
  t.is(a.metrics.overridden, null);
  t.is(a.metrics.overriddenLive, null);
  t.is(a.metrics.extension, null);
  t.is(a.metrics.wireframeApplied, null);
  t.false("manifestShippedLive" in a.metrics);
  t.is(a.valueDifferences.names, null);
  t.is(a.valueDifferences.compared, null);
  t.is(a.asOf.foundationPin, "not recorded");
  t.is(a.staleManifest, null);
  t.is(a.recordsUnstable, null);
  t.is(a.keptLegacyNames, "not computed");
  t.deepEqual(a.shippedNames, {
    defined: 3,
    live: 2,
    deprecatedOnly: 0,
    otherEntries: 0,
    notInFoundation: 1,
  });
  t.true(r.notes.some((n) => n.startsWith("No manifest (android)")));
  t.false(buildReport(input).notes.some((n) => n.startsWith("No manifest")));
  t.true(r.notes.some((n) => n.includes("left out of the pairwise overlap")));
});

test("a platform with no manifest never enters the overlap or the group rollups", (t) => {
  const base = buildReport(input);
  const r = buildReport(inputWithAndroid);
  t.deepEqual(r.pairwise, base.pairwise);
  t.deepEqual(r.platformLevel, base.platformLevel);
  t.deepEqual(r.platformLevel.groups.mobile.members, ["ios"]);
  t.deepEqual(r.platformLevel.groups.mobile.missing, ["android"]);
  t.false(r.pairwise.pairs.some((p) => p.a === "android" || p.b === "android"));
  // Even when android ships the one record nothing else ships, "shared by none" is unchanged.
  const wide = buildReport({
    ...inputWithAndroid,
    platforms: {
      ...inputWithAndroid.platforms,
      android: {
        usage: { ...usages.android, names: ["n-f1", "n-f2", "n-f3", "n-f4"] },
      },
    },
  });
  t.is(wide.pairwise.sharedByNone, base.pairwise.sharedByNone);
  t.is(wide.pairwise.sharedByAll, base.pairwise.sharedByAll);
  t.is(wide.platforms.android.metrics.shippedShare, 100);
});

const oldLine = (date, used) => {
  const e = compactReport(buildReport(input));
  e.asOf = { ...e.asOf, date };
  e.snapshot = date;
  for (const p of Object.values(e.platforms)) {
    delete p.shippedSource;
    delete p.shippedNames;
    delete p.usedSource;
  }
  e.platforms["web-components"].used = used;
  return e;
};
const newLine = (date) => {
  const e = compactReport(buildReport(input));
  e.asOf = { ...e.asOf, date };
  e.snapshot = date;
  return e;
};

test("the not-comparable note appears only while the newest history line used the earlier method", (t) => {
  const note = (history) =>
    buildReport({ ...input, history }).notes.filter((n) =>
      n.includes("not a drop"),
    );
  const old = oldLine("2026-12-05", { liveRecords: 864, share: 47.4 });
  const [one] = note([old]);
  t.regex(one, /history line of 2026-12-05 measured web-components used/);
  t.regex(one, /\(864 records \/ 47.4%\)/);
  t.deepEqual(note([old, newLine("2027-01-05")]), []);
  t.is(note([newLine("2027-01-05"), old]).length, 0);
  t.deepEqual(note([]), []);
  t.deepEqual(note(undefined), []);
  t.deepEqual(note([oldLine("2026-12-05", "not measured")]), []);
  t.is(
    note([oldLine("2026-11-01", { liveRecords: 1, share: 2 })])[0].includes(
      "1 records",
    ),
    true,
  );
});

test("a platform with neither records nor usage is refused", (t) => {
  t.throws(
    () =>
      buildReport({
        ...input,
        platforms: { ...platforms, android: {} },
      }),
    { message: /android: needs manifest records or a usage.json/ },
  );
});

test("markdown shows the source, the comparison and n/a for a platform without a manifest", (t) => {
  const md = renderMarkdown(buildReport(inputWithAndroid));
  t.regex(
    md,
    /- android: foundation pin not recorded; source ref not recorded; shipped from usage.json v1.0.0 \(012345678, 2026-01-02\)/,
  );
  t.regex(
    md,
    /- react-spectrum: .*shipped from manifest-applied records \(no usage.json\)/,
  );
  t.regex(md, /\| Manifest status \| no manifest \| stale manifest/);
  t.regex(md, /\| Applied token records \| n\/a \|/);
  t.regex(
    md,
    /\| Manifest-applied share \(comparison\) \| n\/a \| 50% \(2\) \|/,
  );
  t.regex(
    md,
    /\| Names the package defines \| 3 \| 3 \| n\/a \(no usage.json\) \| 6 \|/,
  );
  t.regex(
    md,
    /Defined names that are deprecated-only in the foundation \| 0 \| 0 \| n\/a \(no usage.json\) \| 1 \|/,
  );
  t.regex(md, /not measured \(no component-code references recorded\)/);
  t.regex(md, /\*\*android\*\*: n\/a \(no manifest\)/);
  t.regex(md, /### Used \(web-components\)/);
  t.notRegex(md, /### Used \(ios\)/);
  t.notRegex(md, /null/);
});

test("the android report matches its golden file and reruns byte-identical", (t) => {
  const md = renderMarkdown(buildReport(inputWithAndroid));
  t.is(md, renderMarkdown(buildReport(inputWithAndroid)));
  t.is(
    JSON.stringify(buildReport(inputWithAndroid)),
    JSON.stringify(buildReport(inputWithAndroid)),
  );
  if (process.env.UPDATE_GOLDEN) writeFileSync(golden, md);
  t.is(md, readFileSync(golden, "utf8"));
});

test("the report carries no absolute path", (t) => {
  const json = JSON.stringify(buildReport(inputWithAndroid));
  t.notRegex(json, /\/Users\/|\/home\/|\/var\/|[A-Z]:\\/);
});

test("the history line records the source and validates with a platform that has no manifest", (t) => {
  const e = compactReport(buildReport(inputWithAndroid));
  const a = e.platforms.android;
  t.is(a.shipped.live, 2);
  t.is(a.shipped.unchanged, null);
  t.is(a.shipped.overridden, null);
  t.is(a.shipped.platformOnly, null);
  t.is(a.wireframeApplied, null);
  t.is(a.shippedSource.kind, "usage.json");
  t.is(a.usedSource, null);
  t.is(a.shippedNames.defined, 3);
  t.is(e.platforms.ios.shipped.manifestLive, 2);
  t.is(e.platforms.ios.shipped.manifestShare, 50);
  t.false("manifestLive" in e.platforms.android.shipped);
  t.is(e.platforms["web-components"].usedSource.ref, "gen2-1.0.0");
  t.deepEqual(validateHistoryText(`${toLine(e)}\n`), []);
});

test("a report written before usage.json was the source still compacts", (t) => {
  const r = JSON.parse(JSON.stringify(buildReport(input)));
  for (const p of Object.values(r.platforms)) {
    delete p.shippedSource;
    delete p.shippedNames;
    delete p.usedSource;
    delete p.metrics.overriddenLive;
    delete p.metrics.manifestShippedLive;
    delete p.metrics.manifestShippedShare;
  }
  const e = compactReport(r);
  t.false("shippedSource" in e.platforms.ios);
  t.is(e.platforms["web-components"].shipped.overridden, 1);
  t.deepEqual(validateHistoryText(`${toLine(e)}\n`), []);
});

const withRoot = (files, fn) => {
  const root = mkdtempSync(join(tmpdir(), "shipped-"));
  try {
    for (const [rel, text] of Object.entries(files)) {
      mkdirSync(dirname(join(root, rel)), { recursive: true });
      writeFileSync(join(root, rel), text);
    }
    return fn(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
};

test("loadUsage: absent is null, present is parsed, a stale shape or bad JSON is an error", (t) => {
  withRoot(
    {
      "platforms/ok/usage.json": JSON.stringify(raw()),
      "platforms/old/usage.json": JSON.stringify(raw({ schemaVersion: 0 })),
      "platforms/broken/usage.json": "{ nope",
      "platforms/none/README.md": "x",
    },
    (root) => {
      t.is(loadUsage(root, "none"), null);
      t.is(loadUsage(root, "missing"), null);
      t.deepEqual(loadUsage(root, "ok").names, ["a", "b"]);
      t.throws(() => loadUsage(root, "old"), {
        message: /platforms\/old\/usage.json: schemaVersion 0 is not 1/,
      });
      t.throws(() => loadUsage(root, "broken"), {
        message: /platforms\/broken\/usage.json: not valid JSON/,
      });
    },
  );
});

test("classifyPlatform: a configured manifest is full, a usage.json alone is usage-only, else skipped with the reason", (t) => {
  const u = parseUsage("p", raw());
  t.deepEqual(
    classifyPlatform({ hasManifest: true, configured: true, usage: null }),
    { mode: "full" },
  );
  t.deepEqual(
    classifyPlatform({ hasManifest: true, configured: true, usage: u }),
    { mode: "full" },
  );
  t.deepEqual(
    classifyPlatform({ hasManifest: false, configured: false, usage: u }),
    { mode: "usage-only", manifest: "missing" },
  );
  t.deepEqual(
    classifyPlatform({ hasManifest: true, configured: false, usage: u }),
    { mode: "usage-only", manifest: "not-configured" },
  );
  t.deepEqual(
    classifyPlatform({ hasManifest: false, configured: false, usage: null }),
    { mode: "skipped", reason: "no manifest, no usage.json" },
  );
  t.deepEqual(
    classifyPlatform({ hasManifest: true, configured: false, usage: null }),
    { mode: "skipped", reason: "no .design-data.toml entry, no usage.json" },
  );
});

test("parseUsage names the missing source field and checks its type, date and kind", (t) => {
  const src = (over) => raw({ source: { ...raw().source, ...over } });
  const bad = (json, re) =>
    t.throws(() => parseUsage("p", json), { message: re });
  for (const k of ["repo", "ref", "sha"]) {
    bad(src({ [k]: undefined }), new RegExp(`source\\.${k} is missing`));
    bad(
      src({ [k]: "" }),
      new RegExp(`source\\.${k} is missing or not a non-empty string`),
    );
    bad(src({ [k]: 7 }), new RegExp(`source\\.${k}`));
  }
  bad(raw({ source: "x" }), /source is not an object/);
  bad(raw({ source: [] }), /source is not an object/);
  bad(raw({ source: null }), /source is not an object/);
  bad(src({ date: {} }), /source.date is not a YYYY-MM-DD string/);
  bad(src({ date: "2026-1-1" }), /source.date/);
  bad(src({ date: 20260101 }), /source.date/);
  bad(src({ kind: "beta" }), /source.kind is not one of release, next/);
  t.is(
    parseUsage("p", src({ kind: "next", date: "2026-02-03" })).source.kind,
    "next",
  );
  t.is(
    parseUsage("p", src({ kind: undefined, date: undefined })).source.date,
    null,
  );
});

test("parseUsage dedupes and sorts referenced names", (t) => {
  const u = parseUsage(
    "p",
    raw({
      referenced: { tokenCalls: ["b", "a", "b"], cssVars: ["d", "c", "d"] },
    }),
  );
  t.deepEqual(u.referenced, { tokenNames: ["a", "b"], varNames: ["c", "d"] });
});

test("a live record with a deprecated legacy alias: the alias ships nothing", (t) => {
  const entries = [
    ...legacyEntries,
    { legacyKey: "n-f1-old", uuid: "f1", source: "token", deprecated: true },
  ];
  const { byName } = liveNameIndex(foundation, entries);
  t.false(byName.has("n-f1-old"));
  const s = shippedFromUsage(foundation, entries, ["n-f1-old"]);
  t.is(s.shippedLive, 0);
  t.deepEqual(s.names, {
    defined: 1,
    live: 0,
    deprecatedOnly: 1,
    otherEntries: 0,
    notInFoundation: 0,
  });
});

test("loadUsage refuses a symlink, a dangling symlink, a non-file, an oversize file and an unreadable path, naming the file", (t) => {
  withRoot(
    {
      "platforms/real/usage.json": JSON.stringify(raw()),
      "platforms/file": "x",
    },
    (root) => {
      const d = (id) => join(root, "platforms", id);
      mkdirSync(d("link"), { recursive: true });
      symlinkSync(join(d("real"), "usage.json"), join(d("link"), "usage.json"));
      mkdirSync(d("dangling"), { recursive: true });
      symlinkSync(
        join(root, "nowhere.json"),
        join(d("dangling"), "usage.json"),
      );
      mkdirSync(join(d("dir"), "usage.json"), { recursive: true });
      mkdirSync(d("big"), { recursive: true });
      writeFileSync(
        join(d("big"), "usage.json"),
        Buffer.alloc(MAX_USAGE_BYTES + 1, 32),
      );
      const err = (id, re) =>
        t.throws(() => loadUsage(root, id), { message: re });
      err("link", /platforms\/link\/usage.json: is a symlink/);
      err("dangling", /platforms\/dangling\/usage.json: is a symlink/);
      err("dir", /platforms\/dir\/usage.json: is not a regular file/);
      err("big", /platforms\/big\/usage.json: is larger than 10485760 bytes/);
      err("file", /platforms\/file\/usage.json: cannot be read \(ENOTDIR\)/);
      t.is(loadUsage(root, "absent"), null);
      t.deepEqual(loadUsage(root, "real").names, ["a", "b"]);
      writeFileSync(
        join(d("big"), "usage.json"),
        Buffer.alloc(MAX_USAGE_BYTES, 32),
      );
      t.throws(() => loadUsage(root, "big"), { message: /not valid JSON/ });
    },
  );
});

test("classifyPlatform says why a platform is usage-only", (t) => {
  const u = parseUsage("p", raw());
  t.is(
    classifyPlatform({ hasManifest: false, configured: false, usage: u })
      .manifest,
    "missing",
  );
  t.is(
    classifyPlatform({ hasManifest: true, configured: false, usage: u })
      .manifest,
    "not-configured",
  );
});

test("a manifest not in .design-data.toml is reported as usage-only, not silently", (t) => {
  const r = buildReport({
    ...input,
    platforms: {
      ...platforms,
      android: { usage: usages.android, manifestState: "not-configured" },
    },
  });
  t.true(
    r.notes.some((n) =>
      n.startsWith("Manifest not in .design-data.toml (android)"),
    ),
  );
  t.false(r.notes.some((n) => n.startsWith("No manifest")));
  const both = buildReport({
    ...input,
    platforms: {
      ...platforms,
      android: { usage: usages.android, manifestState: "not-configured" },
      extra: { usage: usages.android, manifestState: "missing" },
    },
  });
  t.true(both.notes.some((n) => n.startsWith("No manifest (extra)")));
  t.true(
    both.notes.some((n) =>
      n.startsWith("Manifest not in .design-data.toml (android)"),
    ),
  );
});

test("a platform with no usage.json is labelled manifest-derived, not 'names the package defines'", (t) => {
  const md = renderMarkdown(buildReport(input));
  t.regex(md, /\*\*50%\*\* \(2\) \(manifest-applied, no usage.json\)/);
  t.regex(
    md,
    /\| Names the package defines \| 3 \| n\/a \(no usage.json\) \| 6 \|/,
  );
  t.regex(
    md,
    /\*\*Shipped: share of live foundation\*\* \(names the package defines in usage.json; manifest-applied where marked\)/,
  );
  t.notRegex(md, /\*\*75%\*\* \(3\) \(manifest-applied/);
  t.notRegex(md, /Defined names[^\n]*not recorded/);
});

test("the history schema bounds every new field", (t) => {
  const e = compactReport(buildReport(inputWithAndroid));
  const fails = (edit) => {
    const c = JSON.parse(JSON.stringify(e));
    edit(c);
    return validateHistoryText(`${toLine(c)}\n`).length > 0;
  };
  const ios = (c) => c.platforms.ios;
  const wc = (c) => c.platforms["web-components"];
  t.deepEqual(validateHistoryText(`${toLine(e)}\n`), []);
  t.true(fails((c) => (ios(c).shipped.manifestLive = -1)));
  t.true(fails((c) => (ios(c).shipped.manifestLive = 1.5)));
  t.true(fails((c) => (ios(c).shipped.manifestShare = 100.1)));
  t.true(fails((c) => (ios(c).shipped.manifestShare = -1)));
  t.true(fails((c) => delete ios(c).shippedSource.kind));
  t.true(fails((c) => (ios(c).shippedSource.kind = "other")));
  t.true(fails((c) => (ios(c).shippedSource.repo = "")));
  t.true(fails((c) => (ios(c).shippedSource.ref = 3)));
  t.true(fails((c) => (ios(c).shippedSource.sha = "")));
  t.true(fails((c) => (ios(c).shippedSource.date = "June")));
  t.true(fails((c) => delete wc(c).usedSource.kind));
  t.true(fails((c) => (wc(c).usedSource.sha = "")));
  t.true(fails((c) => (wc(c).usedSource = "x")));
  t.true(fails((c) => (ios(c).shippedNames.live = -1)));
  t.true(fails((c) => (ios(c).shippedNames.defined = "3")));
  t.true(fails((c) => delete ios(c).shippedNames.notInFoundation));
  t.true(fails((c) => (ios(c).shippedNames = [])));
  t.false(fails((c) => (ios(c).shippedNames = null)));
  t.false(fails((c) => (wc(c).usedSource = null)));
});
