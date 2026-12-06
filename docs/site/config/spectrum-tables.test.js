/*
Copyright 2026 Adobe. All rights reserved.
This file is licensed to you under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License. You may obtain a copy
of the License at http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software distributed under
the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
OF ANY KIND, either express or implied. See the License for the specific language
governing permissions and limitations under the License.
*/

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { spectrumTables } from "./spectrum-tables.js";

const site = join(dirname(fileURLToPath(import.meta.url)), "..");

const dupes = (html) =>
  [...html.matchAll(/<[a-z0-9]+\b[^>]*>/g)]
    .map((m) => m[0])
    .filter((tag) => (tag.match(/\sclass=/g) ?? []).length > 1);

test("a table that has its own class gets one merged class attribute", () => {
  const out = spectrumTables(
    '<table class="pa-table"><thead><tr><th scope="col" class="x">A</th></tr></thead><tbody><tr><td class="y" data-a="1">1</td></tr></tbody></table>',
  );
  assert.deepEqual(dupes(out), []);
  assert.match(
    out,
    /<table class="spectrum-Table spectrum-Table--sizeM pa-table">/,
  );
  assert.match(
    out,
    /<th class="spectrum-Table-headCell"[^>]*scope="col" class="x"|<th class="spectrum-Table-headCell x" scope="col"/,
  );
  assert.match(out, /<td class="spectrum-Table-cell y" data-a="1">/);
});

test("markdown tables without classes are unchanged in behavior", () => {
  const out = spectrumTables(
    "<table><thead><tr><th>A</th></tr></thead><tbody><tr><td>1</td></tr></tbody></table>",
  );
  assert.match(out, /<table class="spectrum-Table spectrum-Table--sizeM">/);
  assert.match(
    out,
    /<tr class="spectrum-Table-row">|<td class="spectrum-Table-cell">/,
  );
  assert.deepEqual(dupes(out), []);
});

test("every table in the built platform alignment page has one class attribute", () => {
  const out = mkdtempSync(join(tmpdir(), "site-build-"));
  const r = spawnSync("npx", ["eleventy", `--output=${out}`], {
    cwd: site,
    encoding: "utf8",
  });
  assert.equal(r.status, 0, r.stderr);
  const html = readFileSync(
    join(out, "platform-alignment", "index.html"),
    "utf8",
  );
  assert.ok((html.match(/<table\b/g) ?? []).length >= 7);
  assert.deepEqual(dupes(html), []);
});
