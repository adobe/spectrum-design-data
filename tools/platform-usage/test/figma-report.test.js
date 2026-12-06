// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import test from "ava";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { compactReport } from "../lib/history.mjs";
import { buildReport, renderMarkdown } from "../lib/report.mjs";
import { diffArgs, loadFigma, summarize, tally } from "../lib/figma-report.mjs";
import { input } from "./fixture.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

const file = (id, rule = "codesyntax-web") => ({
  schemaVersion: 1,
  platform: id,
  fileName: `S2 / ${id}`,
  fileKey: `key-${id}`,
  version: "42",
  lastModified: "2026-12-03T00:00:00.000Z",
  rule,
});
const snapshot = () => ({ variableCollections: {}, variables: {} });
const entry = (name, cls) => ({
  name,
  legacy_key: name.toLowerCase(),
  class: cls,
});
const diff = (spec) => {
  const entries = Object.entries(spec).flatMap(([cls, n]) =>
    Array.from({ length: n }, (_, i) => entry(`${cls}/${i}`, cls)),
  );
  const c = (k) => spec[k] ?? 0;
  return {
    entries,
    counts: {
      matched: c("match"),
      value_mismatch: c("value-mismatch"),
      figma_only: c("figma-only"),
      design_data_only: c("design-data-only"),
      renamed: 0,
      skipped_uncovered: 0,
      multi_mode_mismatch: c("multi-mode-mismatch"),
    },
  };
};

const tree = (ids, { omit = [] } = {}) => {
  const root = mkdtempSync(join(tmpdir(), "figma-report-"));
  mkdirSync(join(root, "platforms/figma"), { recursive: true });
  for (const id of ids) {
    const rule = id === "web" ? "strip-first-segment" : "codesyntax-web";
    if (!omit.includes("snapshot")) {
      writeFileSync(
        join(root, `platforms/figma/${id}.snapshot.json`),
        JSON.stringify(snapshot()),
      );
    }
    if (!omit.includes("figma")) {
      writeFileSync(
        join(root, `platforms/figma/${id}.figma.json`),
        JSON.stringify(file(id, rule)),
      );
    }
  }
  return root;
};

const SPEC = {
  match: 5,
  "value-mismatch": 2,
  "multi-mode-mismatch": 3,
  "figma-only": 4,
  "design-data-only": 1,
};

test("each Figma file gets exactly its own flags", (t) => {
  t.deepEqual(diffArgs("ios", "codesyntax-web"), [
    "figma",
    "diff",
    "--snapshot",
    "platforms/figma/ios.snapshot.json",
    "--name-rule",
    "codesyntax-web",
    "--manifest",
    "platforms/ios/manifest.json",
    "--mode-map",
    "ios",
    "--contrast",
    "regular",
    "--format",
    "json",
  ]);
  t.deepEqual(diffArgs("android", "codesyntax-web"), [
    "figma",
    "diff",
    "--snapshot",
    "platforms/figma/android.snapshot.json",
    "--name-rule",
    "codesyntax-web",
    "--mode-map",
    "android",
    "--contrast",
    "regular",
    "--format",
    "json",
  ]);
  t.deepEqual(diffArgs("web", "strip-first-segment"), [
    "figma",
    "diff",
    "--snapshot",
    "platforms/figma/web.snapshot.json",
    "--format",
    "json",
  ]);
  t.throws(() => diffArgs("desktop", "codesyntax-web"), {
    message: /no figma diff flags for desktop/,
  });
});

test("the loader runs the CLI once per snapshot present, twice with the stability check", (t) => {
  const root = tree(["web", "ios"]);
  const calls = [];
  const exec = (args) => {
    calls.push(args);
    return JSON.stringify(diff(SPEC));
  };
  const out = loadFigma({ root, exec, check: true });
  t.deepEqual(Object.keys(out), ["ios", "web"]);
  t.is(calls.length, 4);
  t.is(calls[0].includes("--manifest"), true);
  t.is(calls[2].includes("platforms/figma/web.snapshot.json"), true);
  t.deepEqual(out.web, {
    fileName: "S2 / web",
    fileKey: "key-web",
    version: "42",
    lastModified: "2026-12-03T00:00:00.000Z",
    counts: {
      matched: 5,
      valueMismatch: 2,
      multiModeMismatch: 3,
      figmaOnly: 4,
      designDataOnly: 1,
    },
    compared: 10,
    matchedShare: 50,
    unstableNames: 0,
  });
  calls.length = 0;
  const single = loadFigma({ root, exec, check: false });
  t.is(calls.length, 2);
  t.is(single.web.unstableNames, null);
  rmSync(root, { recursive: true });
});

test("a platform without a snapshot is left out; none at all gives null", (t) => {
  const root = tree(["ios"]);
  t.deepEqual(
    Object.keys(loadFigma({ root, exec: () => JSON.stringify(diff(SPEC)) })),
    ["ios"],
  );
  const none = tree([]);
  t.is(
    loadFigma({
      root: none,
      exec: () => {
        throw new Error("must not run");
      },
    }),
    null,
  );
  rmSync(root, { recursive: true });
  rmSync(none, { recursive: true });
});

test("a snapshot without its figma.json fails naming that file", (t) => {
  const root = tree(["ios"], { omit: ["figma"] });
  const e = t.throws(() => loadFigma({ root, exec: () => "{}" }));
  t.regex(e.message, /platforms\/figma\/ios\.figma\.json: missing/);
  rmSync(root, { recursive: true });
});

test("malformed snapshots fail loudly naming platforms/figma/<id>.snapshot.json", (t) => {
  const bad = {
    "not json": "{nope",
    "an array": "[]",
    "no variables": JSON.stringify({ variableCollections: {} }),
    "no collections": JSON.stringify({ variables: {} }),
    "variables an array": JSON.stringify({
      variableCollections: {},
      variables: [],
    }),
    null: "null",
  };
  for (const [why, text] of Object.entries(bad)) {
    const root = tree(["android"]);
    writeFileSync(join(root, "platforms/figma/android.snapshot.json"), text);
    const e = t.throws(
      () => loadFigma({ root, exec: () => JSON.stringify(diff(SPEC)) }),
      undefined,
      why,
    );
    t.regex(e.message, /^platforms\/figma\/android\.snapshot\.json: /, why);
    rmSync(root, { recursive: true });
  }
});

test("a symlinked or oversized snapshot is refused", (t) => {
  const root = tree(["ios"]);
  const p = join(root, "platforms/figma/ios.snapshot.json");
  rmSync(p);
  symlinkSync(join(root, "platforms/figma/ios.figma.json"), p);
  t.regex(
    t.throws(() => loadFigma({ root, exec: () => "{}" })).message,
    /ios\.snapshot\.json: is a symlink/,
  );
  rmSync(root, { recursive: true });
});

test("a malformed figma.json fails naming it", (t) => {
  for (const [why, mutate] of Object.entries({
    "no fileName": (f) => delete f.fileName,
    "numeric version": (f) => (f.version = 7),
    "no lastModified": (f) => delete f.lastModified,
    "unknown rule": (f) => (f.rule = "nope"),
  })) {
    const root = tree(["ios"]);
    const f = file("ios");
    mutate(f);
    writeFileSync(
      join(root, "platforms/figma/ios.figma.json"),
      JSON.stringify(f),
    );
    t.regex(
      t.throws(() => loadFigma({ root, exec: () => "{}" }), undefined, why)
        .message,
      /^platforms\/figma\/ios\.figma\.json: /,
      why,
    );
    rmSync(root, { recursive: true });
  }
});

test("a missing or failing CLI and unusable output fail naming the snapshot", (t) => {
  const root = tree(["ios"]);
  const named = /^platforms\/figma\/ios\.snapshot\.json: /;
  t.regex(
    t.throws(() =>
      loadFigma({
        root,
        exec: () => {
          throw new Error("design-data figma diff failed: ENOENT");
        },
      }),
    ).message,
    named,
  );
  for (const out of [
    "not json",
    "{}",
    JSON.stringify({ entries: [{ class: "other" }], counts: {} }),
    JSON.stringify({ entries: [null], counts: {} }),
    JSON.stringify({
      ...diff(SPEC),
      counts: { ...diff(SPEC).counts, matched: 99 },
    }),
  ]) {
    t.regex(
      t.throws(() => loadFigma({ root, exec: () => out })).message,
      named,
      out,
    );
  }
  rmSync(root, { recursive: true });
});

test("entries that differ between two runs are left out and counted", (t) => {
  const a = diff(SPEC);
  const b = diff(SPEC);
  b.entries[0] = { ...b.entries[0], class: "value-mismatch" };
  b.counts.matched--;
  b.counts.value_mismatch++;
  const r = tally("ios", a, b);
  t.is(r.unstableNames, 1);
  t.is(r.counts.matched, 4);
  t.is(r.counts.valueMismatch, 2);
  const c = diff(SPEC);
  c.entries.push(entry("extra", "figma-only"));
  c.counts.figma_only++;
  const r2 = tally("ios", a, c);
  t.is(r2.unstableNames, 1);
  t.is(r2.counts.figmaOnly, 4);
});

test("tally counts each class separately and the share is matched over compared", (t) => {
  const { counts } = tally("ios", diff(SPEC));
  t.deepEqual(counts, {
    matched: 5,
    valueMismatch: 2,
    multiModeMismatch: 3,
    figmaOnly: 4,
    designDataOnly: 1,
  });
  const s = summarize(file("ios"), counts);
  t.is(s.compared, 10);
  t.is(s.matchedShare, 50);
  t.is(
    summarize(file("ios"), {
      ...counts,
      matched: 0,
      valueMismatch: 0,
      multiModeMismatch: 0,
    }).matchedShare,
    0,
  );
});

test("the Markdown section names each file, counts and meaning, and is absent without data", (t) => {
  const md = renderMarkdown(buildReport(input));
  t.regex(md, /## Figma alignment \(report only\)/);
  t.regex(md, /S2 \/ Web \(webKey\)/);
  t.regex(md, /not a gate|nothing gates on it/);
  t.regex(md, /Figma only: a Figma variable with no design-data token/);
  const plain = renderMarkdown(buildReport({ ...input, figma: null }));
  t.notRegex(plain, /Figma alignment/);
  t.deepEqual(
    JSON.parse(JSON.stringify(buildReport({ ...input, figma: null }))).figma,
    undefined,
  );
  t.is(renderMarkdown(buildReport(input)), md);
  t.false(md.includes(ROOT));
});

test("history compaction carries the counts of every Figma file", (t) => {
  const e = compactReport(buildReport(input));
  t.is(e.figma.ios.multiModeMismatch, 10);
  t.is(e.figma.web.designDataOnly, 4);
});

const cliPath = [
  process.env.DESIGN_DATA_CLI,
  join(ROOT, "sdk/target/release/design-data"),
  join(ROOT, "sdk/target/debug/design-data"),
].find((p) => p && existsSync(p));
const cliTest = cliPath ? test : test.skip;

cliTest(
  "the committed snapshots reproduce the pinned Figma numbers through the real CLI",
  (t) => {
    const exec = (args) =>
      execFileSync(cliPath, args, { cwd: ROOT, maxBuffer: 1 << 30 });
    const out = loadFigma({ root: ROOT, exec, check: true });
    const nums = (x) => ({ ...x.counts, compared: x.compared });
    t.deepEqual(nums(out.ios), {
      matched: 351,
      valueMismatch: 0,
      multiModeMismatch: 6,
      figmaOnly: 138,
      designDataOnly: 0,
      compared: 357,
    });
    t.deepEqual(nums(out.android), {
      matched: 88,
      valueMismatch: 11,
      multiModeMismatch: 10,
      figmaOnly: 37,
      designDataOnly: 0,
      compared: 109,
    });
    t.deepEqual(nums(out.web), {
      matched: 3097,
      valueMismatch: 22,
      multiModeMismatch: 60,
      figmaOnly: 76,
      designDataOnly: 998,
      compared: 3179,
    });
    t.is(out.ios.matchedShare, 98.3);
    t.is(out.android.matchedShare, 80.7);
    t.is(out.web.matchedShare, 97.4);
    t.is(out.web.fileName, "S2 / Web");
    t.is(out.ios.version, "2428815285578071184");
    for (const id of ["web", "ios", "android"]) t.is(out[id].unstableNames, 0);
  },
);
