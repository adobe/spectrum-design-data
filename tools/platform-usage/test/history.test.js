// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import { readFileSync } from "node:fs";
import test from "ava";
import {
  compactReport,
  parseHistory,
  toLine,
  upsertHistory,
} from "../lib/history.mjs";
import { buildReport } from "../lib/report.mjs";
import { HISTORY_PATH, validateHistoryText } from "../lib/validate-history.mjs";
import { input } from "./fixture.js";

const report = (asOf) => buildReport({ ...input, asOf });
const entry = (
  asOf = { repoSha: "aaa111", cliVersion: "x 1", date: "2026-01-01" },
) => compactReport(report(asOf));

test("compact entry has headline numbers, no timestamps, sorted keys", (t) => {
  const e = entry();
  const web = e.platforms["web-components"];
  t.is(e.snapshot, "2026-01-01");
  t.is(web.shipped.live, 3);
  t.is(web.shipped.share, 75);
  t.is(web.shipped.overridden, 1);
  t.is(web.shipped.unchanged, 2);
  t.is(web.shipped.notShipped, 1);
  t.is(web.shipped.platformOnly, 1);
  t.truthy(web.used.share);
  t.is(e.platforms["react-spectrum"].used, "not measured");
  t.is(e.platforms.ios.deprecatedReliance, "not computed");
  t.true(e.platforms.ios.stale);
  t.is(e.pairwise.pairs.length, 3);
  const line = toLine(e);
  t.false(line.includes("\n"));
  t.is(line, toLine(JSON.parse(line)));
  const keys = Object.keys(JSON.parse(line));
  t.deepEqual(keys, [...keys].sort());
  t.is(line, toLine(entry()));
});

test("snapshot key falls back to the repo commit without a date", (t) => {
  t.is(entry({ repoSha: "bbb222", cliVersion: "x" }).snapshot, "bbb222");
});

test("upsert appends a new snapshot and replaces the same one, never duplicating", (t) => {
  const a = entry();
  const b = entry({ repoSha: "bbb222", cliVersion: "x 1", date: "2026-02-01" });
  let text = upsertHistory("", a);
  text = upsertHistory(text, b);
  t.is(parseHistory(text).length, 2);
  const changed = {
    ...a,
    platforms: {
      ...a.platforms,
      ios: { ...a.platforms.ios, recipeGaps: 99 },
    },
  };
  const again = upsertHistory(text, changed);
  const lines = parseHistory(again);
  t.is(lines.length, 2);
  t.is(lines[0].platforms.ios.recipeGaps, 99);
  t.is(lines[1].snapshot, "2026-02-01");
  t.is(upsertHistory(again, changed), again);
});

test("validation accepts a good file and additive fields", (t) => {
  const e = { ...entry(), figma: { specs: 3 } };
  e.platforms.ios.futureField = 1;
  t.deepEqual(validateHistoryText(upsertHistory("", e)), []);
});

test("validation rejects bad lines", (t) => {
  const good = upsertHistory("", entry());
  const bad = (mutate) => {
    const e = JSON.parse(JSON.stringify(entry()));
    mutate(e);
    return validateHistoryText(`${toLine(e)}\n`);
  };
  t.deepEqual(validateHistoryText(good), []);
  t.true(bad((e) => delete e.pairwise).length > 0);
  t.true(bad((e) => (e.schemaVersion = 2)).length > 0);
  t.true(bad((e) => (e.platforms.ios.shipped.share = 120)).length > 0);
  t.true(bad((e) => (e.asOf.date = "yesterday")).length > 0);
  t.true(validateHistoryText(good + good).some((m) => m.includes("duplicate")));
  t.true(
    validateHistoryText(
      JSON.stringify(entry(), null, 1).replace(/\n/g, " ") + "\n",
    ).some((m) => m.includes("canonical")),
  );
  t.true(
    validateHistoryText(good.trimEnd()).some((m) => m.includes("newline")),
  );
  t.throws(() => validateHistoryText("{nope\n"), { message: /not JSON/ });
});

test("the committed history file is valid", (t) => {
  const text = readFileSync(HISTORY_PATH, "utf8");
  t.deepEqual(validateHistoryText(text), []);
  t.true(parseHistory(text).length >= 1);
});
