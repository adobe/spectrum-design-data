// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync as realRename,
  statSync,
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
  writeHistory,
} from "../lib/validate-history.mjs";
import { input } from "./fixture.js";

const REPORT = join(dirname(fileURLToPath(import.meta.url)), "../report.mjs");
const asOf = (date) => ({ repoSha: `sha-${date}`, cliVersion: "x 1", date });
const report = (date) => buildReport({ ...input, asOf: asOf(date) });
const entry = (date) => compactReport(report(date));

const setup = () => {
  const dir = mkdtempSync(join(tmpdir(), "hist-cmd-"));
  const reportFile = join(dir, "report.json");
  writeFileSync(reportFile, JSON.stringify(report("2026-02-01")));
  return { dir, reportFile, history: join(dir, "metrics", "history.jsonl") };
};

const run = ({ reportFile, history }) =>
  spawnSync(
    process.execPath,
    [REPORT, "history", "--from-report", reportFile, "--history", history],
    { encoding: "utf8" },
  );

const good = () => `${toLine(entry("2026-01-01"))}\n`;
const clean = (t, r, file, pattern) => {
  t.is(r.status, 1);
  t.true(r.stderr.includes(file), r.stderr);
  t.regex(r.stderr, pattern);
  t.notRegex(r.stderr, /\n\s+at /);
  t.notRegex(r.stderr, /node:internal|Node\.js v/);
};

test("command: a missing history file is created", (t) => {
  const s = setup();
  const r = run(s);
  t.is(r.status, 0, r.stderr);
  t.is(readHistory(s.history).length, 1);
  t.deepEqual(readdirSync(dirname(s.history)), ["history.jsonl"]);
});

test("command: appends to a good file and re-running replaces the line", (t) => {
  const s = setup();
  mkdirSync(dirname(s.history), { recursive: true });
  writeFileSync(s.history, good());
  t.is(run(s).status, 0);
  t.is(run(s).status, 0);
  t.deepEqual(
    readHistory(s.history).map((l) => l.snapshot),
    ["2026-01-01", "2026-02-01"],
  );
});

const bad = [
  ["empty", "\n", /empty/],
  ["malformed", `${good()}{"broken":\n`, /line 2 is not valid JSON/],
  ["null line", `${good()}null\n`, /line 2 is not a JSON object/],
  ["wrong type", `${good()}[1]\n`, /line 2 is not a JSON object/],
  ["string line", `"x"\n`, /line 1 is not a JSON object/],
];
for (const [name, content, pattern] of bad) {
  test(`command: a ${name} history file fails cleanly and is left untouched`, (t) => {
    const s = setup();
    mkdirSync(dirname(s.history), { recursive: true });
    writeFileSync(s.history, content);
    const r = run(s);
    clean(t, r, s.history, pattern);
    t.is(readFileSync(s.history, "utf8"), content);
    t.false(existsSync(`${s.history}.lock`));
  });
}

test("command: a line missing a field names the file, line and field path", (t) => {
  const s = setup();
  const e = JSON.parse(JSON.stringify(entry("2026-01-01")));
  delete e.platforms.ios.shipped;
  mkdirSync(dirname(s.history), { recursive: true });
  writeFileSync(s.history, `${toLine(e)}\n`);
  clean(t, run(s), s.history, /line 1: field \/platforms\/ios\/shipped/);
});

test("command: an unreadable report file fails cleanly", (t) => {
  const s = setup();
  const r = run({ ...s, reportFile: join(s.dir, "nope.json") });
  clean(t, r, "nope.json", /cannot read the report JSON/);
});

const tmpDir = () => mkdtempSync(join(tmpdir(), "hist-io-"));

test("write goes through a temp file and a rename", (t) => {
  const dir = tmpDir();
  const file = join(dir, "h.jsonl");
  writeFileSync(file, "old\n");
  const calls = [];
  writeHistory(file, "new\n", {
    writeFileSync: (p, d) => {
      calls.push(["write", p]);
      t.not(p, file);
      t.is(readFileSync(file, "utf8"), "old\n");
      writeFileSync(p, d);
    },
    renameSync: (a, b) => {
      calls.push(["rename", a, b]);
      t.is(readFileSync(file, "utf8"), "old\n");
      return realRename(a, b);
    },
  });
  t.is(calls[0][0], "write");
  t.is(calls[1][0], "rename");
  t.is(calls[1][1], calls[0][1]);
  t.is(calls[1][2], file);
  t.is(readFileSync(file, "utf8"), "new\n");
});

test("a failed rename leaves the target byte-identical and removes the temp file", (t) => {
  const dir = tmpDir();
  const file = join(dir, "h.jsonl");
  writeFileSync(file, "old\n");
  const err = t.throws(() =>
    writeHistory(file, "new\n", {
      renameSync: () => {
        throw new Error("disk full");
      },
    }),
  );
  t.is(err.message, "disk full");
  t.is(readFileSync(file, "utf8"), "old\n");
  t.deepEqual(readdirSync(dir), ["h.jsonl"]);
});

test("a failed write removes the partial temp file", (t) => {
  const dir = tmpDir();
  const file = join(dir, "h.jsonl");
  writeFileSync(file, "old\n");
  t.throws(() =>
    writeHistory(file, "new\n", {
      writeFileSync: (p) => {
        writeFileSync(p, "par");
        throw new Error("no space");
      },
    }),
  );
  t.deepEqual(readdirSync(dir), ["h.jsonl"]);
  t.is(readFileSync(file, "utf8"), "old\n");
});

test("lock: a held lock stops a second write and is not removed by it", (t) => {
  const dir = tmpDir();
  const file = join(dir, "h.jsonl");
  const release = acquireLock(file);
  const e = t.throws(() => appendHistory(file, entry("2026-01-01")));
  t.regex(e.message, /another history write is in progress/);
  t.true(e.message.includes(`${file}.lock`));
  t.true(existsSync(`${file}.lock`));
  t.false(existsSync(file));
  release();
  t.false(existsSync(`${file}.lock`));
  appendHistory(file, entry("2026-01-01"));
  t.is(readHistory(file).length, 1);
});

test("lock: is removed after a failure", (t) => {
  const dir = tmpDir();
  const file = join(dir, "h.jsonl");
  writeFileSync(file, "{nope\n");
  t.throws(() => appendHistory(file, entry("2026-01-01")));
  t.false(existsSync(`${file}.lock`));
});

test("lock: a stale lock is replaced, a fresh one is not", (t) => {
  const dir = tmpDir();
  const file = join(dir, "h.jsonl");
  writeFileSync(`${file}.lock`, "999\n");
  t.throws(() => appendHistory(file, entry("2026-01-01")), {
    message: /in progress/,
  });
  const old = new Date(Date.now() - 10 * 60_000);
  utimesSync(`${file}.lock`, old, old);
  t.true(statSync(`${file}.lock`).mtimeMs < Date.now() - 60_000);
  appendHistory(file, entry("2026-01-01"));
  t.is(readHistory(file).length, 1);
  t.false(existsSync(`${file}.lock`));
});
