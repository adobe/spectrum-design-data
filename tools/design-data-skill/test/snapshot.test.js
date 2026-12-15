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
import { createHash } from "crypto";
import { execFileSync } from "child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "fs";
import { createRequire } from "module";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const refs = join(root, "skills", "design-data", "references");
const readJson = (rel) => JSON.parse(readFileSync(join(refs, rel), "utf-8"));

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
  );

// Taxonomy values that tokens use but that have no component declaration in the data package.
const TOKEN_ONLY_COMPONENTS = ["date-range-picker", "toolbar"];

test("every primer component has a component file, except token-only taxonomy values", (t) => {
  const primer = readJson("primer.json");
  const index = readJson("components/index.json").map((row) => row[0]);
  t.true(primer.components.length > 0);
  for (const id of primer.components) {
    if (TOKEN_ONLY_COMPONENTS.includes(id)) {
      t.false(existsSync(join(refs, "components", `${id}.json`)), id);
      continue;
    }
    t.true(existsSync(join(refs, "components", `${id}.json`)), id);
    t.true(index.includes(id), `${id} missing from index`);
  }
});

test("component files carry no documentBlocks and bindings exist where the data has them", (t) => {
  for (const [id] of readJson("components/index.json")) {
    const component = readJson(`components/${id}.json`);
    t.false("documentBlocks" in component, id);
    t.false("$schema" in component, id);
    const file = join(refs, "bindings", `${id}.json`);
    if (existsSync(file)) t.is(readJson(`bindings/${id}.json`).component, id);
  }
  t.true(readdirSync(join(refs, "bindings")).length > 0);
});

test("README designDataVersion equals the @adobe/spectrum-design-data version", (t) => {
  const req = createRequire(
    join(root, "node_modules", "@adobe", "design-data-mcp", "package.json"),
  );
  const { version } = JSON.parse(
    readFileSync(
      req.resolve("@adobe/spectrum-design-data/package.json"),
      "utf-8",
    ),
  );
  const readme = readFileSync(join(refs, "README.md"), "utf-8");
  t.regex(
    readme,
    new RegExp(`designDataVersion: ${version.replace(/\./g, "\\.")}\\n`),
  );
  t.is(readJson("primer.json").provenance.designDataVersion, version);
  const mcp = JSON.parse(
    readFileSync(join(root, "..", "design-data-mcp", "package.json"), "utf-8"),
  ).version;
  t.regex(
    readme,
    new RegExp(
      `MCP server .@adobe/design-data-mcp.: ${mcp.replace(/\./g, "\\.")}\\n`,
    ),
  );
});

test("tokens.tsv is name<TAB>value-json with unique names and guideline index has links only", (t) => {
  const lines = readFileSync(join(refs, "tokens.tsv"), "utf-8")
    .trim()
    .split("\n");
  const names = new Set();
  for (const line of lines) {
    const [name, value, ...extra] = line.split("\t");
    t.is(extra.length, 0);
    t.notThrows(() => JSON.parse(value), name);
    names.add(name);
  }
  t.is(names.size, lines.length);
  for (const g of readJson("guidelines/index.json")) {
    t.deepEqual(Object.keys(g), ["slug", "title", "url"]);
  }
});

test("every snapshot file is under 1 MB", (t) => {
  for (const file of walk(refs))
    t.true(statSync(file).size < 1024 * 1024, file);
});

// Regeneration needs the built wasm package, which `test` does not depend on; the release
// path (snapshot-check) always has it.
const wasmBuilt = existsSync(
  join(root, "..", "..", "sdk", "wasm", "pkg", "node", "design_data_wasm.js"),
);

(wasmBuilt ? test : test.skip)("snapshot generation is deterministic", (t) => {
  const digest = () =>
    createHash("sha256")
      .update(
        walk(refs)
          .sort()
          .map((f) => `${f}\n${readFileSync(f, "utf-8")}`)
          .join("\n"),
      )
      .digest("hex");
  const before = digest();
  execFileSync("node", ["scripts/build-snapshot.mjs"], { cwd: root });
  t.is(
    digest(),
    before,
    "snapshot is stale: run `node scripts/build-snapshot.mjs` in tools/design-data-skill and commit references/",
  );
});
