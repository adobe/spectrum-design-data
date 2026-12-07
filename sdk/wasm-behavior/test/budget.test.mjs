// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

// Budget: the .wasm stays within its own size cap. Run after `node scripts/build.mjs`.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { it } from "node:test";
import { gzipSync } from "node:zlib";

// Measured 2026-12-02: 421,404 B raw / 146,534 B gzip (the registry trimmed to facets,
// environment and capabilities; 591,080 / 182,568 with the whole embedded registry). The caps
// leave about 1% headroom. Raise them only with the commit that grows the runner, and say what grew.
// Raised 2026-12-03 to 435,000 / 151,000 (434,874 / 150,655 measured): the interaction-layer
// graph (`explore` with `Limits::interaction`), which the runner shares with the CLI.
// Raised 2026-12-03 to 448,000 / 155,000 (435,194 / 150,114 measured on main): embedded contract data
// grows with every contract and two PRs wait on it. Long-term fix: the wasm split.
// Raised 2026-12-07 to 448,000 / 157,000 (gzip only; 154,785 measured on main under Node 22.22.0):
// the group activate event and item-semantics `when` need about 500 B gzip.
const MAX_RAW = 448_000;
const MAX_GZIP = 157_000;

it("the wasm fits its size budget (node and web targets)", () => {
  let seen = 0;
  for (const target of ["node", "web"]) {
    const url = new URL(
      `../pkg/${target}/design_data_wasm_behavior_bg.wasm`,
      import.meta.url,
    );
    if (!existsSync(url)) continue;
    seen++;
    const wasm = readFileSync(url);
    const gzip = gzipSync(wasm, { level: 9 }).length;
    console.log(`${target} wasm ${wasm.length} B raw, ${gzip} B gzip`);
    assert.ok(wasm.length <= MAX_RAW, `${target}: ${wasm.length} B raw > ${MAX_RAW}`);
    assert.ok(gzip <= MAX_GZIP, `${target}: ${gzip} B gzip > ${MAX_GZIP}`);
  }
  assert.ok(seen > 0, "build first: node scripts/build.mjs");
});
