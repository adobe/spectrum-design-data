// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "ava";
import {
  compactReport,
  latestSnapshot,
  parseHistory,
  toLine,
  upsertHistory,
} from "../lib/history.mjs";
import { buildReport } from "../lib/report.mjs";
import {
  HISTORY_PATH,
  readHistory,
  validateHistoryText,
  writeHistory,
} from "../lib/validate-history.mjs";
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
  const e = { ...entry(), futureSection: { specs: 3 } };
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
  t.throws(() => validateHistoryText("{nope\n"), { message: /not valid JSON/ });
});

test("the committed history file is valid", (t) => {
  const text = readFileSync(HISTORY_PATH, "utf8");
  t.deepEqual(validateHistoryText(text), []);
  t.true(parseHistory(text).length >= 1);
});

const tmp = () => mkdtempSync(join(tmpdir(), "history-"));
const entryAt = (date) =>
  entry({ repoSha: `sha-${date}`, cliVersion: "x 1", date });

test("back-filling an older date sorts it first and never makes it the latest", (t) => {
  let text = upsertHistory("", entryAt("2026-03-01"));
  text = upsertHistory(text, entryAt("2026-01-01"));
  text = upsertHistory(text, entryAt("2026-02-01"));
  const lines = parseHistory(text);
  t.deepEqual(
    lines.map((l) => l.snapshot),
    ["2026-01-01", "2026-02-01", "2026-03-01"],
  );
  t.is(latestSnapshot(lines).snapshot, "2026-03-01");
  t.is(latestSnapshot([...lines].reverse()).snapshot, "2026-03-01");
  t.deepEqual(validateHistoryText(text), []);
  t.true(
    validateHistoryText(`${toLine(lines[2])}\n${toLine(lines[0])}\n`).some(
      (m) => m.includes("not sorted"),
    ),
  );
});

test("equal dates keep file order and undated lines sort last", (t) => {
  const undated = entry({ repoSha: "zzz", cliVersion: "x 1" });
  let text = upsertHistory("", undated);
  text = upsertHistory(text, entryAt("2026-01-01"));
  t.deepEqual(
    parseHistory(text).map((l) => l.snapshot),
    ["2026-01-01", "zzz"],
  );
});

test("pair rows must carry their fields", (t) => {
  for (const key of ["a", "b", "both", "union", "jaccard"]) {
    const e = JSON.parse(JSON.stringify(entry()));
    delete e.pairwise.pairs[0][key];
    t.true(
      validateHistoryText(`${toLine(e)}\n`).some((m) => m.includes(key)),
      key,
    );
  }
});

test("readHistory names the file for a missing file", (t) => {
  const f = join(tmp(), "nope.jsonl");
  const e = t.throws(() => readHistory(f));
  t.true(e.message.startsWith(f));
  t.regex(e.message, /cannot read/);
  t.notRegex(e.message, /^ENOENT/);
});

test("readHistory names the file and line for malformed JSON", (t) => {
  const f = join(tmp(), "h.jsonl");
  writeFileSync(f, `${toLine(entry())}\n{"broken":\n`);
  const e = t.throws(() => readHistory(f));
  t.true(e.message.startsWith(f));
  t.regex(e.message, /line 2 is not valid JSON/);
  t.notRegex(e.message, /position/);
});

test("readHistory names the file, line and field path for a missing field", (t) => {
  const f = join(tmp(), "h.jsonl");
  const e0 = JSON.parse(JSON.stringify(entry()));
  delete e0.platforms.ios.shipped;
  writeFileSync(f, `${toLine(e0)}\n`);
  const e = t.throws(() => readHistory(f));
  t.true(e.message.startsWith(f));
  t.regex(e.message, /line 1: field \/platforms\/ios\/shipped/);
  t.notRegex(e.message, /Cannot read properties/);
});

test("readHistory rejects an empty file and accepts a good one", (t) => {
  const f = join(tmp(), "h.jsonl");
  writeFileSync(f, "\n");
  t.regex(t.throws(() => readHistory(f)).message, /empty/);
  writeFileSync(f, upsertHistory("", entry()));
  t.is(readHistory(f).length, 1);
});

test("writeHistory replaces the file and leaves no temp file", (t) => {
  const d = tmp();
  const f = join(d, "h.jsonl");
  writeHistory(f, "one\n");
  writeHistory(f, "two\n");
  t.is(readFileSync(f, "utf8"), "two\n");
  t.deepEqual(readdirSync(d), ["h.jsonl"]);
});

const schema = JSON.parse(
  readFileSync(
    new URL("../../../platforms/metrics/history.schema.json", import.meta.url),
    "utf8",
  ),
);

// Every key a `required` list names, as a path into a valid line.
const REQUIRED = [
  ...[
    "schemaVersion",
    "snapshot",
    "asOf",
    "liveFoundationRecords",
    "platforms",
    "pairwise",
    "platformLevel",
  ].map((k) => [k]),
  ...["repoSha", "cliVersion"].map((k) => ["asOf", k]),
  ...["pairs", "sharedByAll", "sharedByNone"].map((k) => ["pairwise", k]),
  ...["a", "b", "both", "union", "jaccard"].map((k) => [
    "pairwise",
    "pairs",
    0,
    k,
  ]),
  ...["computed", "members"].map((k) => ["platformLevel", "web", k]),
  ...[
    "asOf",
    "stale",
    "shipped",
    "wireframeApplied",
    "used",
    "deprecatedReliance",
    "recipeGaps",
  ].map((k) => ["platforms", "web-components", k]),
  ...["foundationPin", "sourceRef"].map((k) => [
    "platforms",
    "web-components",
    "asOf",
    k,
  ]),
  ...[
    "live",
    "share",
    "unchanged",
    "overridden",
    "notShipped",
    "platformOnly",
  ].map((k) => ["platforms", "web-components", "shipped", k]),
  ...["liveRecords", "share"].map((k) => [
    "platforms",
    "web-components",
    "used",
    k,
  ]),
  ...[
    "fileName",
    "version",
    "lastModified",
    "matched",
    "valueMismatch",
    "multiModeMismatch",
    "figmaOnly",
    "designDataOnly",
    "compared",
    "share",
  ].map((k) => ["figma", "web", k]),
  ["platforms", "web-components", "shippedSource", "kind"],
  ...[
    "defined",
    "live",
    "deprecatedOnly",
    "otherEntries",
    "notInFoundation",
  ].map((k) => ["platforms", "web-components", "shippedNames", k]),
];

const countRequired = (node) =>
  !node || typeof node !== "object"
    ? 0
    : Object.entries(node).reduce(
        (n, [k, v]) =>
          n +
          (k === "required" && Array.isArray(v) ? v.length : countRequired(v)),
        0,
      );

test("the table of required keys covers every required key in the schema", (t) => {
  t.is(REQUIRED.length, countRequired(schema));
});

test("a line missing any required key is rejected", (t) => {
  for (const path of REQUIRED) {
    const e = JSON.parse(JSON.stringify(entry()));
    t.truthy(e.platformLevel.web, "fixture has a web group");
    let o = e;
    for (const k of path.slice(0, -1)) o = o[k];
    t.true(path.at(-1) in o, path.join("."));
    delete o[path.at(-1)];
    t.true(validateHistoryText(`${toLine(e)}\n`).length > 0, path.join("."));
  }
});

test("the compact entry records the Figma counts per file, additively", (t) => {
  const e = entry();
  t.deepEqual(Object.keys(e.figma), ["ios", "web"]);
  t.deepEqual(e.figma.web, {
    fileName: "S2 / Web",
    version: "222",
    lastModified: "2026-12-03T16:03:50.522Z",
    matched: 80,
    valueMismatch: 10,
    multiModeMismatch: 5,
    figmaOnly: 3,
    designDataOnly: 4,
    skipped: 2,
    compared: 95,
    share: 84.2,
  });
  t.is(e.figma.ios.compared, 105);
  t.is(e.figma.ios.share, 85.7);
  t.false("unstableNames" in e.figma.web);
  t.deepEqual(validateHistoryText(upsertHistory("", e)), []);
  const without = compactReport(buildReport({ ...input, figma: null }));
  t.false("figma" in without);
  t.deepEqual(validateHistoryText(upsertHistory("", without)), []);
});

test("the Figma schema rejects each out-of-bound field, each for its own reason", (t) => {
  const bad = (mutate) => {
    const e = JSON.parse(JSON.stringify(entry()));
    mutate(e.figma.web);
    return validateHistoryText(`${toLine(e)}\n`);
  };
  const says = (errors, k, re) =>
    errors.some((m) => m.includes(`/figma/web/${k} `) && re.test(m));
  for (const k of [
    "matched",
    "valueMismatch",
    "multiModeMismatch",
    "figmaOnly",
    "designDataOnly",
    "skipped",
    "compared",
  ]) {
    t.true(
      says(
        bad((x) => (x[k] = -1)),
        k,
        /must be >= 0/,
      ),
      `${k} below 0`,
    );
    t.true(
      says(
        bad((x) => (x[k] = 1000001)),
        k,
        /must be <= 1000000/,
      ),
      `${k} above the bound`,
    );
    t.true(
      says(
        bad((x) => (x[k] = 1.5)),
        k,
        /must be (integer|null)/,
      ),
      `${k} not an integer`,
    );
    t.true(
      says(
        bad((x) => (x[k] = "5")),
        k,
        /must be (integer|null)/,
      ),
      `${k} a string`,
    );
  }
  t.true(
    says(
      bad((x) => (x.share = 100.1)),
      "share",
      /must be <= 100/,
    ),
  );
  t.true(
    says(
      bad((x) => (x.share = -0.1)),
      "share",
      /must be >= 0/,
    ),
  );
  t.true(
    says(
      bad((x) => (x.fileName = "")),
      "fileName",
      /fewer than 1/,
    ),
  );
  t.true(
    says(
      bad((x) => (x.fileName = "x".repeat(201))),
      "fileName",
      /more than 200/,
    ),
  );
  t.true(
    says(
      bad((x) => (x.version = "9".repeat(65))),
      "version",
      /more than 64/,
    ),
  );
  t.true(
    says(
      bad((x) => (x.lastModified = null)),
      "lastModified",
      /must be string/,
    ),
  );
  t.true(
    says(
      bad((x) => (x.lastModified = "t".repeat(65))),
      "lastModified",
      /more than 64/,
    ),
  );
  const e = JSON.parse(JSON.stringify(entry()));
  e.figma["Bad Id"] = e.figma.web;
  const errors = validateHistoryText(`${toLine(e)}\n`);
  t.true(
    errors.some((m) => /figma/.test(m) && /property name|pattern/.test(m)),
    errors.join("\n"),
  );
  t.false(errors.some((m) => /compared|share/.test(m)));
  const f = JSON.parse(JSON.stringify(entry()));
  f.figma = [];
  t.true(
    validateHistoryText(`${toLine(f)}\n`).some((m) =>
      /field \/figma must be object/.test(m),
    ),
  );
});

test("design data only is null only on a file that does not compute it", (t) => {
  const e = JSON.parse(JSON.stringify(entry()));
  t.is(e.figma.ios.designDataOnly, null);
  t.deepEqual(validateHistoryText(`${toLine(e)}\n`), []);
  e.figma.web.designDataOnly = null;
  t.true(
    validateHistoryText(`${toLine(e)}\n`).some((m) =>
      /web\/designDataOnly is null/.test(m),
    ),
  );
});

test("share must be 100 * matched / compared, to one decimal", (t) => {
  const check = (mutate) => {
    const e = JSON.parse(JSON.stringify(entry()));
    mutate(e.figma.web);
    return validateHistoryText(`${toLine(e)}\n`);
  };
  t.deepEqual(
    check((x) => (x.share = 84.24)),
    [],
  );
  t.true(
    check((x) => (x.share = 3)).some((m) =>
      /\/figma\/web\/share 3 is not 100/.test(m),
    ),
  );
  t.true(check((x) => (x.share = 84.4)).length > 0);
  t.true(
    check((x) =>
      Object.assign(x, {
        matched: 0,
        valueMismatch: 0,
        multiModeMismatch: 0,
        compared: 0,
        share: 50,
      }),
    ).length > 0,
  );
  t.deepEqual(
    check((x) =>
      Object.assign(x, {
        matched: 0,
        valueMismatch: 0,
        multiModeMismatch: 0,
        compared: 0,
        share: 0,
      }),
    ),
    [],
  );
});

test("a Figma line whose compared differs from its parts is rejected", (t) => {
  const e = JSON.parse(JSON.stringify(entry()));
  e.figma.web.compared = 99;
  t.true(
    validateHistoryText(`${toLine(e)}\n`).some((m) =>
      m.includes("/figma/web/compared"),
    ),
  );
});
