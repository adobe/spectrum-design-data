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
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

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

// Runtime import is not possible in Node (s2 pulls .css, wc needs window), so match the
// published type declarations: the entry .d.ts plus its siblings.
function typesFile(dir, pkg, importPath = pkg) {
  const sub = "." + importPath.slice(pkg.length);
  const { exports: ex } = readJson(join(dir, "package.json"));
  for (const [k, v] of Object.entries(ex).sort((a, b) => b[0].length - a[0].length)) {
    const star = k.indexOf("*");
    const hit = star < 0 ? k === sub : sub.startsWith(k.slice(0, star)) && sub.endsWith(k.slice(star + 1));
    if (!hit || !v.types) continue;
    const m = star < 0 ? "" : sub.slice(star, sub.length - (k.length - star - 1));
    const f = join(dir, v.types.replace("*", m));
    return existsSync(f) ? f : undefined;
  }
}
// Not require.resolve(`${pkg}/package.json`): ESM-only packages do not export it.
function pkgDirOf(pkg) {
  let d = dirname(fileURLToPath(import.meta.resolve(pkg, pathToFileURL(join(root, "package.json")))));
  while (!existsSync(join(d, "package.json")) || readJson(join(d, "package.json")).name !== pkg) d = dirname(d);
  return d;
}
const siblings = (f) =>
  readdirSync(dirname(f)).filter((n) => n.endsWith(".d.ts")).map((n) => join(dirname(f), n)).filter((n) => n !== f);

const allow = readJson(join(dirname(fileURLToPath(import.meta.url)), "implementations-contract.allow.json"));
const rel = (f) => f.slice(root.length + 1);

for (const [group, files] of Object.entries(groups)) {
  test(`implementations resolve to real exports: ${group}`, () => {
    const skipped = [];
    const failed = [];
    let total = 0;
    let checked = 0;
    for (const file of files) {
      for (const e of readJson(file).implementations ?? []) {
        const pkg = pkgOf(e);
        if (!pkg) continue;
        total++;
        const where = `${rel(file)} ${e.componentName} (${pkg})`;
        let pkgDir;
        try {
          pkgDir = pkgDirOf(pkg);
        } catch {
          skipped.push(`not installed: ${where}`);
          continue;
        }
        checked++;
        const dts = typesFile(pkgDir, pkg, e.importPath);
        const text = dts ? [dts, ...siblings(dts)].map((f) => readFileSync(f, "utf8")).join("\n") : "";
        if (!new RegExp(`\\b${e.componentName}\\b`).test(text)) {
          const known = allow.knownFailures.find((k) => k.file === rel(file) && k.componentName === e.componentName);
          if (!known) failed.push(`${dts ? "not an export" : "no types entry"}: ${where}`);
        }
      }
    }
    if (skipped.length) console.log(`${group}: ${skipped.length} skipped\n${skipped.join("\n")}`);
    console.log(`${group}: ${checked} checked`);
    assert.deepEqual(failed, []);
    // Guard: a group with entries must check some, unless allow-listed (e.g. a Swift package).
    if (total > 0 && checked === 0) assert.ok(group in allow.unchecked, `${group}: ${total} entries, 0 checked`);
  });
}
