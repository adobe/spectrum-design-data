#!/usr/bin/env node
// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { includeNames } from "./lib/include-names.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const { values: o } = parseArgs({
  options: {
    platform: { type: "string", default: "web-components" },
    cli: {
      type: "string",
      default: join(ROOT, "sdk/target/debug/design-data"),
    },
    dir: { type: "string" },
    check: { type: "boolean" },
  },
});
const dir = o.dir ? resolve(o.dir) : join(ROOT, "platforms", o.platform);
const usage = JSON.parse(readFileSync(join(dir, "usage.json"), "utf8"));
if (!Array.isArray(usage.names)) {
  console.error(`${join(dir, "usage.json")} has no names array`);
  process.exit(1);
}
const keys = JSON.parse(
  execFileSync(
    o.cli,
    ["dump-legacy-keys", "packages/design-data/tokens", "--tokens-only"],
    { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 28 },
  ),
).map((e) => e.legacyKey);
const text =
  JSON.stringify(includeNames(usage.names, keys.filter(Boolean)), null, 2) +
  "\n";
const file = join(dir, "include-names.json");
if (o.check) {
  let current = "";
  try {
    current = readFileSync(file, "utf8");
  } catch {}
  if (current !== text) {
    console.error(`${file} is out of date`);
    process.exit(2);
  }
} else writeFileSync(file, text);
