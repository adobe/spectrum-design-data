// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(
  new URL("./validate-platform-recipes.mjs", import.meta.url),
);
const fixture = (name) =>
  fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
const run = (name) =>
  spawnSync("node", [script, "--report", fixture(name)], { encoding: "utf8" });

test("exits non-zero on a SPEC-079 warning", () => {
  const result = run("platform-recipes-spec079.json");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /1 recipe binding gap/);
});

test("exits non-zero on a SPEC-082 error: the platform rules did not run", () => {
  const result = run("platform-recipes-spec082.json");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /1 recipe binding gap/);
});

test("exits zero when only SPEC-080, SPEC-081 and unrelated rules report", () => {
  assert.equal(run("platform-recipes-clean.json").status, 0);
});

test("--repo-root without a directory is a usage error", () => {
  const result = spawnSync("node", [script, "--repo-root"], {
    encoding: "utf8",
  });
  assert.equal(result.status, 2);
  assert.match(result.stderr, /--repo-root needs a directory/);
});

const withBaseline = (report, baseline, platform = "p") =>
  spawnSync(
    "node",
    [
      script,
      "--report",
      fixture(report),
      "--baseline",
      fixture(baseline),
      "--platform",
      platform,
    ],
    { encoding: "utf8" },
  );

test("a new SPEC-076 gap outside the baseline fails", () => {
  const result = withBaseline(
    "platform-recipes-spec076.json",
    "platform-recipes-baseline-partial.json",
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /1 recipe binding gap/);
  assert.match(result.stderr, /gap two/);
});

test("gaps listed in the baseline pass", () => {
  const result = withBaseline(
    "platform-recipes-spec076.json",
    "platform-recipes-baseline-full.json",
  );
  assert.equal(result.status, 0);
});

test("a baseline entry that no longer reports fails and names the entry", () => {
  const result = withBaseline(
    "platform-recipes-spec076.json",
    "platform-recipes-baseline-stale.json",
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /1 baseline gap\(s\) no longer report/);
  assert.match(result.stderr, /SPEC-076 \.\/visuals\/c\.json gone/);
  assert.match(result.stderr, /must be removed/);
  assert.match(result.stderr, /--print-baseline/);
  assert.doesNotMatch(result.stdout, /every recipe binding resolves/);
});

test("removing the fixed entry makes the guard pass again", () => {
  const result = withBaseline(
    "platform-recipes-spec076.json",
    "platform-recipes-baseline-full.json",
  );
  assert.equal(result.status, 0);
});

test("another platform's gaps are not covered by the baseline", () => {
  const result = withBaseline(
    "platform-recipes-spec076.json",
    "platform-recipes-baseline-full.json",
    "other",
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /2 recipe binding gap/);
});

test("the baseline covers SPEC-076 only", () => {
  const result = withBaseline(
    "platform-recipes-spec079.json",
    "platform-recipes-baseline-wrongrule.json",
  );
  assert.equal(result.status, 1);
});

test("a failing gap prints its rule so it can be copied into the baseline", () => {
  const result = withBaseline(
    "platform-recipes-spec076.json",
    "platform-recipes-baseline-partial.json",
  );
  assert.match(result.stderr, /SPEC-076 \.\/visuals\/b\.json gap two/);
  assert.match(result.stderr, /platform-recipe-gaps-baseline\.json/);
  assert.match(result.stderr, /--print-baseline/);
});

test("the pass line counts baselined gaps", () => {
  const result = withBaseline(
    "platform-recipes-spec076.json",
    "platform-recipes-baseline-full.json",
  );
  assert.match(
    result.stdout,
    /p: every recipe binding resolves \(2 baselined gaps\)/,
  );
});

test("--baseline without a file is a usage error", () => {
  const result = spawnSync(
    "node",
    [
      script,
      "--report",
      fixture("platform-recipes-spec076.json"),
      "--baseline",
    ],
    { encoding: "utf8" },
  );
  assert.equal(result.status, 2);
  assert.match(result.stderr, /--baseline needs a file/);
});

test("a long stale-baseline report is written in full before the guard exits", () => {
  const dir = mkdtempSync(join(tmpdir(), "guard-long-"));
  try {
    const stale = Array.from(
      { length: 2000 },
      (_, i) => `SPEC-076 ./visuals/x${i}.json ${"long message ".repeat(20)}`,
    );
    writeFileSync(
      join(dir, "baseline.json"),
      JSON.stringify({ p: { gaps: stale } }),
    );
    writeFileSync(
      join(dir, "report.json"),
      JSON.stringify({ errors: [], warnings: [] }),
    );
    const result = spawnSync(
      "node",
      [
        script,
        "--report",
        join(dir, "report.json"),
        "--platform",
        "p",
        "--baseline",
        join(dir, "baseline.json"),
      ],
      { encoding: "utf8", maxBuffer: 1 << 26 },
    );
    assert.equal(result.status, 1);
    assert.ok(
      result.stderr.length > 200000,
      "report is longer than a pipe buffer",
    );
    assert.match(
      result.stderr,
      /prints the current SPEC-076 lines to regenerate it\.\s*$/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
