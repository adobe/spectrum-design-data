// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import test from "ava";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
  apply,
  capabilities,
  render,
  repoRoot,
  staleTargets,
} from "../scripts/capabilities.js";

const read = (p) => readFileSync(join(repoRoot, p), "utf8");
const kebab = (s) => s.replace(/(?<!^)([A-Z])/g, "-$1").toLowerCase();

function variants(src, enumName) {
  const m = src.match(
    new RegExp(`^enum ${enumName} \\{\\n([\\s\\S]*?)^\\}`, "m"),
  );
  return [...m[1].matchAll(/^ {4}([A-Z][A-Za-z]*)\s*[{(,]/gm)].map((x) =>
    kebab(x[1]),
  );
}

test("docs are up to date with capabilities.json", (t) => {
  t.deepEqual(staleTargets(), []);
});

test("apply is idempotent and replaces only the marked block", (t) => {
  const block = render();
  const once = apply("intro\n", block);
  t.is(apply(once, block), once);
  t.true(once.startsWith("intro\n"));
});

test("every CLI subcommand is listed", (t) => {
  const src = read("sdk/cli/src/main.rs");
  const found = [
    ...variants(src, "Commands"),
    ...variants(src, "PlatformSub").map((v) => `platform ${v}`),
  ];
  t.deepEqual(
    found.filter((c) => !capabilities.cliCommands.includes(c)),
    [],
  );
  t.deepEqual(
    capabilities.cliCommands.filter((c) => !found.includes(c)),
    [],
  );
});

test("every wasm export is listed", (t) => {
  const dir = join(repoRoot, "sdk/wasm/src");
  const found = [];
  for (const f of readdirSync(dir).filter((n) => n.endsWith(".rs"))) {
    const src = readFileSync(join(dir, f), "utf8");
    for (const m of src.matchAll(
      /#\[wasm_bindgen(?:\(([^)]*)\))?\]\s*(?:\/\/\/[^\n]*\n\s*)*pub fn (\w+)/g,
    )) {
      const js = m[1]?.match(/js_name = "(\w+)"/);
      const name = js ? js[1] : m[2];
      if (name !== "init") found.push(name);
    }
  }
  t.true(found.length > 0);
  t.deepEqual(
    found.filter((e) => !capabilities.wasmExports.includes(e)),
    [],
  );
  t.deepEqual(
    capabilities.wasmExports.filter((e) => !found.includes(e)),
    [],
  );
});

test("every supported entry names a verified or explicitly unverified version", (t) => {
  for (const c of Object.values(capabilities.capabilities)) {
    for (const s of [c.cli, c.wasm]) {
      if (s.support !== "yes") continue;
      t.true(s.entries.length > 0);
      for (const x of s.entries) {
        t.true(
          x.verified === "git-tag"
            ? /^\d+\.\d+\.\d+$/.test(x.since)
            : x.verified === "unverified",
        );
      }
    }
  }
});
