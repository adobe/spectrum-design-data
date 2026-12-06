#!/usr/bin/env node
// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language

import test from "ava";
import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { UsageError } from "../lib/usage/common.mjs";
import {
  MAX_AGE_DAYS,
  NEXT_MAX_AGE_DAYS,
  SCHEMA_VERSION,
  evaluate,
  exitCode,
  formatJson,
  formatTable,
  isDate,
  readStamp,
} from "../lib/drift.mjs";
import { PLATFORMS } from "../lib/usage/run.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const DRIFT = join(HERE, "..", "drift.mjs");
const NOW = Date.parse("2026-12-06T00:00:00Z");
const SHA = "a".repeat(40);
const ENV = {
  GIT_AUTHOR_NAME: "t",
  GIT_AUTHOR_EMAIL: "t@example.com",
  GIT_COMMITTER_NAME: "t",
  GIT_COMMITTER_EMAIL: "t@example.com",
};

const tmp = () => mkdtempSync(join(tmpdir(), "drift-"));
const clean = (d) => rmSync(d, { recursive: true, force: true });

// A fake clone with the given tags.
function clone(dir, tags) {
  mkdirSync(dir, { recursive: true });
  const g = (...a) =>
    execFileSync("git", ["-C", dir, ...a], {
      env: { ...process.env, ...ENV },
      stdio: "ignore",
    });
  g("init", "-q");
  g("commit", "-q", "--allow-empty", "-m", "x");
  for (const t of tags) g("tag", t);
  return dir;
}

function usage(
  platformsDir,
  id,
  { ref, date, repo, kind = "release", file = "usage.json", sha = SHA },
) {
  mkdirSync(join(platformsDir, id), { recursive: true });
  writeFileSync(
    join(platformsDir, id, file),
    JSON.stringify({
      source: { repo: repo ?? PLATFORMS[id].repo, ref, sha, kind, date },
    }),
  );
}

// ios fixture: stamped 2.7.0 on 2026-11-17 (19 days old at NOW).
function setup(tags, stamp = {}) {
  const d = tmp();
  const platformsDir = join(d, "platforms");
  usage(platformsDir, "ios", { ref: "2.7.0", date: "2026-11-17", ...stamp });
  const repo = clone(join(d, "ios"), tags);
  const run = (extra = {}) =>
    evaluate({
      ids: ["ios"],
      platformsDir,
      repoFor: () => repo,
      urlFor: () => null,
      now: NOW,
      ...extra,
    });
  return { d, platformsDir, repo, run };
}

test("same tag, young: current, exit 0", (t) => {
  const { d, run } = setup(["2.6.0", "2.7.0"]);
  const [r] = run();
  t.is(r.status, "current");
  t.is(r.latestTag, "2.7.0");
  t.is(r.ageDays, 19);
  t.is(exitCode([r]), 0);
  clean(d);
});

test("newer tag: newer-release, exit 2", (t) => {
  const { d, run } = setup(["2.7.0", "2.8.0"]);
  const [r] = run();
  t.is(r.status, "newer-release");
  t.is(r.latestTag, "2.8.0");
  t.is(exitCode([r]), 2);
  clean(d);
});

test("tag order is semver, not text (2.10.0 beats 2.9.0)", (t) => {
  const { d, run } = setup(["2.9.0", "2.10.0"], { ref: "2.9.0" });
  t.is(run()[0].status, "newer-release");
  clean(d);
});

test("stamp ahead of the clone's newest tag is current", (t) => {
  const { d, run } = setup(["2.6.0"]);
  t.is(run()[0].status, "current");
  clean(d);
});

test("an unchanged release is current however old the stamp is", (t) => {
  const { d, run } = setup(["2.7.0"], { date: "2025-01-01" });
  const [r] = run();
  t.true(r.ageDays > 300);
  t.is(r.status, "current");
  t.is(exitCode([r]), 0);
  clean(d);
});

test("a clone with no release tags falls back to the stamp age; threshold configurable and inclusive", (t) => {
  const { d, run } = setup([], { date: "2026-10-01" });
  const [r] = run();
  t.is(r.latestTag, null);
  t.is(r.ageDays, 66);
  t.is(r.status, "stale-by-age");
  t.is(run({ maxAgeDays: 66 })[0].status, "current");
  t.is(run({ maxAgeDays: 65 })[0].status, "stale-by-age");
  clean(d);
});

test("newer-release wins over an old next snapshot", (t) => {
  const { d, platformsDir, run } = setup(["2.7.0", "2.8.0"]);
  usage(platformsDir, "ios", {
    ref: "main",
    kind: "next",
    date: "2026-10-01",
    file: "usage.next.json",
  });
  t.is(run()[0].status, "newer-release");
  clean(d);
});

test("an old next snapshot makes a current platform stale-by-age; a young one does not", (t) => {
  const { d, platformsDir, run } = setup(["2.7.0"]);
  usage(platformsDir, "ios", {
    ref: "main",
    kind: "next",
    date: "2026-11-01",
    file: "usage.next.json",
  });
  const [r] = run();
  t.is(r.next.ageDays, 35);
  t.is(r.status, "stale-by-age");
  t.is(run({ nextMaxAgeDays: 40 })[0].status, "current");
  t.is(run({ nextMaxAgeDays: 35 })[0].status, "current");
  t.is(run({ nextMaxAgeDays: 34 })[0].status, "stale-by-age");
  usage(platformsDir, "ios", {
    ref: "main",
    kind: "next",
    date: "2026-12-01",
    file: "usage.next.json",
  });
  t.is(run()[0].status, "current");
  clean(d);
});

test("no clone: skipped row without --only, error with --only, never counts for the exit code", (t) => {
  const { d, run } = setup([]);
  const none = join(d, "missing");
  const [r] = run({ repoFor: () => none, skipMissing: true });
  t.is(r.status, "no-clone");
  t.is(r.latestTag, null);
  const e = t.throws(() => run({ repoFor: () => none }), {
    instanceOf: UsageError,
  });
  t.is(e.code, 1);
  t.is(exitCode([r, { status: "current" }]), 0);
  t.is(exitCode([r, { status: "newer-release" }]), 2);
  t.is(exitCode([{ status: "current" }, { status: "stale-by-age" }]), 2);
  t.is(t.throws(() => exitCode([r])).code, 1);
  clean(d);
});

test("no usage file: no-usage-file, exit 2, no clone needed", (t) => {
  const { d, platformsDir, run } = setup(["2.7.0"]);
  rmSync(join(platformsDir, "ios", "usage.json"));
  const [r] = run({ repoFor: () => join(d, "nope"), skipMissing: true });
  t.is(r.status, "no-usage-file");
  t.is(exitCode([r]), 2);
  clean(d);
});

test("tags that are not release tags count as no tags", (t) => {
  const { d, run } = setup(["not-a-release"]);
  t.is(run()[0].latestTag, null);
  clean(d);
});

test("malformed stamps exit 4", (t) => {
  const bad = [
    { date: "2026-13-40" },
    { date: "yesterday" },
    { sha: "abc" },
    { kind: "beta" },
    { ref: "" },
    { repo: "someone/else" },
  ];
  for (const b of bad) {
    const { d, run } = setup(["2.7.0"], b);
    t.is(
      t.throws(() => run(), { instanceOf: UsageError }).code,
      4,
      JSON.stringify(b),
    );
    clean(d);
  }
  const { d, platformsDir } = setup(["2.7.0"]);
  writeFileSync(join(platformsDir, "ios", "usage.json"), "{");
  t.is(
    t.throws(() =>
      readStamp(join(platformsDir, "ios", "usage.json"), PLATFORMS.ios),
    ).code,
    4,
  );
  writeFileSync(join(platformsDir, "ios", "usage.json"), "{}");
  t.is(
    t.throws(() =>
      readStamp(join(platformsDir, "ios", "usage.json"), PLATFORMS.ios),
    ).code,
    4,
  );
  clean(d);
});

test("unknown platform is a usage error", (t) => {
  t.is(
    t.throws(() =>
      evaluate({
        ids: ["nope"],
        platformsDir: "x",
        repoFor: () => "",
        urlFor: () => null,
      }),
    ).code,
    1,
  );
});

test("table and json are deterministic and carry every column", (t) => {
  const { d, run } = setup(["2.7.0", "2.8.0"]);
  const rows = run();
  const table = formatTable(rows);
  t.is(table, formatTable(run()));
  t.snapshot(table);
  const json = formatJson(rows, {
    now: NOW,
    maxAgeDays: 45,
    nextMaxAgeDays: 14,
  });
  t.is(
    json,
    formatJson(run(), { now: NOW, maxAgeDays: 45, nextMaxAgeDays: 14 }),
  );
  const doc = JSON.parse(json);
  t.is(doc.exit, 2);
  t.is(doc.asOf, "2026-12-06");
  t.deepEqual(Object.keys(doc.platforms[0]), [
    "id",
    "status",
    "ref",
    "date",
    "latestTag",
    "ageDays",
    "next",
  ]);
  t.false(json.includes(d));
  clean(d);
});

test("run does not write anything", (t) => {
  const { d, platformsDir, run } = setup(["2.7.0"]);
  const before = execFileSync(
    "find",
    [d, "-type", "f", "-newer", platformsDir],
    { encoding: "utf8" },
  );
  run();
  const after = execFileSync(
    "find",
    [d, "-type", "f", "-newer", platformsDir],
    { encoding: "utf8" },
  );
  t.is(before, after);
  clean(d);
});

// The committed usage files are all well formed stamps.
test("committed usage.json stamps parse", (t) => {
  const platformsDir = join(HERE, "..", "..", "..", "platforms");
  for (const id of Object.keys(PLATFORMS))
    t.truthy(
      readStamp(join(platformsDir, id, "usage.json"), PLATFORMS[id]).ref,
    );
});

test("CLI with an empty HOME skips every clone and exits 1", (t) => {
  const home = tmp();
  const r = spawnSync("node", [DRIFT, "--now", "2026-12-06"], {
    encoding: "utf8",
    env: { ...process.env, HOME: home, USERPROFILE: home },
  });
  t.is(r.status, 1);
  t.regex(r.stderr, /no platform could run/);
  clean(home);
});

test("CLI: json, usage errors and the mobile --remote refusal", (t) => {
  const home = tmp();
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  const run = (...a) =>
    spawnSync("node", [DRIFT, ...a], { encoding: "utf8", env });
  t.is(run("--format", "xml").status, 1);
  t.is(run("--now", "tomorrow").status, 1);
  t.is(run("--max-age-days", "-3").status, 1);
  t.is(run("--bogus").status, 1);
  t.is(run("--repo", "/x").status, 1);
  t.is(run("--only", "ios", "--remote").status, 1);
  t.is(run("--only", "ios").status, 1);
  clean(home);
});

test("CLI end to end against a fake clone (table, json, exit codes)", (t) => {
  const home = tmp();
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  // The fake clone carries the committed iOS stamp's own tag, so it is current.
  const stamp = JSON.parse(
    execFileSync(
      "cat",
      [join(HERE, "..", "..", "..", "platforms", "ios", "usage.json")],
      { encoding: "utf8" },
    ),
  ).source;
  const repo = clone(join(home, "c"), [stamp.ref]);
  const base = ["--only", "ios", "--repo", repo];
  const day = Date.parse(`${stamp.date}T00:00:00Z`) + 86400000;
  const now = new Date(day).toISOString().slice(0, 10);
  const ok = spawnSync(
    "node",
    [DRIFT, ...base, "--now", now, "--format", "json"],
    { encoding: "utf8", env },
  );
  t.is(ok.status, 0);
  t.is(JSON.parse(ok.stdout).platforms[0].id, "ios");
  const aged = spawnSync("node", [DRIFT, ...base, "--now", "2099-01-01"], {
    encoding: "utf8",
    env,
  });
  t.is(aged.status, 0);
  t.regex(aged.stdout, /current/);
  const newer = clone(join(home, "n"), [stamp.ref, "99.0.0"]);
  const behind = spawnSync(
    "node",
    [DRIFT, "--only", "ios", "--repo", newer, "--now", now],
    { encoding: "utf8", env },
  );
  t.is(behind.status, 2);
  t.regex(behind.stdout, /newer-release/);
  clean(home);
});

// ---- review round: validation, rows, boundaries ----

const cli = (home, ...a) =>
  spawnSync("node", [DRIFT, ...a], {
    encoding: "utf8",
    env: { ...process.env, HOME: home, USERPROFILE: home },
  });

test("constants are pinned", (t) => {
  t.is(MAX_AGE_DAYS, 45);
  t.is(NEXT_MAX_AGE_DAYS, 14);
  t.is(SCHEMA_VERSION, 1);
});

test("default thresholds: 45 days for the tagless fallback, 14 for next, boundary and one past", (t) => {
  // no tags, stamp 45 days old (2026-10-22) is current; 46 days is stale
  for (const [date, want] of [
    ["2026-10-22", "current"],
    ["2026-10-21", "stale-by-age"],
  ]) {
    const { d, run } = setup([], { date });
    t.is(run()[0].status, want, date);
    clean(d);
  }
  for (const [date, want] of [
    ["2026-11-22", "current"],
    ["2026-11-21", "stale-by-age"],
  ]) {
    const { d, platformsDir, run } = setup(["2.7.0"]);
    usage(platformsDir, "ios", {
      ref: "main",
      kind: "next",
      date,
      file: "usage.next.json",
    });
    t.is(run()[0].next.ageDays, date === "2026-11-22" ? 14 : 15);
    t.is(run()[0].status, want, date);
    clean(d);
  }
});

test("isDate rejects rollover and non-strings", (t) => {
  t.true(isDate("2026-02-28"));
  t.false(isDate("2026-02-30"));
  t.false(isDate("2026-13-40"));
  t.false(isDate(20260228));
  t.false(isDate("2026-2-3"));
});

test("sha must be exactly 40 hex digits and ref a string", (t) => {
  for (const b of [
    { sha: "a".repeat(39) },
    { sha: "a".repeat(41) },
    { ref: 7 },
  ]) {
    const { d, run } = setup(["2.7.0"], b);
    t.is(t.throws(() => run()).code, 4, JSON.stringify(b));
    clean(d);
  }
});

test("ageDays floors a stamp read at a non-midnight time", (t) => {
  const { d, run } = setup(["2.7.0"]);
  t.is(run({ now: NOW + 12 * 3600000 })[0].ageDays, 19);
  clean(d);
});

test("a stamp date in the future is malformed (one day of skew allowed)", (t) => {
  let s = setup(["2.7.0"], { date: "2026-12-07" });
  t.is(s.run()[0].status, "current");
  clean(s.d);
  s = setup(["2.7.0"], { date: "2026-12-08" });
  const e = t.throws(() => s.run());
  t.is(e.code, 4);
  t.regex(e.message, /platforms\/ios\/usage\.json/);
  t.regex(e.message, /future/);
  clean(s.d);
});

test("usage.json must be a release stamp, usage.next.json a next stamp", (t) => {
  let s = setup(["2.7.0"], { ref: "main", kind: "next" });
  let e = t.throws(() => s.run());
  t.is(e.code, 4);
  t.regex(e.message, /must be a release stamp/);
  clean(s.d);
  s = setup(["2.7.0"]);
  usage(s.platformsDir, "ios", {
    ref: "2.7.0",
    kind: "release",
    date: "2026-11-17",
    file: "usage.next.json",
  });
  e = t.throws(() => s.run());
  t.is(e.code, 4);
  t.regex(e.message, /usage\.next\.json must be a next stamp/);
  clean(s.d);
});

test("usage files: symlink, directory, oversize and bad JSON name platforms/<id>/..., never an absolute path", (t) => {
  const s = setup(["2.7.0"]);
  const f = join(s.platformsDir, "ios", "usage.json");
  const check = (re) => {
    const e = t.throws(() => s.run());
    t.is(e.code, 4);
    t.regex(e.message, re);
    t.false(e.message.includes(s.d));
  };
  writeFileSync(f, "{");
  check(/platforms\/ios\/usage\.json is not valid JSON/);
  writeFileSync(f, " ".repeat(10 * 1024 * 1024 + 1));
  check(/larger than 10 MB/);
  rmSync(f);
  mkdirSync(f);
  check(/is not a regular file/);
  rmSync(f, { recursive: true });
  writeFileSync(join(s.d, "real.json"), "{}");
  symlinkSync(join(s.d, "real.json"), f);
  check(/is not a regular file/);
  clean(s.d);
});

test("--only names that are inherited object keys are unknown platforms", (t) => {
  for (const id of ["toString", "constructor", "__proto__", "hasOwnProperty"])
    t.is(
      t.throws(() =>
        evaluate({
          ids: [id],
          platformsDir: "x",
          repoFor: () => "",
          urlFor: () => null,
        }),
      ).message,
      `unknown platform: ${id}`,
    );
});

test("rows are deduplicated and sorted by id", (t) => {
  const d = tmp();
  const platformsDir = join(d, "platforms");
  for (const id of ["ios", "android"]) {
    const ref = id === "ios" ? "2.7.0" : "v1.0.0";
    usage(platformsDir, id, { ref, date: "2026-11-17" });
  }
  const repos = {
    ios: clone(join(d, "i"), ["2.7.0"]),
    android: clone(join(d, "a"), ["v1.0.0"]),
  };
  const rows = evaluate({
    ids: ["ios", "android", "ios"],
    platformsDir,
    repoFor: (p) => repos[p.id],
    urlFor: () => null,
    now: NOW,
  });
  t.deepEqual(
    rows.map((r) => r.id),
    ["android", "ios"],
  );
  t.true(
    formatTable(rows).indexOf("android") < formatTable(rows).indexOf("ios"),
  );
  clean(d);
});

test("a bare repository is a clone", (t) => {
  const s = setup(["2.7.0"]);
  const bare = join(s.d, "bare.git");
  execFileSync("git", ["clone", "-q", "--bare", s.repo, bare]);
  t.is(s.run({ repoFor: () => bare })[0].status, "current");
  clean(s.d);
});

test("a tag that is not a version is an error row for that platform only; exit 4 after every row", (t) => {
  const d = tmp();
  const platformsDir = join(d, "platforms");
  usage(platformsDir, "ios", { ref: "2.7.0", date: "2026-11-17" });
  usage(platformsDir, "web-components", {
    ref: "gen2-2.0.0-beta.7",
    date: "2026-11-09",
  });
  const repos = {
    ios: clone(join(d, "i"), ["2.7.0"]),
    "web-components": clone(join(d, "w"), ["gen2-foo", "gen2-2.0.0-beta.7"]),
  };
  const rows = evaluate({
    ids: ["ios", "web-components"],
    platformsDir,
    repoFor: (p) => repos[p.id],
    urlFor: () => null,
    now: NOW,
  });
  t.is(rows[0].status, "current");
  t.is(rows[1].status, "error");
  t.is(rows[1].error, "tag is not a version: gen2-foo");
  t.is(exitCode(rows), 4);
  t.regex(formatTable(rows), /web-components: tag is not a version: gen2-foo/);
  t.is(
    JSON.parse(
      formatJson(rows, { now: NOW, maxAgeDays: 45, nextMaxAgeDays: 14 }),
    ).exit,
    4,
  );
  clean(d);
});

test("pre-release tags are ignored while a stable release exists", (t) => {
  const d = tmp();
  const platformsDir = join(d, "platforms");
  usage(platformsDir, "react-spectrum", {
    ref: "@react-spectrum/s2@1.9.0",
    date: "2026-12-01",
  });
  const repo = clone(join(d, "r"), [
    "@react-spectrum/s2@1.9.0",
    "@react-spectrum/s2@1.10.0-alpha.1",
  ]);
  const [r] = evaluate({
    ids: ["react-spectrum"],
    platformsDir,
    repoFor: () => repo,
    urlFor: () => null,
    now: NOW,
  });
  t.is(r.latestTag, "@react-spectrum/s2@1.9.0");
  t.is(r.status, "current");
  clean(d);
});

test("a series with only pre-releases is compared as is", (t) => {
  const d = tmp();
  const platformsDir = join(d, "platforms");
  usage(platformsDir, "web-components", {
    ref: "gen2-2.0.0-beta.7",
    date: "2026-11-09",
  });
  const repo = clone(join(d, "w"), ["gen2-2.0.0-beta.7", "gen2-2.0.0-beta.8"]);
  const [r] = evaluate({
    ids: ["web-components"],
    platformsDir,
    repoFor: () => repo,
    urlFor: () => null,
    now: NOW,
  });
  t.is(r.status, "newer-release");
  clean(d);
});

test("exitCode: --require-all makes a skipped clone exit 2", (t) => {
  const rows = [{ status: "current" }, { status: "no-clone" }];
  t.is(exitCode(rows), 0);
  t.is(exitCode(rows, { requireAll: true }), 2);
  t.is(exitCode([{ status: "current" }], { requireAll: true }), 0);
});

test("CLI: --now is a strict date", (t) => {
  const home = tmp();
  for (const n of ["2026-13-40", "2026-02-30", "2026-1-1"]) {
    t.is(cli(home, "--now", n).status, 1, n);
  }
  clean(home);
});

test("CLI: --only validation and day flags, each for its own reason", (t) => {
  const home = tmp();
  const repo = clone(join(home, "c"), ["2.7.0"]);
  const ok = ["--only", "ios", "--repo", repo];
  for (const [a, re] of [
    [["--only", ""], /--only needs platform ids/],
    [["--only", "ios,"], /--only needs platform ids/],
    [["--only", "toString"], /unknown platform: toString/],
    [["--only", "constructor"], /unknown platform: constructor/],
    [["--only", "__proto__"], /unknown platform: __proto__/],
    [[...ok, "--max-age-days", "1.5"], /positive whole number/],
    [[...ok, "--max-age-days", "0"], /positive whole number/],
    [
      [...ok, "--max-age-days", "99999999999999999999"],
      /positive whole number/,
    ],
    [[...ok, "--next-max-age-days", "1.5"], /positive whole number/],
    [[...ok, "--next-max-age-days", "0"], /positive whole number/],
    [
      [...ok, "--next-max-age-days", "99999999999999999999"],
      /positive whole number/,
    ],
    [[...ok, "--remote"], /exclusive/],
    [["--only", "android", "--remote"], /local checkout only/],
    [
      ["--only", "ios", "--repo", join(home, "none")],
      /ios: no local clone \(pass --repo/,
    ],
  ]) {
    const r = cli(home, ...a);
    t.is(r.status, 1, a.join(" "));
    t.regex(r.stderr, re, a.join(" "));
  }
  t.is(cli(home, ...ok, "--max-age-days", "1").status, 0);
  clean(home);
});

test("CLI: JSON carries the thresholds; no-usage-file with a missing clone is still exit 1", (t) => {
  const home = tmp();
  const repo = clone(join(home, "c"), ["2.7.0"]);
  const r = cli(
    home,
    "--only",
    "ios",
    "--repo",
    repo,
    "--max-age-days",
    "30",
    "--next-max-age-days",
    "7",
    "--format",
    "json",
  );
  const doc = JSON.parse(r.stdout);
  t.is(doc.maxAgeDays, 30);
  t.is(doc.nextMaxAgeDays, 7);
  t.is(doc.schemaVersion, 1);
  t.is(cli(home, "--only", "ios", "--repo", join(home, "none")).status, 1);
  clean(home);
});

test("CLI: skipped line in table mode, --require-all, sorted rows, no absolute path in errors", (t) => {
  const home = tmp();
  const stamp = JSON.parse(
    execFileSync(
      "cat",
      [join(HERE, "..", "..", "..", "platforms", "ios", "usage.json")],
      { encoding: "utf8" },
    ),
  ).source;
  clone(join(home, "Spectrum", PLATFORMS.ios.localDir), [stamp.ref]);
  const now = "2026-12-06";
  const r = cli(home, "--now", now);
  t.is(r.status, 0);
  t.regex(r.stdout, /android: skipped: no local clone/);
  t.regex(r.stdout, /web-components: skipped: no local clone/);
  t.is(cli(home, "--now", now, "--require-all").status, 2);
  t.is(
    JSON.parse(
      cli(home, "--now", now, "--require-all", "--format", "json").stdout,
    ).exit,
    2,
  );
  const ids = JSON.parse(
    cli(home, "--now", now, "--format", "json").stdout,
  ).platforms.map((p) => p.id);
  t.deepEqual(ids, [...ids].sort());
  const broken = join(home, "broken");
  mkdirSync(broken);
  const e = cli(home, "--only", "ios", "--repo", broken);
  t.is(e.status, 1);
  t.false(e.stderr.includes(home));
  clean(home);
});

// ---- final round ----

test("size limit is exactly 10 MB (inclusive)", (t) => {
  const s = setup(["2.7.0"]);
  const f = join(s.platformsDir, "ios", "usage.json");
  const base = JSON.stringify({
    source: {
      repo: PLATFORMS.ios.repo,
      ref: "2.7.0",
      sha: SHA,
      kind: "release",
      date: "2026-11-17",
    },
    pad: "",
  });
  const fill = (n) =>
    base.replace('"pad":""', `"pad":"${"x".repeat(n - base.length + 0)}"`);
  const exact = fill(10 * 1024 * 1024);
  t.is(Buffer.byteLength(exact), 10 * 1024 * 1024);
  writeFileSync(f, exact);
  t.is(s.run()[0].status, "current");
  writeFileSync(f, `${exact} `);
  t.regex(t.throws(() => s.run()).message, /larger than 10 MB/);
  clean(s.d);
});

test("a release stamp whose ref is not a version is malformed with a clear message", (t) => {
  const s = setup(["2.7.0"], { ref: "latest" });
  const e = t.throws(() => s.run());
  t.is(e.code, 4);
  t.regex(e.message, /ref is not a release version/);
  t.regex(e.message, /platforms\/ios\/usage\.json/);
  clean(s.d);
});

test("odd tags are reported deterministically (first by name)", (t) => {
  const d = tmp();
  const platformsDir = join(d, "platforms");
  usage(platformsDir, "web-components", {
    ref: "gen2-2.0.0-beta.7",
    date: "2026-11-09",
  });
  const repo = clone(join(d, "w"), ["gen2-zzz", "gen2-aaa", "gen2-mmm"]);
  const [r] = evaluate({
    ids: ["web-components"],
    platformsDir,
    repoFor: () => repo,
    urlFor: () => null,
    now: NOW,
  });
  t.is(r.error, "tag is not a version: gen2-aaa");
  clean(d);
});

test("exit precedence: error (4) beats a --require-all skip (2)", (t) => {
  const rows = [
    { status: "error" },
    { status: "no-clone" },
    { status: "newer-release" },
  ];
  t.is(exitCode(rows, { requireAll: true }), 4);
  t.is(exitCode(rows), 4);
});

test("isClone rejects a subdirectory of a bare repository", (t) => {
  const s = setup(["2.7.0"]);
  const bare = join(s.d, "bare.git");
  execFileSync("git", ["clone", "-q", "--bare", s.repo, bare]);
  const sub = join(bare, "refs");
  t.is(
    t.throws(() => s.run({ repoFor: () => sub })).message,
    "ios: no local clone (pass --repo or --remote)",
  );
  t.is(s.run({ repoFor: () => bare })[0].status, "current");
  clean(s.d);
});

test("symlinked usage file is refused without following it", (t) => {
  const s = setup(["2.7.0"]);
  const f = join(s.platformsDir, "ios", "usage.json");
  const real = join(s.d, "real.json");
  writeFileSync(real, readFileSync(f));
  rmSync(f);
  symlinkSync(real, f);
  t.regex(t.throws(() => s.run()).message, /not a regular file/);
  clean(s.d);
});

test("CLI exit codes: --repo with several platforms, and the catch block for 4, 2 and 1", (t) => {
  const home = tmp();
  const repo = clone(join(home, "c"), ["2.7.0"]);
  const r = cli(home, "--repo", repo, "--only", "ios,android");
  t.is(r.status, 1);
  t.regex(r.stderr, /--repo needs a single platform/);
  // exit 2: newer release
  const newer = clone(join(home, "n"), ["2.7.0", "99.0.0"]);
  t.is(
    cli(home, "--only", "ios", "--repo", newer, "--now", "2026-12-06").status,
    2,
  );
  // exit 4: a tag that is not a version
  const oddWeb = clone(join(home, "w"), ["gen2-foo"]);
  const e4 = cli(
    home,
    "--only",
    "web-components",
    "--repo",
    oddWeb,
    "--now",
    "2026-12-06",
  );
  t.is(e4.status, 4);
  t.regex(e4.stdout, /tag is not a version: gen2-foo/);
  // exit 4 from the catch block: a stamp dated after the clock
  const late = cli(
    home,
    "--only",
    "ios",
    "--repo",
    repo,
    "--now",
    "2020-01-01",
  );
  t.is(late.status, 4);
  t.regex(late.stderr, /future/);
  // exit 1: a usage error
  t.is(cli(home, "--format", "xml").status, 1);
  clean(home);
});
