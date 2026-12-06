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
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { UsageError } from "../lib/usage/common.mjs";
import {
  evaluate,
  exitCode,
  formatJson,
  formatTable,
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
  const [r] = run({ repoFor: () => join(d, "nope") });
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
