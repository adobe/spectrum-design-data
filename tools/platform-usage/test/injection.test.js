// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import test from "ava";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// The child process runs in a repo
// whose `origin` is a file remote: that is the state in which `ls-remote --upload-pack=cmd` runs `cmd`.
test("a --remote-url or --ref that starts with a dash never reaches git as an option", (t) => {
  const scratch = mkdtempSync(join(tmpdir(), "usage-test-inj-"));
  const origin = join(scratch, "origin");
  const work = join(scratch, "work");
  const marker = join(scratch, "ran");
  const g = (cwd, ...a) => execFileSync("git", a, { cwd, stdio: "ignore" });
  execFileSync("git", ["init", "-q", origin]);
  g(
    origin,
    "-c",
    "user.name=t",
    "-c",
    "user.email=t@e.com",
    "commit",
    "-q",
    "--allow-empty",
    "-m",
    "x",
  );
  execFileSync("git", ["init", "-q", work]);
  g(work, "remote", "add", "origin", `file://${origin}`);
  const bad = `--upload-pack=touch ${marker}`;
  const lib = new URL("../lib/usage/git.mjs", import.meta.url).href;
  const script = `
    import { cloneBare, listTags, resolveSha } from ${JSON.stringify(lib)};
    const fails = (fn) => { try { fn(); return false; } catch { return true; } };
    console.log(JSON.stringify([
      fails(() => listTags({ url: ${JSON.stringify(bad)} }, /./)),
      fails(() => resolveSha({ url: ${JSON.stringify(`file://${origin}`)} }, ${JSON.stringify(bad)})),
      fails(() => cloneBare(${JSON.stringify(bad)}, "main", ${JSON.stringify(join(scratch, "c1"))})),
      fails(() => cloneBare(${JSON.stringify(`file://${origin}`)}, ${JSON.stringify(bad)}, ${JSON.stringify(join(scratch, "c2"))})),
    ]));`;
  try {
    const out = execFileSync("node", ["--input-type=module", "-e", script], {
      cwd: work,
      encoding: "utf8",
    });
    t.deepEqual(JSON.parse(out), [true, true, true, true]);
    t.false(existsSync(marker), "the injected command did not run");
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});
