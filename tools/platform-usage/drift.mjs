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
import { defaultIds } from "./lib/usage/platforms.mjs";
import {
  MAX_AGE_DAYS,
  NEXT_MAX_AGE_DAYS,
  evaluate,
  exitCode,
  formatJson,
  formatTable,
  isDate,
} from "./lib/drift.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

// Exit codes: 0 all current, 2 any newer-release, stale-by-age or no-usage-file (or a skipped clone with --require-all), 1 usage/config, 4 malformed stamp or a tag that is not a version.
try {
  const { values: o } = parseArgs({
    options: {
      only: { type: "string" },
      repo: { type: "string" },
      remote: { type: "boolean" },
      "max-age-days": { type: "string" },
      "next-max-age-days": { type: "string" },
      format: { type: "string", default: "table" },
      now: { type: "string" },
      "require-all": { type: "boolean" },
    },
  });
  const days = (v, def, flag) => {
    if (v === undefined) return def;
    if (!/^\d+$/.test(v) || !Number.isSafeInteger(Number(v)) || Number(v) < 1)
      throw new UsageError(
        1,
        `${flag} must be a positive whole number of days`,
      );
    return Number(v);
  };
  if (!["table", "json"].includes(o.format))
    throw new UsageError(1, "--format must be table or json");
  if (o.now !== undefined && !isDate(o.now))
    throw new UsageError(1, "--now must be YYYY-MM-DD");
  if (o.only !== undefined && o.only.split(",").some((x) => !x))
    throw new UsageError(1, "--only needs platform ids, comma separated");
  const ids = [
    ...new Set(o.only !== undefined ? o.only.split(",") : defaultIds(o.remote)),
  ];
  if (o.repo && ids.length !== 1)
    throw new UsageError(1, "--repo needs a single platform: pass --only <id>");
  if (o.remote && o.repo)
    throw new UsageError(1, "--remote and --repo are exclusive");
  const maxAgeDays = days(o["max-age-days"], MAX_AGE_DAYS, "--max-age-days");
  const nextMaxAgeDays = days(
    o["next-max-age-days"],
    NEXT_MAX_AGE_DAYS,
    "--next-max-age-days",
  );
  const now = o.now ? Date.parse(`${o.now}T00:00:00Z`) : Date.now();
  const rows = evaluate({
    ids,
    platformsDir: join(ROOT, "platforms"),
    repoFor: (p) => resolve(o.repo ?? join(homedir(), "Spectrum", p.localDir)),
    urlFor: (p) => {
      if (!o.remote) return null;
      if (p.local)
        throw new UsageError(
          1,
          `${p.id} is read from a local checkout only (--repo): --remote does not apply`,
        );
      return p.url;
    },
    skipMissing: o.only === undefined,
    maxAgeDays,
    nextMaxAgeDays,
    now,
  });
  const requireAll = Boolean(o["require-all"]);
  const code = exitCode(rows, { requireAll });
  console.log(
    o.format === "json"
      ? formatJson(rows, { now, maxAgeDays, nextMaxAgeDays, requireAll })
      : formatTable(rows),
  );
  process.exit(code);
} catch (e) {
  const flag = String(e?.code).startsWith("ERR_PARSE_ARGS");
  console.error(
    e instanceof UsageError || flag
      ? `${flag ? "usage: " : ""}${e.message}${flag ? " (see tools/platform-usage/README.md)" : ""}`
      : `error: ${e?.code ?? e?.message ?? "failed"}`,
  );
  process.exit(e instanceof UsageError ? e.code : 1);
}
