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
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const cli = resolve(import.meta.dirname, "../src/cli.js");
const run = (...args) =>
  spawnSync("node", [cli, ...args], { encoding: "utf8", timeout: 60000 });

test("list prints tool names", (t) => {
  const r = run("list");
  t.is(r.status, 0);
  const names = r.stdout.trim().split("\n");
  t.true(names.includes("design-data-primer"));
  t.true(names.includes("design-data-render"));
});

test("call prints the result as JSON on stdout", (t) => {
  const r = run("call", "design-data-primer");
  t.is(r.status, 0);
  t.truthy(JSON.parse(r.stdout));
});

test("call passes JSON arguments", (t) => {
  const r = run("call", "design-data-component-search", '{"query":"button"}');
  t.is(r.status, 0);
  t.truthy(JSON.parse(r.stdout));
});

test("unknown tool exits 1 with a message on stderr", (t) => {
  const r = run("call", "nope");
  t.is(r.status, 1);
  t.regex(r.stderr, /Unknown tool: nope/);
  t.is(r.stdout, "");
});

test("invalid JSON arguments exit 2", (t) => {
  const r = run("call", "design-data-primer", "{bad");
  t.is(r.status, 2);
  t.regex(r.stderr, /Invalid JSON/);
});

test("image results are written to a PNG file and the path is printed", async (t) => {
  const { runOneShot } = await import("../src/oneshot.js");
  const dir = mkdtempSync(join(tmpdir(), "oneshot-"));
  let out = "";
  const code = await runOneShot(
    ["call", "design-data-render", '{"component":"button","format":"png"}'],
    {
      stdout: { write: (s) => (out += s) },
      stderr: { write() {} },
      outDir: dir,
    },
  );
  t.is(code, 0);
  const image = JSON.parse(out).content.find((p) => p.type === "image");
  t.truthy(image, out.slice(0, 300));
  t.true(existsSync(image.path));
  t.is(readFileSync(image.path).subarray(1, 4).toString(), "PNG");
  t.is(image.data, undefined);
});
