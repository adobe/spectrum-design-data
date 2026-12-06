#!/usr/bin/env node
// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { FILES } from "./lib/figma.mjs";
import { FigmaError, makeClient, parseValue } from "./lib/figma-http.mjs";
import { run } from "./lib/figma-run.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

// Exit codes: 0 unchanged, 2 changed (--check), 1 usage/config, 3 network/HTTP, 4 malformed response.
try {
  const { values: opt } = parseArgs({
    options: {
      check: { type: "boolean" },
      force: { type: "boolean" },
      only: { type: "string" },
      "token-file": { type: "string" },
    },
  });
  const token = readToken(opt["token-file"]);
  const request = makeClient({ token });
  const ids = opt.only ? opt.only.split(",") : Object.keys(FILES);
  process.exit(
    await run({
      request,
      ids,
      check: opt.check,
      force: opt.force,
      outDir: join(ROOT, "platforms/figma"),
    }),
  );
} catch (e) {
  console.error(
    e instanceof FigmaError ? e.message : `error: ${e?.code ?? "failed"}`,
  );
  process.exit(e instanceof FigmaError ? e.code : 1);
}

// FIGMA_TOKEN from the environment, else a `FIGMA_TOKEN=` line in --token-file. Never echoed.
function readToken(file) {
  if (process.env.FIGMA_TOKEN !== undefined) return process.env.FIGMA_TOKEN;
  if (file && existsSync(file)) {
    const m = readFileSync(file, "utf8").match(
      /^\s*(?:export\s+)?FIGMA_TOKEN\s*=\s*(.*)$/m,
    );
    if (m) return parseValue(m[1]);
  }
  throw new FigmaError(
    1,
    "FIGMA_TOKEN is not set and no usable --token-file was given",
  );
}
