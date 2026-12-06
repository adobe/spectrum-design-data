// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { UsageError } from "./usage/common.mjs";
import { compareTags, latestTag, listTags } from "./usage/git.mjs";
import { PLATFORMS } from "./usage/run.mjs";

const DAY = 86400000;
export const MAX_AGE_DAYS = 45;
export const NEXT_MAX_AGE_DAYS = 14;
export const SCHEMA_VERSION = 1;

const isDate = (s) => {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = Date.parse(`${s}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().startsWith(s);
};

// The stamp of a usage file, or UsageError(4) when it is not one.
export function readStamp(path, p) {
  let doc;
  try {
    doc = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    throw new UsageError(4, `${p.id}: ${path} is not valid JSON`);
  }
  const s = doc?.source;
  const bad = (why) =>
    new UsageError(4, `${p.id}: malformed source stamp: ${why}`);
  if (!s || typeof s !== "object") throw bad("no source");
  if (s.repo !== p.repo) throw bad("repo");
  if (typeof s.ref !== "string" || !s.ref) throw bad("ref");
  if (typeof s.sha !== "string" || !/^[0-9a-f]{40}$/.test(s.sha))
    throw bad("sha");
  if (!["release", "next"].includes(s.kind)) throw bad("kind");
  if (!isDate(s.date)) throw bad("date");
  return { ref: s.ref, sha: s.sha, kind: s.kind, date: s.date };
}

const ageDays = (date, now) =>
  Math.floor((now - Date.parse(`${date}T00:00:00Z`)) / DAY);

// One row per platform. Reads usage files and tags only: no credentials, no remote url of a private repository, no writes.
export function evaluate({
  ids,
  platformsDir,
  repoFor,
  urlFor,
  skipMissing = false,
  maxAgeDays = MAX_AGE_DAYS,
  nextMaxAgeDays = NEXT_MAX_AGE_DAYS,
  now = Date.now(),
}) {
  const rows = [];
  for (const id of ids) {
    const p = PLATFORMS[id];
    if (!p) throw new UsageError(1, `unknown platform: ${id}`);
    const row = {
      id,
      status: null,
      ref: null,
      date: null,
      latestTag: null,
      ageDays: null,
      next: null,
    };
    const file = join(platformsDir, id, "usage.json");
    if (!existsSync(file)) {
      rows.push({ ...row, status: "no-usage-file" });
      continue;
    }
    const stamp = readStamp(file, p);
    Object.assign(row, {
      ref: stamp.ref,
      date: stamp.date,
      ageDays: ageDays(stamp.date, now),
    });
    const nextFile = join(platformsDir, id, "usage.next.json");
    if (existsSync(nextFile)) {
      const n = readStamp(nextFile, p);
      row.next = { ref: n.ref, date: n.date, ageDays: ageDays(n.date, now) };
    }
    const where = { repo: repoFor(p), url: urlFor(p) };
    if (!where.url && !existsSync(join(where.repo, ".git"))) {
      if (!skipMissing)
        throw new UsageError(
          1,
          `${id}: no local clone (pass --repo or --remote)`,
        );
      rows.push({ ...row, status: "no-clone" });
      continue;
    }
    const tags = listTags(where, p.tagPattern);
    // Age alone is not drift: a release that is still the latest is current. The stamped date is used only when the clone has no tags.
    const blind = tags.size === 0;
    if (!blind) row.latestTag = latestTag(tags);
    const newer = !blind && compareTags(row.latestTag, stamp.ref) > 0;
    const old =
      row.next?.ageDays > nextMaxAgeDays || (blind && row.ageDays > maxAgeDays);
    row.status = newer ? "newer-release" : old ? "stale-by-age" : "current";
    rows.push(row);
  }
  return rows;
}

// Exit code follows the platforms that ran: a skipped one (no clone) does not count; none ran is a usage error.
export function exitCode(rows) {
  const ran = rows.filter((r) => r.status !== "no-clone");
  if (ran.length === 0)
    throw new UsageError(1, "no platform could run: no local clone found");
  return ran.every((r) => r.status === "current") ? 0 : 2;
}

const dash = (v) => (v === null || v === undefined ? "-" : String(v));

export function formatTable(rows) {
  const head = [
    "platform",
    "stamped ref",
    "stamped date",
    "latest release",
    "age (days)",
    "next (days)",
    "status",
  ];
  const body = rows.map((r) => [
    r.id,
    dash(r.ref),
    dash(r.date),
    dash(r.latestTag),
    dash(r.ageDays),
    dash(r.next?.ageDays),
    r.status,
  ]);
  const w = head.map((h, i) =>
    Math.max(h.length, ...body.map((b) => b[i].length)),
  );
  const line = (c) =>
    c
      .map((x, i) => x.padEnd(w[i]))
      .join("  ")
      .trimEnd();
  return [line(head), ...body.map(line)].join("\n");
}

export function formatJson(rows, { now, maxAgeDays, nextMaxAgeDays }) {
  return JSON.stringify(
    {
      schemaVersion: SCHEMA_VERSION,
      asOf: new Date(now).toISOString().slice(0, 10),
      maxAgeDays,
      nextMaxAgeDays,
      exit: exitCode(rows),
      platforms: rows,
    },
    null,
    2,
  );
}
