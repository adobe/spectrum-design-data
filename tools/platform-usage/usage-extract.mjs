#!/usr/bin/env node
// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { UsageError } from "./lib/usage/common.mjs";
import { defaultIds, run } from "./lib/usage/run.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

// Exit codes: 0 unchanged/written, 2 changed (--check, --diff), 1 usage/config, 3 network, 4 unrecognized or malformed structure.
try {
  const { values: o } = parseArgs({
    options: {
      only: { type: "string" },
      repo: { type: "string" },
      ref: { type: "string" },
      kind: { type: "string" },
      remote: { type: "boolean" },
      "remote-url": { type: "string" },
      check: { type: "boolean" },
      diff: { type: "boolean" },
      force: { type: "boolean" },
      "force-jump": { type: "boolean" },
      cli: { type: "string" },
      "tokens-json": { type: "string" },
      out: { type: "string" },
    },
  });
  // Without --only, a remote run covers the platforms that can be read remotely; a local run skips a local-only platform whose clone is absent.
  const remote = o.remote || o["remote-url"];
  const ids = o.only ? o.only.split(",") : defaultIds(remote);
  if ((o.repo || o.out || o["remote-url"]) && ids.length !== 1)
    throw new UsageError(
      1,
      "--repo, --out and --remote-url need a single platform: pass --only <id>",
    );
  if (o.check && o.diff)
    throw new UsageError(1, "--check and --diff are exclusive");
  if (o.remote && o.repo)
    throw new UsageError(1, "--remote and --repo are exclusive");
  process.exit(
    await run({
      ids,
      platformsDir: join(ROOT, "platforms"),
      check: o.check,
      diff: o.diff,
      skipMissing: !o.only,
      force: o.force,
      forceJump: o["force-jump"],
      repoFor: (p) =>
        resolve(o.repo ?? join(homedir(), "Spectrum", p.localDir)),
      urlFor: (p) => {
        if (!o.remote && !o["remote-url"]) return null;
        if (p.local)
          throw new UsageError(
            1,
            `${p.id} is read from a local checkout only (--repo): --remote and --remote-url do not apply`,
          );
        return o["remote-url"] ?? p.url;
      },
      ref: o.ref,
      kind: o.kind,
      cli: o.cli && resolve(o.cli),
      tokensJson: o["tokens-json"] && resolve(o["tokens-json"]),
      outFile: o.out && resolve(o.out),
    }),
  );
} catch (e) {
  const flag = String(e?.code).startsWith("ERR_PARSE_ARGS");
  console.error(
    e instanceof UsageError || flag
      ? `${flag ? "usage: " : ""}${e.message}${flag ? " (see tools/platform-usage/README.md)" : ""}`
      : `error: ${e?.code ?? e?.message ?? "failed"}`,
  );
  process.exit(e instanceof UsageError ? e.code : 1);
}
