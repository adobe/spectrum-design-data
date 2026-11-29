// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

// Contract: every populated implementations[] entry (foundation components/*.json and
// platforms/<id>/extensions/implementations/*.json) names a package that resolves and a
// componentName that the installed package exports. No network: a package that is not
// installed is listed as skipped, never failed. shortcut: unstamped entries are checked
// only when installed; follow-up: lint stale entries / verifiedAgainst.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readdirSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const require = createRequire(join(root, "package.json"));
const readJson = (f) => JSON.parse(readFileSync(f, "utf8"));
const jsonIn = (d) =>
  readdirSync(d).filter((f) => f.endsWith(".json")).map((f) => join(d, f));

// group name -> files holding implementations[]
const groups = { foundation: jsonIn(join(root, "packages/design-data/components")) };
for (const p of readdirSync(join(root, "platforms"))) {
  try {
    groups[p] = jsonIn(join(root, "platforms", p, "extensions/implementations"));
  } catch {} // platform without implementation fragments
}

const pkgOf = (e) =>
  e.package ?? e.importPath?.split("/").slice(0, e.importPath.startsWith("@") ? 2 : 1).join("/");

for (const [group, files] of Object.entries(groups)) {
  test(`implementations resolve to real exports: ${group}`, async () => {
    const skipped = [];
    let checked = 0;
    for (const file of files) {
      for (const e of readJson(file).implementations ?? []) {
        const pkg = pkgOf(e);
        if (!pkg) continue;
        const where = `${file} ${e.componentName} (${pkg})`;
        let mod;
        try {
          require.resolve(`${pkg}/package.json`);
        } catch {
          skipped.push(`not installed: ${where}`);
          continue;
        }
        try {
          mod = await import(require.resolve(e.importPath ?? pkg));
        } catch (err) {
          assert.fail(`cannot load ${e.importPath ?? pkg}: ${where}: ${err.message}`);
        }
        assert.ok(e.componentName in mod, `not an export: ${where}`);
        checked++;
      }
    }
    if (skipped.length) console.log(`${group}: ${skipped.length} skipped\n${skipped.join("\n")}`);
    console.log(`${group}: ${checked} checked`);
  });
}
