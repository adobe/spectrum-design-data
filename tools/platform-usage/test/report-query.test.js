// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import { spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "ava";

const REPORT = join(dirname(fileURLToPath(import.meta.url)), "../report.mjs");

// `design-data query` defaults to a compact, limited output; the report counts rows and
// compares records, so every record query must ask for `--detail full`.
test("report.mjs asks the CLI for --detail full on its record queries", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "platform-usage-fake-cli-"));
  t.teardown(() => rmSync(dir, { recursive: true, force: true }));
  const log = join(dir, "calls.log");
  const cli = join(dir, "design-data");
  writeFileSync(cli, `#!/bin/sh\necho "$@" >> "${log}"\nexit 1\n`);
  chmodSync(cli, 0o755);
  spawnSync("node", [REPORT, "--cli", cli], { encoding: "utf8" });
  const calls = readFileSync(log, "utf8").trim().split("\n");
  const queries = calls.filter(
    (c) => c.startsWith("query ") && c.includes("--format json"),
  );
  t.true(queries.length >= 1, calls.join("\n"));
  for (const q of queries) t.regex(q, /--detail full/);
});
