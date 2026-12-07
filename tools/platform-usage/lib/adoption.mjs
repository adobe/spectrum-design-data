// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import Ajv from "ajv";
import { format, resolveConfig } from "prettier";

export const ADOPTION_PATH = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../platforms/metrics/adoption.json",
);
export const SCHEMA_PATH = resolve(ADOPTION_PATH, "../adoption.schema.json");

export const SOURCE = "github-public";
export const OWN_REPO = "adobe/spectrum-design-data";
export const PER_PAGE = 100;
// Code search returns at most 1,000 results per query.
export const RESULT_CAP = 1000;
const MAX_RETRY_AFTER_S = 120;
const MAX_TRIES = 5;
const MAX_FILE_BYTES = 1024 * 1024;

// Exit codes: 1 usage/config, 3 network/HTTP, 4 malformed response.
export class AdoptionError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

export const PACKAGES = [
  "@adobe/design-data-mcp",
  "@adobe/design-data-skill",
  "@adobe/design-data",
  "@adobe/design-data-spec",
  "@adobe/design-data-wasm",
  "@adobe/spectrum-tokens",
  "@adobe/spectrum-design-data-mcp",
  "@adobe/design-data-agent-mcp",
];
export const NPM_FILES = [
  "package.json",
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
];

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

/**
 * Query ids and their code-search queries. `verify` is applied to the text-match
 * fragments of a hit: search tokenizes loosely, so "@adobe/design-data" also
 * matches "@adobe/design-data-mcp"; a hit whose fragments carry no exact
 * mention is dropped.
 */
export function buildQueries() {
  const q = [];
  for (const pkg of PACKAGES)
    q.push({
      id: `npm:${pkg}`,
      queries: NPM_FILES.map((f) => `"${pkg}" filename:${f}`),
      verify: new RegExp(`${esc(pkg)}(?![A-Za-z0-9_.-])`),
    });
  q.push({
    id: "cli-install",
    queries: [
      "design-data-cli path:.github/workflows",
      "design-data-cli extension:sh",
      "design-data-cli filename:Makefile",
      "design-data-cli filename:Dockerfile",
    ],
    verify: /design-data-cli/,
  });
  q.push({
    id: "platform-manifest",
    queries: [
      "specVersion foundationVersion filename:manifest.json path:platforms",
    ],
    verify: null,
  });
  // Bare "design-data" matches unrelated projects, so agent config needs a Spectrum-specific name.
  for (const [id, filter] of [
    ["agent:mcp-json", "filename:.mcp.json"],
    ["agent:agents-md", "filename:AGENTS.md"],
    ["agent:claude-md", "filename:CLAUDE.md"],
    ["agent:cursor-rules", "path:.cursor/rules"],
    ["agent:skills", "path:skills"],
  ])
    q.push({
      id,
      queries: ["spectrum-design-data", "design-data-mcp"].map(
        (term) => `"${term}" ${filter}`,
      ),
      verify:
        /spectrum-design-data|design-data-(mcp|skill|cli)|@adobe\/design-data/,
    });
  return q;
}

// Variables that redirect gh to another host or change its output; GH_TOKEN and GITHUB_TOKEN pass through, but only ever to github.com (every call names the host).
const STRIP_ENV = [
  "GH_HOST",
  "GH_ENTERPRISE_TOKEN",
  "GITHUB_ENTERPRISE_TOKEN",
  "GH_REPO",
  "GH_DEBUG",
  "GH_FORCE_TTY",
];
export const HOST = "github.com";
export const REQUEST_TIMEOUT_MS = 60_000;

export function ghEnv(env = process.env) {
  const out = { ...env };
  for (const k of STRIP_ENV) delete out[k];
  return { ...out, GH_PROMPT_DISABLED: "1", GH_PAGER: "", NO_COLOR: "1" };
}

/** Default runner: the GitHub CLI's own auth, a sanitized environment, a timeout. */
export const ghRunner = (
  args,
  { bin = "gh", timeoutMs = REQUEST_TIMEOUT_MS, env = process.env } = {},
) =>
  new Promise((res, rej) =>
    execFile(
      bin,
      args,
      { maxBuffer: 64 * 1024 * 1024, timeout: timeoutMs, env: ghEnv(env) },
      (err, stdout, stderr) => {
        if (err && err.code === "ENOENT")
          return rej(new AdoptionError(1, "gh CLI not found on PATH"));
        if (err && err.killed)
          return rej(
            new AdoptionError(
              3,
              `search timed out after ${Math.round(timeoutMs / 1000)}s`,
            ),
          );
        res({ code: err ? (err.code ?? 1) : 0, stdout, stderr });
      },
    ),
  );

/** The message and exit code for any error; an unexpected error shows only its code. */
export const describeError = (e) =>
  e instanceof AdoptionError
    ? { message: e.message, code: e.code }
    : { message: `error: ${e?.code ?? "failed"}`, code: 1 };

/** Split `gh api -i` output into status, headers (lower-cased) and body. */
export function parseResponse(stdout) {
  const m =
    /^(HTTP\/[\d.]+ (\d{3})[^\r\n]*)\r?\n([\s\S]*?)\r?\n\r?\n([\s\S]*)$/.exec(
      stdout,
    );
  if (!m) throw new AdoptionError(4, "gh api: unrecognized response");
  const headers = {};
  for (const line of m[3].split(/\r?\n/)) {
    const i = line.indexOf(":");
    if (i > 0)
      headers[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
  }
  return { status: Number(m[2]), headers, body: m[4] };
}

/** Seconds to wait for a rate-limited response, or null when it is not a rate limit. */
export function rateLimitWait(res, attempt, now) {
  const h = res.headers;
  const raw = h["retry-after"];
  const limited =
    raw !== undefined ||
    h["x-ratelimit-remaining"] === "0" ||
    /rate limit/i.test(res.body ?? "");
  if (!limited) return null;
  if (raw !== undefined) {
    const n = Number(raw);
    if (raw.trim() !== "" && !Number.isNaN(n)) {
      if (n > 0) return n;
    } else {
      const ms = Date.parse(raw);
      if (!Number.isNaN(ms)) return Math.max(1, Math.ceil((ms - now()) / 1000));
    }
  }
  const reset = Number(h["x-ratelimit-reset"]);
  if (h["x-ratelimit-remaining"] === "0" && reset > 0)
    return Math.max(1, reset - Math.floor(now() / 1000));
  return 2 ** attempt * 15;
}

/**
 * Rate-limited, retrying, read-only client over a `gh` runner. Requests are
 * spaced by `intervalMs`; a rate-limit 403/429 waits for Retry-After (seconds
 * or an HTTP date) or the reset time and gives up with exit 3 when the wait
 * exceeds the cap. Any other 403 is an auth failure and stops at once.
 */
export function makeSearch({
  run = ghRunner,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  now = Date.now,
  intervalMs = 7000,
} = {}) {
  let last = null;
  return async function search(q, page) {
    const args = [
      "api",
      "--hostname",
      HOST,
      "-i",
      "-X",
      "GET",
      "-H",
      "Accept: application/vnd.github.text-match+json",
      "search/code",
      "-f",
      `q=${q}`,
      "-f",
      `per_page=${PER_PAGE}`,
      "-f",
      `page=${page}`,
    ];
    for (let i = 0; i < MAX_TRIES; i++) {
      if (last !== null && intervalMs > 0) {
        const wait = last + intervalMs - now();
        if (wait > 0) await sleep(wait);
      }
      last = now();
      const out = await run(args);
      let res;
      try {
        res = parseResponse(out.stdout ?? "");
      } catch (e) {
        if (out.code && !out.stdout)
          throw new AdoptionError(3, `search failed: gh exited ${out.code}`);
        throw e;
      }
      if (res.status === 403 || res.status === 429) {
        const wait = rateLimitWait(res, i, now);
        if (wait === null)
          throw new AdoptionError(
            3,
            `search failed: HTTP ${res.status} (not a rate limit; check gh auth status)`,
          );
        if (wait > MAX_RETRY_AFTER_S)
          throw new AdoptionError(
            3,
            `search rate limited: wait of ${Number.isFinite(wait) ? wait + "s" : "an unbounded time"} exceeds the ${MAX_RETRY_AFTER_S}s cap; rerun later`,
          );
        if (i === MAX_TRIES - 1) break;
        await sleep(wait * 1000);
        last = now();
        continue;
      }
      if (res.status === 422 && page > 1) return { done: true };
      if (res.status !== 200)
        throw new AdoptionError(3, `search failed: HTTP ${res.status}`);
      let json;
      try {
        json = JSON.parse(res.body);
      } catch {
        throw new AdoptionError(4, "search: response is not JSON");
      }
      if (
        !Number.isInteger(json?.total_count) ||
        json.total_count < 0 ||
        !Array.isArray(json.items)
      )
        throw new AdoptionError(4, "search: response lacks total_count/items");
      return json;
    }
    throw new AdoptionError(3, "search rate limited: gave up after retries");
  };
}

const lc = (s) => s.toLowerCase();
const FULL_NAME = /^[^/\s]+\/[^/\s]+$/;

/** Run one code-search query, paging to the cap. Returns repos (full_name set) and totals. */
export async function runQuery(search, q, { verify, maxPages }) {
  const repos = new Set();
  let totalCount = 0;
  let incomplete = false;
  let hits = 0;
  let pages = 0;
  for (let page = 1; page <= maxPages; page++) {
    const json = await search(q, page);
    if (json.done) break;
    pages++;
    if (page === 1) totalCount = json.total_count;
    incomplete ||= json.incomplete_results === true;
    for (const [idx, it] of json.items.entries()) {
      const at = `item ${idx} of page ${page}`;
      const name = it?.repository?.full_name;
      if (typeof name !== "string" || !FULL_NAME.test(name))
        throw new AdoptionError(
          4,
          `search: ${at} has no valid repository.full_name`,
        );
      if (it.text_matches != null && !Array.isArray(it.text_matches))
        throw new AdoptionError(4, `search: ${at} has malformed text_matches`);
      hits++;
      const key = lc(name);
      if (it.repository.fork === true) continue;
      if (key === OWN_REPO) continue;
      if (verify) {
        const frags = (it.text_matches ?? []).map((t) =>
          typeof t?.fragment === "string" ? t.fragment : "",
        );
        if (frags.length && !frags.some((f) => verify.test(f))) continue;
      }
      repos.add(key);
    }
    if (json.items.length < PER_PAGE || hits >= totalCount) break;
  }
  const truncated = incomplete || totalCount > hits;
  return { repos, totalCount, truncated };
}

const owner = (name) => name.split("/")[0];

/** Run every query (optionally scoped to orgs) and build one `github-public` source. */
export function normalizeOrgs(orgs = []) {
  const out = new Set();
  for (const o of orgs) {
    if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/.test(o))
      throw new AdoptionError(1, "--org must be a GitHub org name");
    out.add(lc(o));
  }
  return [...out].sort();
}

export async function collect({
  search,
  date,
  orgs: rawOrgs = [],
  maxPages = 10,
}) {
  const orgs = normalizeOrgs(rawOrgs);
  const scopes = orgs.length ? orgs.map((o) => ` org:${o}`) : [""];
  const queries = {};
  // any = packages, CLI and manifests; mentions = the agent:* text citations.
  const roll = {
    any: [new Set(), [], 0, false],
    mentions: [new Set(), [], 0, false],
  };
  const per = [];
  for (const spec of buildQueries()) {
    const repos = new Set();
    const strings = [];
    let totalCount = 0;
    let truncated = false;
    for (const base of spec.queries)
      for (const scope of scopes) {
        const q = base + scope;
        strings.push(q);
        const r = await runQuery(search, q, { verify: spec.verify, maxPages });
        r.repos.forEach((n) => repos.add(n));
        totalCount += r.totalCount;
        truncated ||= r.truncated;
      }
    per.push([spec.id, repos]);
    const r = roll[spec.id.startsWith("agent:") ? "mentions" : "any"];
    repos.forEach((n) => r[0].add(n));
    r[1].push(...strings);
    r[2] += totalCount;
    r[3] ||= truncated;
    queries[spec.id] = entry(repos, totalCount, truncated, date, strings);
  }
  for (const [id, [set, strings, total, trunc]] of Object.entries(roll))
    queries[id] = entry(set, total, trunc, date, strings);
  const names = Object.fromEntries(
    [...per, ...Object.entries(roll).map(([id, r]) => [id, r[0]])].map(
      ([id, s]) => [id, [...s].sort()],
    ),
  );
  return {
    source: {
      source: SOURCE,
      scope: orgs.length ? orgs : ["public"],
      queries: sortKeys(queries),
    },
    names,
  };
}

const entry = (repos, totalCount, truncated, queriedAt, queries) => ({
  distinctRepos: repos.size,
  distinctOwners: new Set([...repos].map(owner)).size,
  totalCount,
  truncated,
  queriedAt,
  queries,
});

const sortKeys = (o) =>
  Object.fromEntries(
    Object.keys(o)
      .sort()
      .map((k) => [k, o[k]]),
  );

/** The committed file text for a list of sources. */
export async function render(sources, file = ADOPTION_PATH) {
  const text = JSON.stringify({ schemaVersion: 1, sources }, null, 2);
  const config = (await resolveConfig(file)) ?? {};
  return format(text, { ...config, parser: "json", filepath: file });
}

/** A real calendar date, YYYY-MM-DD. */
export const validDate = (d) =>
  typeof d === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(d) &&
  !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) &&
  new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;

export function validateAdoption(doc) {
  const validate = new Ajv({ allErrors: true }).compile(
    JSON.parse(readFileSync(SCHEMA_PATH, "utf8")),
  );
  if (!validate(doc))
    return validate.errors.map(
      (e) =>
        `${e.instancePath || "/"}${e.params?.missingProperty ? "/" + e.params.missingProperty : ""} ${e.message}`,
    );
  const errors = [];
  const seen = new Set();
  for (const s of doc.sources) {
    if (seen.has(s.source)) errors.push(`duplicate source ${s.source}`);
    seen.add(s.source);
    for (const [id, q] of Object.entries(s.queries)) {
      if (q.distinctOwners > q.distinctRepos)
        errors.push(`${s.source}/${id}: distinctOwners exceeds distinctRepos`);
      if (!validDate(q.queriedAt))
        errors.push(`${s.source}/${id}: queriedAt is not a calendar date`);
    }
  }
  return errors;
}

/** Read and validate a committed file; a missing file is `null`. */
export function readAdoption(file = ADOPTION_PATH) {
  if (!existsSync(file)) return null;
  const st = lstatSync(file);
  if (!st.isFile() || st.size > MAX_FILE_BYTES)
    throw new AdoptionError(
      4,
      `${file}: must be a regular file under ${MAX_FILE_BYTES} bytes`,
    );
  let doc;
  try {
    doc = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    throw new AdoptionError(4, `${file}: not valid JSON`);
  }
  const errors = validateAdoption(doc);
  if (errors.length)
    throw new AdoptionError(
      4,
      `${file}: invalid adoption file:\n  ${errors.join("\n  ")}`,
    );
  return doc;
}

// Everything except the query date: a rerun on another day with the same counts is "unchanged".
const stable = (s) =>
  JSON.stringify(s, (k, v) => (k === "queriedAt" ? undefined : v));

export const changed = (a, b) => stable(a ?? null) !== stable(b ?? null);

/** Replace (or add) the `github-public` source, keeping any other source. */
export function mergeSource(doc, source) {
  const others = (doc?.sources ?? []).filter((s) => s.source !== source.source);
  return [...others, source].sort((a, b) =>
    a.source < b.source ? -1 : a.source > b.source ? 1 : 0,
  );
}

export function writeAtomic(file, text, io = {}) {
  const fs = { mkdirSync, writeFileSync, renameSync, unlinkSync, ...io };
  fs.mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${randomBytes(6).toString("hex")}.tmp`;
  try {
    fs.writeFileSync(tmp, text, { flag: "wx" });
    fs.renameSync(tmp, file);
  } catch (e) {
    try {
      fs.unlinkSync(tmp);
    } catch {
      // the temp file may not exist
    }
    throw e;
  }
}

export const METRICS_DIR = dirname(ADOPTION_PATH);

/** --out must be a plain .json file directly inside platforms/metrics: no traversal, no symlinks. */
export function resolveOut(out, root = METRICS_DIR) {
  if (typeof out !== "string" || out === "")
    throw new AdoptionError(1, "--out must not be empty");
  const file = resolve(out);
  const base = realpathSync(root);
  if (dirname(file) !== resolve(root) && dirname(file) !== base)
    throw new AdoptionError(1, `--out must be a file inside ${root}`);
  if (!basename(file).endsWith(".json"))
    throw new AdoptionError(1, "--out must be a .json file");
  const real = join(base, basename(file));
  let st = null;
  try {
    st = lstatSync(real);
  } catch {
    // a new file
  }
  if (st?.isSymbolicLink())
    throw new AdoptionError(1, "--out must not be a symlink");
  return real;
}

/**
 * Collect, compare with the committed file and (unless check/dryRun) write.
 * Returns { diff, text, names, source }; the caller maps `diff` to an exit code.
 */
export async function runAdoption({
  search,
  file = ADOPTION_PATH,
  date,
  orgs,
  maxPages,
  check,
  dryRun,
}) {
  const committed = readAdoption(file);
  const { source, names } = await collect({ search, date, orgs, maxPages });
  const old = committed?.sources?.find((s) => s.source === SOURCE);
  const diff = changed(old, source);
  const sources = mergeSource(committed, diff ? source : old);
  const text = await render(sources, file);
  const errors = validateAdoption(JSON.parse(text));
  if (errors.length)
    throw new AdoptionError(
      4,
      `new adoption file invalid:\n  ${errors.join("\n  ")}`,
    );
  if (!check && !dryRun && diff) writeAtomic(file, text);
  return { diff, text, names, source };
}
