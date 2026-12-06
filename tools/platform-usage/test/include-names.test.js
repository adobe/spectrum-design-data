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
import { includeNames } from "../lib/include-names.mjs";

test("keeps usage names that are foundation keys, sorted and unique", (t) => {
  t.deepEqual(
    includeNames(["b", "a", "a", "component-only"], ["a", "b", "c"]),
    {
      tokens: ["a", "b"],
    },
  );
});

test("a foundation key the platform does not use is not declared", (t) => {
  t.deepEqual(includeNames(["a"], ["a", "new-token"]).tokens, ["a"]);
});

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

const script = join(
  dirname(fileURLToPath(import.meta.url)),
  "../include-names.mjs",
);
const project = (usage) => {
  const dir = mkdtempSync(join(tmpdir(), "include-names-"));
  writeFileSync(join(dir, "usage.json"), JSON.stringify(usage));
  const cli = join(dir, "cli.sh");
  writeFileSync(
    cli,
    `#!/bin/sh\necho '[{"legacyKey":"a"},{"legacyKey":"b"},{"uuid":"x"}]'\n`,
  );
  chmodSync(cli, 0o755);
  return { dir, cli };
};
const run = ({ dir, cli }, ...args) =>
  spawnSync("node", [script, "--dir", dir, "--cli", cli, ...args], {
    encoding: "utf8",
  });

test("writes sorted names with a trailing newline, then --check passes", (t) => {
  const p = project({ names: ["b", "zzz", "a"] });
  t.teardown(() => rmSync(p.dir, { recursive: true, force: true }));
  t.is(run(p).status, 0);
  const text = readFileSync(join(p.dir, "include-names.json"), "utf8");
  t.is(text, '{\n  "tokens": [\n    "a",\n    "b"\n  ]\n}\n');
  t.is(run(p, "--check").status, 0);
});

test("--check exits 2 when the file is stale or missing, and writes nothing", (t) => {
  const p = project({ names: ["a"] });
  t.teardown(() => rmSync(p.dir, { recursive: true, force: true }));
  t.is(run(p, "--check").status, 2);
  writeFileSync(join(p.dir, "include-names.json"), '{ "tokens": ["b"] }\n');
  t.is(run(p, "--check").status, 2);
  t.is(
    readFileSync(join(p.dir, "include-names.json"), "utf8"),
    '{ "tokens": ["b"] }\n',
  );
});

test("a usage.json without a names array fails and writes nothing", (t) => {
  const p = project({ source: {} });
  t.teardown(() => rmSync(p.dir, { recursive: true, force: true }));
  const r = run(p);
  t.is(r.status, 1);
  t.regex(r.stderr, /no names array/);
  t.throws(() => readFileSync(join(p.dir, "include-names.json")));
});
