// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

// Parity: every step of every conformance suite (plain and web key suites), replayed through
// the wasm Session, matches `design-data behavior test --all --trace json` snapshot for
// snapshot. It is the only guard on `RegistryData::for_behavior()` agreeing with the full registry. Run after `node scripts/build.mjs`; `node --test test/`.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, it } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../..", import.meta.url));
const cli =
  process.env.DESIGN_DATA_CLI ?? join(root, "sdk/target/debug/design-data");
const t0 = performance.now();
const { Behavior } = createRequire(import.meta.url)(
  "../pkg/node/design_data_wasm_behavior.js",
);
const loadMs = performance.now() - t0;

const data = join(root, "packages/design-data/behaviors");
const conformance = join(root, "packages/design-data-spec/conformance/behavior");
const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
const jsonFiles = (dir) =>
  readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => join(dir, f));
const contracts = jsonFiles(data).map(readJson);
const patterns = jsonFiles(join(data, "patterns")).map(readJson);
const bindings = readJson(join(data, "bindings/web.json"));
const scratch = mkdtempSync(join(tmpdir(), "wasm-behavior-"));
after(() => rmSync(scratch, { recursive: true, force: true }));

// The vectors a trace entry may have run: its component's plain suite, then the platform's key
// suites; by name, and its steps agree with the traced ones. Several key suites can share a
// vector name (a role's own "Space ignores a disabled control"), so the replay tries each.
const keySuites = jsonFiles(join(conformance, "bindings/web")).map(readJson);
const plainSuites = jsonFiles(conformance).map(readJson).filter((x) => x.component);
function candidates(entry) {
  const plain = plainSuites.filter((x) => x.component === entry.suite);
  return [...plain.map((x) => [x, false]), ...keySuites.map((k) => [k, true])].flatMap(
    ([suite, keyed]) =>
      suite.vectors
        .filter(
          (v) =>
            v.name === entry.name &&
            (v.component ?? entry.suite) === entry.suite &&
            entry.steps.every((s, i) => JSON.stringify(s.step) === JSON.stringify(v.steps[i])),
        )
        .map((vector) => ({ vector, keyed })),
  );
}

let first = null;
const out = join(scratch, "all.json");
execFileSync(cli, ["behavior", "test", "--all", "--trace", "json", "--trace-output", out], {
  cwd: root,
  stdio: "ignore",
});
const bySuite = new Map();
for (const e of readJson(out)) {
  if (!bySuite.has(e.suite)) bySuite.set(e.suite, []);
  bySuite.get(e.suite).push(e);
}

for (const [component, entries] of bySuite) {
  const contract = contracts.find((c) => c.component === component);
  if (!contract) continue; // a suite-failure label such as `web/checkbox`
  it(`${component}: every step snapshot equals the CLI trace`, () => {
    const model = new Behavior(
      JSON.stringify(contract),
      JSON.stringify(patterns),
      JSON.stringify(contracts),
    );
    let vectors = 0;
    let steps = 0;
    for (const entry of entries) {
      if (entry.status === "not-applicable" || !entry.start) continue;
      const label = `${entry.suite} / ${entry.name}`;
      const found = candidates(entry);
      assert.ok(found.length > 0, `no vector for ${label}`);
      let error;
      let ok = false;
      for (const { vector, keyed } of found) {
        try {
          const t = performance.now();
          const player = model.session(
            JSON.stringify(vector.start ?? {}),
            keyed ? JSON.stringify(bindings) : undefined,
          );
          first ??= { init: performance.now() - t };
          assert.deepEqual(JSON.parse(player.snapshot()), entry.start, `${label}: start`);
          for (const [i, expected] of entry.steps.entries()) {
            const s = performance.now();
            player.step(JSON.stringify(vector.steps[i]));
            first.step ??= performance.now() - s;
            assert.deepEqual(JSON.parse(player.snapshot()), expected, `${label}: step ${i + 1}`);
          }
          ok = true;
          break;
        } catch (e) {
          error = e;
        }
      }
      if (!ok) throw error;
      steps += entry.steps.length;
      vectors++;
    }
    console.log(`${component}: ${vectors} vectors, ${steps} steps match`);
  });
}

it("covers the suites of the contracts", () => {
  assert.ok(bySuite.size >= 4, `only ${bySuite.size} suites traced`);
});

it("graph and svg equal `behavior graph`", () => {
  const contract = contracts.find((c) => c.component === "checkbox");
  const model = new Behavior(JSON.stringify(contract), JSON.stringify(patterns), "[]");
  for (const format of ["json", "svg"]) {
    const expected = execFileSync(
      cli,
      ["behavior", "graph", "checkbox", "--format", format],
      { cwd: root, encoding: "utf8" },
    );
    const got = format === "svg" ? model.graphSvg(200, 12) : model.graph(200, 12);
    assert.deepEqual(
      format === "svg" ? got.trim() : JSON.parse(got),
      format === "svg" ? expected.trim() : JSON.parse(expected),
    );
  }
});

it("reports init and first-step time", () => {
  console.log(
    `load ${loadMs.toFixed(1)} ms, first session ${first?.init.toFixed(2)} ms, first step ${first?.step.toFixed(2)} ms`,
  );
});
