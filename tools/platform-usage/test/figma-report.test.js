// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import test from "ava";
import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  chmodSync,
  truncateSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { compactReport } from "../lib/history.mjs";
import { buildReport, renderMarkdown } from "../lib/report.mjs";
import {
  FIGMA_MAX_OUTPUT_BYTES,
  MAX_FIGMA_BYTES,
  diffArgs,
  loadFigma,
  makeExec,
  parseDiff,
  stableCounts,
  summarize,
} from "../lib/figma-report.mjs";
import { figmaOnlyPercent } from "../lib/figma-basis.mjs";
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
    Array.from({ length: n }, (_, i) => entry(`${cls}/${i}`, cls))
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
      skipped_uncovered: c("skipped-uncovered") + c("partially-uncovered"),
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
        JSON.stringify(snapshot())
      );
    }
    if (!omit.includes("figma")) {
      writeFileSync(
        join(root, `platforms/figma/${id}.figma.json`),
        JSON.stringify(file(id, rule))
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
    return fakeExec(args);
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
      skipped: 0,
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
  t.deepEqual(Object.keys(loadFigma({ root, exec: fakeExec })), ["ios"]);
  const none = tree([]);
  t.is(
    loadFigma({
      root: none,
      exec: () => {
        throw new Error("must not run");
      },
    }),
    null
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
      () => loadFigma({ root, exec: fakeExec }),
      undefined,
      why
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
    /ios\.snapshot\.json: is a symlink/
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
      JSON.stringify(f)
    );
    t.regex(
      t.throws(() => loadFigma({ root, exec: () => "{}" }), undefined, why)
        .message,
      /^platforms\/figma\/ios\.figma\.json: /,
      why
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
      })
    ).message,
    named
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
      out
    );
  }
  rmSync(root, { recursive: true });
});

// design-data-only exists only for the web file: the CLI skips that pass for the others.
const fakeExec = (args) =>
  JSON.stringify(
    diff(
      args.includes("platforms/figma/web.snapshot.json")
        ? SPEC
        : { ...SPEC, "design-data-only": 0 }
    )
  );

const parsed = (spec) => parseDiff("ios", JSON.stringify(diff(spec)));

test("entries that differ between two runs are left out and counted", (t) => {
  const a = diff(SPEC);
  const b = diff(SPEC);
  b.entries[0] = { ...b.entries[0], class: "value-mismatch" };
  b.counts.matched--;
  b.counts.value_mismatch++;
  const r = stableCounts(
    parseDiff("ios", JSON.stringify(a)),
    parseDiff("ios", JSON.stringify(b))
  );
  t.is(r.unstableNames, 1);
  t.is(r.counts.matched, 4);
  t.is(r.counts.valueMismatch, 2);
  const c = diff(SPEC);
  c.entries.push(entry("extra", "figma-only"));
  c.counts.figma_only++;
  const r2 = stableCounts(
    parseDiff("ios", JSON.stringify(a)),
    parseDiff("ios", JSON.stringify(c))
  );
  t.is(r2.unstableNames, 1);
  t.is(r2.counts.figmaOnly, 4);
  // An entry present in run 1 and dropped in run 2 is unstable too.
  const d = diff(SPEC);
  d.entries.pop();
  d.counts.design_data_only--;
  const r3 = stableCounts(
    parseDiff("ios", JSON.stringify(a)),
    parseDiff("ios", JSON.stringify(d))
  );
  t.is(r3.unstableNames, 1);
  t.is(r3.counts.designDataOnly, 0);
  t.is(stableCounts(parsed(SPEC)).unstableNames, null);
});

test("all seven CLI classes are accepted; skipped and partially-uncovered make the skipped count", (t) => {
  const { counts } = parsed({
    ...SPEC,
    "skipped-uncovered": 2,
    "partially-uncovered": 3,
  });
  t.deepEqual(counts, {
    matched: 5,
    valueMismatch: 2,
    multiModeMismatch: 3,
    figmaOnly: 4,
    designDataOnly: 1,
    skipped: 5,
  });
  const s = summarize(file("ios"), counts);
  t.is(s.compared, 10);
  t.is(s.matchedShare, 50);
});

test("an unknown class, a missing name and wrong counts are loud errors naming the snapshot", (t) => {
  const named = /^platforms\/figma\/ios\.snapshot\.json: figma diff output /;
  const unknown = diff(SPEC);
  unknown.entries[0].class = "brand-new-class";
  t.regex(
    t.throws(() => parseDiff("ios", JSON.stringify(unknown))).message,
    /unknown class "brand-new-class"/
  );
  for (const cls of [
    "constructor",
    "toString",
    "__proto__",
    "hasOwnProperty",
    5,
    null,
  ]) {
    const e = diff(SPEC);
    e.entries[0].class = cls;
    t.regex(
      t.throws(
        () => parseDiff("ios", JSON.stringify(e)),
        undefined,
        String(cls)
      ).message,
      named
    );
  }
  const noName = diff(SPEC);
  delete noName.entries[0].name;
  t.regex(
    t.throws(() => parseDiff("ios", JSON.stringify(noName))).message,
    /string name/
  );
  const empty = { entries: [], counts: {} };
  t.regex(
    t.throws(() => parseDiff("ios", JSON.stringify(empty))).message,
    /counts\.matched is not an integer/
  );
  const lie = diff(SPEC);
  lie.counts.matched = 999;
  t.regex(
    t.throws(() => parseDiff("ios", JSON.stringify(lie))).message,
    /counts\.matched is 999 but its entries have 5/
  );
  const skippedLie = diff({ ...SPEC, "partially-uncovered": 1 });
  skippedLie.counts.skipped_uncovered = 0;
  t.regex(
    t.throws(() => parseDiff("ios", JSON.stringify(skippedLie))).message,
    /skipped_uncovered/
  );
  // The second run is checked as well.
  const root = tree(["ios"]);
  let n = 0;
  const exec = () => JSON.stringify(++n === 1 ? diff(SPEC) : lie);
  t.regex(t.throws(() => loadFigma({ root, exec })).message, named);
  rmSync(root, { recursive: true });
});

test("prototype-chain names never match a class, a rule or a platform", (t) => {
  for (const id of ["constructor", "toString", "__proto__", "hasOwnProperty"]) {
    t.throws(
      () => diffArgs(id, "codesyntax-web"),
      { message: /no figma diff flags/ },
      id
    );
    t.throws(() => diffArgs("ios", id), { message: /unknown name rule/ }, id);
  }
  const root = tree(["ios"]);
  const f = file("ios");
  f.rule = "constructor";
  writeFileSync(
    join(root, "platforms/figma/ios.figma.json"),
    JSON.stringify(f)
  );
  t.regex(
    t.throws(() => loadFigma({ root, exec: () => "{}" })).message,
    /not a known name rule/
  );
  rmSync(root, { recursive: true });
});

test("design data only is null for a file not named by the web rule, and an entry there is an error", (t) => {
  const root = tree(["ios", "web"]);
  const out = loadFigma({
    root,
    exec: fakeExec,
    check: false,
  });
  t.is(out.ios.counts.designDataOnly, null);
  t.is(out.web.counts.designDataOnly, 1);
  t.is(out.ios.counts.skipped, 0);
  const only = { ...SPEC };
  const bad = diff(only);
  t.throws(
    () =>
      loadFigma({
        root: tree(["ios"]),
        exec: () => JSON.stringify(bad),
        check: false,
      }),
    {
      message: /design-data-only entries/,
    }
  );
  rmSync(root, { recursive: true });
});

test("share is matched over compared, and 0 when nothing was compared", (t) => {
  const { counts } = parsed(SPEC);
  t.is(summarize(file("ios"), counts).matchedShare, 50);
  const none = {
    ...counts,
    matched: 0,
    valueMismatch: 0,
    multiModeMismatch: 0,
  };
  t.is(summarize(file("ios"), none).matchedShare, 0);
  t.is(summarize(file("ios"), none).compared, 0);
});

test("an oversized snapshot is refused at the byte limit, one byte under is read", (t) => {
  const root = tree(["ios"]);
  const p = join(root, "platforms/figma/ios.snapshot.json");
  truncateSync(p, MAX_FIGMA_BYTES);
  t.regex(
    t.throws(() => loadFigma({ root, exec: () => "{}" })).message,
    /not valid JSON/
  );
  truncateSync(p, MAX_FIGMA_BYTES + 1);
  t.regex(
    t.throws(() => loadFigma({ root, exec: () => "{}" })).message,
    /ios\.snapshot\.json: is larger than/
  );
  rmSync(root, { recursive: true });
});

test("a directory where a snapshot should be is not a regular file", (t) => {
  const root = tree([]);
  mkdirSync(join(root, "platforms/figma/ios.snapshot.json"));
  t.regex(
    t.throws(() => loadFigma({ root, exec: () => "{}" })).message,
    /ios\.snapshot\.json: is not a regular file/
  );
  rmSync(root, { recursive: true });
});

test("a figma.json without a fileKey is rejected", (t) => {
  const root = tree(["ios"]);
  const f = file("ios");
  delete f.fileKey;
  writeFileSync(
    join(root, "platforms/figma/ios.figma.json"),
    JSON.stringify(f)
  );
  t.regex(
    t.throws(() => loadFigma({ root, exec: () => "{}" })).message,
    /ios\.figma\.json: fileKey is missing/
  );
  rmSync(root, { recursive: true });
});

test("a CLI without `figma diff --snapshot` is reported as too old, not as a snapshot error", (t) => {
  const root = tree(["ios"]);
  const e = t.throws(() =>
    loadFigma({
      root,
      exec: () => {
        throw new Error(
          "design-data figma diff failed: error: unexpected argument '--snapshot' found"
        );
      },
    })
  );
  t.regex(e.message, /CLI is too old/);
  t.notRegex(e.message, /snapshot\.json/);
  rmSync(root, { recursive: true });
});

const script = (body) => {
  const dir = mkdtempSync(join(tmpdir(), "figma-cli-"));
  const p = join(dir, "design-data");
  writeFileSync(p, `#!/bin/sh\n${body}\n`);
  chmodSync(p, 0o755);
  return { dir, p };
};

test("the CLI wrapper times out, caps the output and explains a missing or failing CLI", (t) => {
  const slow = script("exec sleep 5");
  t.regex(
    t.throws(() => makeExec(slow.p, slow.dir, { timeoutMs: 300 })(["x"]))
      .message,
    /timed out after 300 ms/
  );
  const big = script("head -c 4096 /dev/zero | tr '\\0' x");
  t.regex(
    t.throws(() => makeExec(big.p, big.dir, { maxBytes: 1024 })(["x"])).message,
    /more than 1024 bytes/
  );
  t.is(makeExec(big.p, big.dir, { maxBytes: 8192 })(["x"]).length, 4096);
  const fail = script("echo 'error: unexpected argument' >&2; exit 2");
  t.regex(
    t.throws(() => makeExec(fail.p, fail.dir)(["x"])).message,
    /unexpected argument/
  );
  t.regex(
    t.throws(() => makeExec(join(big.dir, "nope"), big.dir)(["x"])).message,
    /cannot run .*nope/
  );
  t.true(FIGMA_MAX_OUTPUT_BYTES < 2 ** 29);
  for (const d of [slow.dir, big.dir, fail.dir]) rmSync(d, { recursive: true });
});

test("report.mjs refuses a --cli that does not exist", (t) => {
  const r = spawnSync(
    "node",
    [
      join(ROOT, "tools/platform-usage/report.mjs"),
      "--cli",
      "/nonexistent/design-data",
    ],
    { encoding: "utf8" }
  );
  t.is(r.status, 2);
  t.regex(r.stderr, /--cli \/nonexistent\/design-data: no such file/);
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
    undefined
  );
  t.is(renderMarkdown(buildReport(input)), md);
  t.false(md.includes(ROOT));
});

test("the Markdown shows n/a for design data only on iOS and Android and says what each file is compared with", (t) => {
  const md = renderMarkdown(buildReport(input));
  t.regex(md, /\| Design data only \| n\/a \| 4 \|/);
  t.regex(md, /\| Skipped \| 0 \| 2 \|/);
  t.regex(md, /- ios: Compared with the tokens the iOS manifest resolves/);
  t.regex(md, /- web: Compared with the whole foundation/);
  t.regex(md, /not coverage figures/);
  t.regex(md, /Design data only is n\/a for iOS and Android/);
});

test("Markdown cells cannot be broken by pipes, line breaks or a very long name", (t) => {
  const evil = "a|b\nc" + "x".repeat(5000);
  const figma = {
    ios: {
      ...input.figma.ios,
      fileName: evil,
      fileKey: "k|1",
      version: "v\r\n2",
      lastModified: "l|m",
    },
  };
  const md = renderMarkdown(buildReport({ ...input, figma }));
  const row = md.split("\n").find((l) => l.startsWith("| Figma file |"));
  t.false(md.includes("c" + "x".repeat(100)));
  t.regex(row, /a\\\|b c/);
  t.true(row.length < 200);
  for (const l of md
    .split("\n")
    .filter((x) => /^\| (Figma file|File version|Last modified) /.test(x))) {
    t.is(l.replace(/\\\|/g, "").split("|").length, 4, l);
  }
});

test("the Markdown puts Figma only, % of file next to the share of compared", (t) => {
  const md = renderMarkdown(buildReport(input));
  t.regex(md, /\| \*\*Matched, share of compared\*\* \| \*\*85.7%\*\* \(90 of 105\) \| \*\*84.2%\*\* \(80 of 95\) \|/);
  t.regex(md, /\| Figma only, % of file \(outside the share\) \| 6% \(7 of 112\) \| 3% \(3 of 100\) \|/);
  // Nothing compared: n/a, never 100%.
  const none = {
    ...input.figma.ios,
    counts: { ...input.figma.ios.counts, matched: 0, valueMismatch: 0, multiModeMismatch: 0 },
    compared: 0,
    matchedShare: 0,
  };
  const md0 = renderMarkdown(buildReport({ ...input, figma: { ios: none } }));
  t.regex(md0, /\| Figma only, % of file \(outside the share\) \| n\/a \|/);
  // The real committed figures: iOS 28%, Android 25%, web 2%.
  t.deepEqual(
    [[138, 357, 0], [37, 109, 0], [76, 3179, 0]].map(([figmaOnly, compared, skipped]) => figmaOnlyPercent({ figmaOnly, compared, skipped })?.percent),
    [28, 25, 2],
  );
  t.is(figmaOnlyPercent({ figmaOnly: 10, compared: 80, skipped: 10 }).of, 100);
  t.is(figmaOnlyPercent({ figmaOnly: Number.NaN, compared: 5 }), null);
  t.is(figmaOnlyPercent({ figmaOnly: 1, compared: 0 }), null);
});

test("two entries that share a name and differ only by legacy_key between runs are both unstable", (t) => {
  const mk = (keyB) => ({
    entries: [
      { name: "Same/name", legacy_key: "a", class: "match" },
      { name: "Same/name", legacy_key: keyB, class: "match" },
    ],
    counts: { matched: 2, value_mismatch: 0, multi_mode_mismatch: 0, figma_only: 0, design_data_only: 0, skipped_uncovered: 0 },
  });
  const r = stableCounts(parseDiff("ios", JSON.stringify(mk("b"))), parseDiff("ios", JSON.stringify(mk("c"))));
  t.is(r.unstableNames, 2);
  t.is(r.counts.matched, 1);
});

test("an empty figma object adds no section and no history field", (t) => {
  const r = buildReport({ ...input, figma: {} });
  t.false("figma" in r);
  t.notRegex(renderMarkdown(r), /Figma alignment/);
  t.false("figma" in compactReport(r));
});

test("history compaction carries the counts of every Figma file", (t) => {
  const e = compactReport(buildReport(input));
  t.is(e.figma.ios.multiModeMismatch, 15);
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
      designDataOnly: null,
      skipped: 0,
      compared: 357,
    });
    t.deepEqual(nums(out.android), {
      matched: 88,
      valueMismatch: 11,
      multiModeMismatch: 10,
      figmaOnly: 37,
      designDataOnly: null,
      skipped: 0,
      compared: 109,
    });
    t.deepEqual(nums(out.web), {
      matched: 3097,
      valueMismatch: 22,
      multiModeMismatch: 60,
      figmaOnly: 76,
      designDataOnly: 998,
      skipped: 0,
      compared: 3179,
    });
    t.is(out.ios.matchedShare, 98.3);
    t.is(out.android.matchedShare, 80.7);
    t.is(out.web.matchedShare, 97.4);
    t.is(out.web.fileName, "S2 / Web");
    t.is(out.ios.version, "2428815285578071184");
    for (const id of ["web", "ios", "android"]) t.is(out[id].unstableNames, 0);
  }
);
