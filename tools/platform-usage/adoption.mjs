// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import { parseArgs } from "node:util";
import {
  ADOPTION_PATH,
  AdoptionError,
  describeError,
  makeSearch,
  normalizeOrgs,
  resolveOut,
  validDate,
  runAdoption,
} from "./lib/adoption.mjs";

// Exit codes: 0 unchanged (or written), 2 changed (--check, --dry-run), 1 usage/config, 3 network/HTTP, 4 malformed.
try {
  const { values: opt } = parseArgs({
    options: {
      check: { type: "boolean" },
      "dry-run": { type: "boolean" },
      list: { type: "boolean" },
      date: { type: "string" },
      org: { type: "string", multiple: true },
      out: { type: "string" },
      "max-pages": { type: "string" },
      "interval-ms": { type: "string" },
    },
  });
  const date = opt.date ?? new Date().toISOString().slice(0, 10);
  if (!validDate(date)) throw new AdoptionError(1, "--date must be YYYY-MM-DD");
  const maxPages = Number(opt["max-pages"] ?? 10);
  if (!Number.isInteger(maxPages) || maxPages < 1 || maxPages > 10)
    throw new AdoptionError(1, "--max-pages must be 1 to 10");
  const interval = opt["interval-ms"] ?? "7000";
  if (!/^\d+$/.test(interval))
    throw new AdoptionError(1, "--interval-ms must be a whole number >= 0");
  const intervalMs = Number(interval);
  const orgs = normalizeOrgs(opt.org ?? []);
  const file = opt.out === undefined ? ADOPTION_PATH : resolveOut(opt.out);
  const { diff, text, names } = await runAdoption({
    search: makeSearch({ intervalMs }),
    file,
    date,
    orgs,
    maxPages,
    check: opt.check,
    dryRun: opt["dry-run"],
  });
  if (opt["dry-run"]) process.stdout.write(text);
  if (opt.list)
    for (const [id, list] of Object.entries(names))
      console.log(`${id}\n${list.map((n) => `  ${n}`).join("\n")}`);
  if (diff && (opt.check || opt["dry-run"])) {
    console.error("adoption counts differ from the committed file");
    process.exit(2);
  }
  process.exit(0);
} catch (e) {
  const { message, code } = describeError(e);
  console.error(message);
  process.exit(code);
}
