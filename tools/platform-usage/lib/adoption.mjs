// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import { execFile } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, resolve } from "node:path";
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

/** Default runner: the GitHub CLI's own auth, nothing else. */
export const ghRunner = (args) =>
  new Promise((res, rej) =>
    execFile(
      "gh",
      args,
      { maxBuffer: 64 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err && err.code === "ENOENT")
          return rej(new AdoptionError(1, "gh CLI not found on PATH"));
        res({ code: err ? (err.code ?? 1) : 0, stdout, stderr });
      },
    ),
  );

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

/**
 * Rate-limited, retrying, read-only client over a `gh` runner. Requests are
 * spaced by `intervalMs`; 403/429 waits for Retry-After (or the reset time)
 * and gives up with exit 3 when the wait exceeds the cap.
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
        const ra = Number(res.headers["retry-after"]);
        const reset = Number(res.headers["x-ratelimit-reset"]);
        let wait;
        if (Number.isFinite(ra) && ra > 0) wait = ra;
        else if (res.headers["x-ratelimit-remaining"] === "0" && reset > 0)
          wait = Math.max(1, reset - Math.floor(now() / 1000));
        else wait = 2 ** i * 15;
        if (wait > MAX_RETRY_AFTER_S)
          throw new AdoptionError(
            3,
            `search rate limited: wait of ${wait}s exceeds the ${MAX_RETRY_AFTER_S}s cap; rerun later`,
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
      if (typeof json?.total_count !== "number" || !Array.isArray(json.items))
        throw new AdoptionError(4, "search: response lacks total_count/items");
      return json;
    }
    throw new AdoptionError(3, "search rate limited: gave up after retries");
  };
}

const lc = (s) => s.toLowerCase();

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
    for (const it of json.items) {
      const name = it?.repository?.full_name;
      if (typeof name !== "string" || !name.includes("/"))
        throw new AdoptionError(4, "search: item without repository.full_name");
      hits++;
      if (it.repository.fork === true) continue;
      if (lc(name) === OWN_REPO) continue;
      if (verify) {
        const frags = (it.text_matches ?? []).map((t) => t.fragment ?? "");
        if (frags.length && !frags.some((f) => verify.test(f))) continue;
      }
      repos.add(name);
    }
    if (json.items.length < PER_PAGE || hits >= totalCount) break;
  }
  const truncated =
    incomplete ||
    totalCount > RESULT_CAP ||
    (totalCount > hits && pages >= maxPages);
  return { repos, totalCount, truncated };
}

const owner = (name) => name.split("/")[0];

/** Run every query (optionally scoped to orgs) and build one `github-public` source. */
export async function collect({ search, date, orgs = [], maxPages = 10 }) {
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
      scope: orgs.length ? [...orgs].sort() : ["public"],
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
  for (const s of doc.sources)
    for (const [id, q] of Object.entries(s.queries))
      if (q.distinctOwners > q.distinctRepos)
        errors.push(`${s.source}/${id}: distinctOwners exceeds distinctRepos`);
  return errors;
}

/** Read and validate a committed file; a missing file is `null`. */
export function readAdoption(file = ADOPTION_PATH) {
  if (!existsSync(file)) return null;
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
  return [...others, source].sort((a, b) => a.source.localeCompare(b.source));
}

export function writeAtomic(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    writeFileSync(tmp, text);
    renameSync(tmp, file);
  } catch (e) {
    try {
      unlinkSync(tmp);
    } catch {
      // the temp file may not exist
    }
    throw e;
  }
}

/**
 * Collect, compare with the committed file and (unless check/dryRun) write.
 * Returns { code, out } where code is 0 unchanged/written, 2 changed (check/dryRun).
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
