#!/usr/bin/env node
// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { format, resolveConfig } from "prettier";
import { FILES, extract, inputHash } from "./lib/figma.mjs";
import { makeClient } from "./lib/figma-http.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = join(ROOT, "platforms/figma");
const DEFAULT_ENV = join(homedir(), "repos/spectrum-design-data/.env");

const { values: opt } = parseArgs({
  options: {
    check: { type: "boolean" },
    force: { type: "boolean" },
    only: { type: "string" },
    "env-file": { type: "string" },
  },
});

function readToken() {
  if (process.env.FIGMA_TOKEN) return process.env.FIGMA_TOKEN;
  const f = opt["env-file"] ?? DEFAULT_ENV;
  if (existsSync(f)) {
    const m = readFileSync(f, "utf8").match(
      /^\s*(?:export\s+)?FIGMA_TOKEN\s*=\s*(.*?)\s*$/m,
    );
    if (m) return m[1].replace(/^(["'])(.*)\1$/, "$2");
  }
  console.error("FIGMA_TOKEN not set and not found in the env file.");
  process.exit(1);
}

const request = makeClient({ token: readToken() });
const ids = opt.only ? opt.only.split(",") : Object.keys(FILES);
let changed = false;

for (const id of ids) {
  const { key, rule } = FILES[id] ?? {};
  if (!key) {
    console.error(`unknown platform: ${id}`);
    process.exit(1);
  }
  const { file } = await request(`/v1/files/${key}/meta`);
  const { meta } = await request(`/v1/files/${key}/variables/local`);
  const path = join(OUT, `${id}.figma.json`);
  const prev = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : null;
  const hash = inputHash(meta, rule);
  const same = !opt.force && prev?.contentHash === hash;
  const stamp = `version ${file.version} lastModified ${file.last_touched_at}`;
  if (same) {
    console.log(`${id}: unchanged (${stamp})`);
    continue;
  }
  changed = true;
  if (opt.check) {
    console.log(`${id}: CHANGED (${stamp})`);
    continue;
  }
  const out = extract(meta, {
    platform: id,
    rule,
    source: {
      fileKey: key,
      fileName: file.name,
      version: file.version,
      lastModified: file.last_touched_at,
    },
  });
  mkdirSync(OUT, { recursive: true });
  // Format as the repo's prettier does, so a forced rerun of an unchanged file is byte-identical to the committed one.
  const cfg = (await resolveConfig(path)) ?? {};
  writeFileSync(
    path,
    await format(JSON.stringify(out), { ...cfg, filepath: path }),
  );
  const c = out.counts;
  console.log(
    `${id}: written ${c.names} names, ${c.unresolvedRemoteAliases} unresolved remote aliases (${stamp})`,
  );
}
process.exit(opt.check && changed ? 2 : 0);
