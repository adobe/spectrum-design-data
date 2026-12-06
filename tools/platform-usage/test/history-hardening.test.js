// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import { spawn } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  openSync as openReal,
  statSync,
  readdirSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "ava";
import { compactReport, toLine } from "../lib/history.mjs";
import { buildReport } from "../lib/report.mjs";
import {
  acquireLock,
  appendHistory,
  readHistory,
  validateHistoryText,
  writeHistory,
} from "../lib/validate-history.mjs";
import { input } from "./fixture.js";

const here = dirname(fileURLToPath(import.meta.url));
const report = (date) =>
  buildReport({
    ...input,
    asOf: { repoSha: `sha-${date}`, cliVersion: "x 1", date },
  });
const entry = (date = "2026-01-01") => compactReport(report(date));
const clone = (o) => JSON.parse(JSON.stringify(o));
const tmp = () => mkdtempSync(join(tmpdir(), "hist-hard-"));
const errorsFor = (e) => validateHistoryText(`${toLine(e)}\n`);

const P = ["platforms", "web-components"];
const BOUNDS = [
  [
    ["platformLevel", "web", "unionShare"],
    [999, -1],
  ],
  [
    ["platformLevel", "web", "intersectionShare"],
    [-5, 100.5],
  ],
  [
    ["platformLevel", "web", "union"],
    [-1, 1.5],
  ],
  [["platformLevel", "web", "intersection"], [-1]],
  [
    [...P, "valueDifferences", "names"],
    [-10, 1.5],
  ],
  [
    [...P, "valueDifferences", "unstableNames"],
    [-1, 2.5],
  ],
  [
    [...P, "deprecatedReliance", "deprecatedOnly"],
    [-3.5, -3],
  ],
  [
    [...P, "shipped", "share"],
    [120, -1],
  ],
  [[...P, "shipped", "live"], [-1]],
  [[...P, "shipped", "unchanged"], [-1]],
  [[...P, "shipped", "overridden"], [-1]],
  [[...P, "shipped", "notShipped"], [-1]],
  [[...P, "shipped", "platformOnly"], [-1]],
  [
    [...P, "used", "share"],
    [101, -1],
  ],
  [[...P, "used", "liveRecords"], [-1]],
  [[...P, "wireframeApplied"], [-1]],
  [
    [...P, "recipeGaps"],
    [-1, 1.5],
  ],
  [
    ["pairwise", "pairs", 0, "jaccard"],
    [1.5, -0.1],
  ],
  [["pairwise", "pairs", 0, "both"], [-1]],
  [["pairwise", "pairs", 0, "union"], [-1]],
  [["pairwise", "sharedByAll"], [-1]],
  [["pairwise", "sharedByNone"], [-1]],
  [["liveFoundationRecords"], [-1]],
  [["asOf", "liveNonWireframeFoundationRecords"], [-1]],
];

const set = (e, path, v) => {
  let o = e;
  for (const k of path.slice(0, -1)) o = o[k];
  o[path.at(-1)] = v;
  return e;
};

test("every count and share has a bound; one failing line per bound", (t) => {
  const base = entry();
  t.deepEqual(errorsFor(base), []);
  for (const [path, bad] of BOUNDS) {
    for (const v of bad) {
      const e = set(clone(base), path, v);
      t.true(errorsFor(e).length > 0, `${path.join(".")} = ${v}`);
    }
  }
});

test("the bounds accept their edges", (t) => {
  const e = clone(entry());
  set(e, ["platformLevel", "web", "unionShare"], 100);
  set(e, ["platformLevel", "web", "intersectionShare"], 0);
  set(e, [...P, "shipped", "share"], 100);
  set(e, ["pairwise", "pairs", 0, "jaccard"], 1);
  set(e, [...P, "valueDifferences", "names"], 0);
  t.deepEqual(errorsFor(e), []);
});

test("platform keys are restricted to a safe pattern", (t) => {
  for (const bad of [
    "<script>alert(1)</script>",
    "Bad",
    "a b",
    "",
    '"x',
    "-a",
  ]) {
    const e = clone(entry());
    e.platforms[bad] = e.platforms.ios;
    t.true(errorsFor(e).length > 0, `platforms key ${bad}`);
    const g = clone(entry());
    g.platformLevel[bad] = g.platformLevel.web;
    t.true(errorsFor(g).length > 0, `platformLevel key ${bad}`);
    const a = clone(entry());
    a.pairwise.pairs[0].a = bad;
    t.true(errorsFor(a).length > 0, `pair a ${bad}`);
    const m = clone(entry());
    m.platformLevel.web.members = [bad];
    t.true(errorsFor(m).length > 0, `members ${bad}`);
    const x = clone(entry());
    x.platformLevel.web.missing = [bad];
    t.true(errorsFor(x).length > 0, `missing ${bad}`);
    const y = clone(entry());
    y.platformLevel.web.staleMembers = [bad];
    t.true(errorsFor(y).length > 0, `staleMembers ${bad}`);
  }
});

test("error line numbers count blank lines", (t) => {
  const bad = clone(entry("2026-01-01"));
  delete bad.platforms.ios.shipped;
  const text = `\n${toLine(bad)}\n`;
  t.true(validateHistoryText(text).some((m) => m.startsWith("line 2:")));
  const a = entry("2026-01-01");
  const dup = `\n\n${toLine(a)}\n${toLine(a)}\n`;
  t.true(
    validateHistoryText(dup).some((m) => m.startsWith("line 4: duplicate")),
  );
  const pretty = `\n${JSON.stringify(a)}\n`;
  t.true(
    validateHistoryText(pretty).some((m) =>
      m.startsWith("line 2: not in canonical"),
    ),
  );
});

test("two processes racing for a stale lock: exactly one wins", async (t) => {
  for (let round = 0; round < 8; round++) {
    const dir = tmp();
    const file = join(dir, "h.jsonl");
    const lock = `${file}.lock`;
    writeFileSync(lock, "dead-owner\n");
    const old = new Date(Date.now() - 10 * 60_000);
    utimesSync(lock, old, old);
    const go = join(dir, "go");
    const run = () =>
      new Promise((resolve) => {
        const c = spawn(process.execPath, [
          join(here, "lock-child.mjs"),
          file,
          go,
        ]);
        let out = "";
        c.stdout.on("data", (d) => (out += d));
        c.on("close", () => resolve(out.trim()));
      });
    const both = [run(), run()];
    await new Promise((r) => setTimeout(r, 300));
    writeFileSync(go, "");
    const results = (await Promise.all(both)).sort();
    t.deepEqual(results, ["lost", "won"], `round ${round}`);
    t.false(existsSync(lock));
    t.false(existsSync(`${lock}.takeover`));
  }
});

test("a fresh lock is never taken, and the default stale age is 60 seconds", (t) => {
  const dir = tmp();
  const file = join(dir, "h.jsonl");
  const lock = `${file}.lock`;
  writeFileSync(lock, "x\n");
  const age = (s) => {
    const d = new Date(Date.now() - s * 1000);
    utimesSync(lock, d, d);
  };
  age(30);
  t.throws(() => acquireLock(file), { message: /in progress/ });
  age(120);
  const release = acquireLock(file);
  t.true(existsSync(lock));
  release();
  t.false(existsSync(lock));
});

test("only the owner removes the lock", (t) => {
  const dir = tmp();
  const file = join(dir, "h.jsonl");
  const release = acquireLock(file);
  writeFileSync(`${file}.lock`, "someone-else\n");
  release();
  t.true(existsSync(`${file}.lock`));
});

test("a lock that vanishes during the check is not an error", (t) => {
  const dir = tmp();
  const file = join(dir, "h.jsonl");
  let first = true;
  const release = acquireLock(file, {
    openSync: (p, f) => {
      if (first) {
        first = false;
        const e = new Error("exists");
        e.code = "EEXIST";
        throw e;
      }
      return openReal(p, f);
    },
  });
  t.true(existsSync(`${file}.lock`));
  release();
});

test("an unexpected open error is rethrown as is", (t) => {
  const file = join(tmp(), "h.jsonl");
  const e = t.throws(() =>
    acquireLock(file, {
      openSync: () => {
        const err = new Error("denied");
        err.code = "EACCES";
        throw err;
      },
    }),
  );
  t.is(e.code, "EACCES");
});

test("a snapshot that would make the history invalid is refused and nothing is written", (t) => {
  const file = join(tmp(), "h.jsonl");
  appendHistory(file, entry("2026-01-01"));
  const before = readHistory(file);
  const bad = clone(entry("2026-02-01"));
  bad.platforms.ios.shipped.share = 500;
  const e = t.throws(() => appendHistory(file, bad));
  t.regex(e.message, /makes the history invalid/);
  t.deepEqual(readHistory(file), before);
  t.false(existsSync(`${file}.lock`));
});

test("the temp file name carries the process id", (t) => {
  const dir = tmp();
  const file = join(dir, "h.jsonl");
  let seen;
  writeHistory(file, "x\n", {
    writeFileSync: (p, d) => {
      seen = p;
      writeFileSync(p, d);
    },
  });
  t.is(seen, `${file}.${process.pid}.tmp`);
  t.deepEqual(readdirSync(dir), ["h.jsonl"]);
});

test("an old report without overriddenLive cannot give a negative unchanged count", (t) => {
  const r = JSON.parse(JSON.stringify(report("2026-01-01")));
  const m = r.platforms["web-components"].metrics;
  delete m.overriddenLive;
  m.overridden = m.shippedLive + 5;
  const e = compactReport(r).platforms["web-components"].shipped;
  t.is(e.overridden, m.shippedLive);
  t.is(e.unchanged, 0);
});

test("a takeover re-checks the age inside the mutex and never deletes a fresh lock", (t) => {
  const file = join(tmp(), "h.jsonl");
  const ownerRelease = acquireLock(file);
  let calls = 0;
  const e = t.throws(() =>
    acquireLock(file, {
      // the first look sees an old lock, as a contender that raced an owner would
      statSync: (p) => {
        calls++;
        const st = statSync(p);
        return calls === 1 ? { mtimeMs: st.mtimeMs - 10 * 60_000 } : st;
      },
    }),
  );
  t.regex(e.message, /in progress/);
  t.true(existsSync(`${file}.lock`));
  ownerRelease();
  t.false(existsSync(`${file}.lock`));
});

test("while another run holds the takeover mutex, a stale lock is left alone", (t) => {
  const file = join(tmp(), "h.jsonl");
  const lock = `${file}.lock`;
  writeFileSync(lock, "dead\n");
  const old = new Date(Date.now() - 10 * 60_000);
  utimesSync(lock, old, old);
  mkdirSync(`${lock}.takeover`);
  t.throws(() => acquireLock(file), { message: /in progress/ });
  t.true(existsSync(lock));
});
