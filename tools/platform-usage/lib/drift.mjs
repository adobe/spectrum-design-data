// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import {
  closeSync,
  constants,
  fstatSync,
  openSync,
  readFileSync,
} from "node:fs";
import { basename, join } from "node:path";
import { UsageError } from "./usage/common.mjs";
import {
  compareTags,
  isClone,
  latestTag,
  listTags,
  tagVersion,
} from "./usage/git.mjs";
import { PLATFORMS } from "./usage/platforms.mjs";

const DAY = 86400000;
export const MAX_AGE_DAYS = 45;
export const NEXT_MAX_AGE_DAYS = 14;
export const SCHEMA_VERSION = 1;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;

export const isDate = (s) => {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = Date.parse(`${s}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().startsWith(s);
};

// The parsed JSON of a usage file, or null when it does not exist. Never follows a symlink; messages name platforms/<id>/<file>, not an absolute path.
function readJson(path, label) {
  let fd;
  try {
    fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  } catch (e) {
    if (e.code === "ENOENT") return null;
    if (e.code === "ELOOP")
      throw new UsageError(4, `${label} is not a regular file`);
    throw new UsageError(4, `${label} cannot be read`);
  }
  try {
    const st = fstatSync(fd);
    if (!st.isFile()) throw new UsageError(4, `${label} is not a regular file`);
    if (st.size > MAX_FILE_BYTES)
      throw new UsageError(4, `${label} is larger than 10 MB`);
    let text;
    try {
      text = readFileSync(fd, "utf8");
    } catch {
      throw new UsageError(4, `${label} cannot be read`);
    }
    try {
      return JSON.parse(text);
    } catch {
      throw new UsageError(4, `${label} is not valid JSON`);
    }
  } finally {
    closeSync(fd);
  }
}

// The stamp of a usage file, or UsageError(4) when it is not one. usage.json must be a release stamp, usage.next.json a next stamp.
export function readStamp(path, p, { now = Date.now() } = {}) {
  const file = basename(path);
  const label = `platforms/${p.id}/${file}`;
  const want = file === "usage.next.json" ? "next" : "release";
  const doc = readJson(path, label);
  if (doc === null) throw new UsageError(4, `${label} does not exist`);
  return stampOf(doc, p, label, want, now);
}

function stampOf(doc, p, label, want, now) {
  const s = doc?.source;
  const bad = (why) =>
    new UsageError(4, `${p.id}: malformed source stamp in ${label}: ${why}`);
  if (!s || typeof s !== "object") throw bad("no source");
  if (s.repo !== p.repo) throw bad("repo");
  if (typeof s.ref !== "string" || !s.ref) throw bad("ref");
  if (typeof s.sha !== "string" || !/^[0-9a-f]{40}$/.test(s.sha))
    throw bad("sha");
  if (!["release", "next"].includes(s.kind)) throw bad("kind");
  if (s.kind !== want)
    throw bad(
      want === "release"
        ? `kind is ${s.kind}: a committed usage.json must be a release stamp`
        : `kind is ${s.kind}: usage.next.json must be a next stamp`,
    );
  if (want === "release" && !tagVersion(s.ref))
    throw bad("ref is not a release version");
  if (!isDate(s.date)) throw bad("date");
  if (Date.parse(`${s.date}T00:00:00Z`) > now + DAY)
    throw bad("date is in the future");
  return { ref: s.ref, sha: s.sha, kind: s.kind, date: s.date };
}

const ageDays = (date, now) =>
  Math.floor((now - Date.parse(`${date}T00:00:00Z`)) / DAY);

// One row per platform, sorted by id, duplicates dropped. Reads usage files and tags only: no credentials, no remote url of a private repository, no writes.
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
  for (const id of ids)
    if (!Object.hasOwn(PLATFORMS, id))
      throw new UsageError(1, `unknown platform: ${id}`);
  const rows = [];
  for (const id of [...new Set(ids)].sort()) {
    const p = PLATFORMS[id];
    const row = {
      id,
      status: null,
      ref: null,
      date: null,
      latestTag: null,
      ageDays: null,
      next: null,
    };
    const where = { repo: repoFor(p), url: urlFor(p) };
    const hasClone = Boolean(where.url) || isClone(where.repo);
    if (!hasClone && !skipMissing)
      throw new UsageError(
        1,
        `${id}: no local clone (pass --repo or --remote)`,
      );
    const dir = join(platformsDir, id);
    const doc = readJson(join(dir, "usage.json"), `platforms/${id}/usage.json`);
    if (doc === null) {
      rows.push({ ...row, status: "no-usage-file" });
      continue;
    }
    const stamp = stampOf(doc, p, `platforms/${id}/usage.json`, "release", now);
    Object.assign(row, {
      ref: stamp.ref,
      date: stamp.date,
      ageDays: ageDays(stamp.date, now),
    });
    const nextDoc = readJson(
      join(dir, "usage.next.json"),
      `platforms/${id}/usage.next.json`,
    );
    if (nextDoc !== null) {
      const n = stampOf(
        nextDoc,
        p,
        `platforms/${id}/usage.next.json`,
        "next",
        now,
      );
      row.next = { ref: n.ref, date: n.date, ageDays: ageDays(n.date, now) };
    }
    if (!hasClone) {
      rows.push({ ...row, status: "no-clone" });
      continue;
    }
    const all = listTags(where, p.tagPattern, id);
    const odd = [...all.keys()].filter((t) => !tagVersion(t)).sort();
    if (odd.length > 0) {
      rows.push({
        ...row,
        status: "error",
        error: `tag is not a version: ${odd[0]}`,
      });
      continue;
    }
    // Only releases count: pre-release tags are ignored while the platform has a stable one (a series that only has pre-releases, such as gen2-*, is compared as is).
    const stable = new Map([...all].filter(([t]) => !tagVersion(t).pre));
    const tags = stable.size > 0 ? stable : all;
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

// Exit code follows the platforms that ran: a skipped one (no clone) does not count unless requireAll; none ran is a usage error; a tag that is not a version (error row) is 4.
export function exitCode(rows, { requireAll = false } = {}) {
  const ran = rows.filter((r) => r.status !== "no-clone");
  if (ran.length === 0)
    throw new UsageError(1, "no platform could run: no local clone found");
  if (ran.some((r) => r.status === "error")) return 4;
  if (requireAll && ran.length < rows.length) return 2;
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
  const notes = rows.flatMap((r) =>
    r.status === "no-clone"
      ? [`${r.id}: skipped: no local clone`]
      : r.status === "error"
        ? [`${r.id}: ${r.error}`]
        : [],
  );
  return [line(head), ...body.map(line), ...notes].join("\n");
}

export function formatJson(
  rows,
  { now, maxAgeDays, nextMaxAgeDays, requireAll = false },
) {
  return JSON.stringify(
    {
      schemaVersion: SCHEMA_VERSION,
      asOf: new Date(now).toISOString().slice(0, 10),
      maxAgeDays,
      nextMaxAgeDays,
      exit: exitCode(rows, { requireAll }),
      platforms: rows,
    },
    null,
    2,
  );
}
