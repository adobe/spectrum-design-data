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
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "ava";
import {
  AdoptionError,
  METRICS_DIR,
  OWN_REPO,
  PACKAGES,
  buildQueries,
  changed,
  describeError,
  ghEnv,
  ghRunner,
  makeSearch,
  mergeSource,
  normalizeOrgs,
  rateLimitWait,
  resolveOut,
  validDate,
  writeAtomic,
  parseResponse,
  readAdoption,
  runAdoption,
  runQuery,
  validateAdoption,
} from "../lib/adoption.mjs";

const TOKEN = "ghp_SECRETTOKENVALUE1234567890";
const resp = (status, body, headers = {}) =>
  `HTTP/2.0 ${status} X\r\n${Object.entries({
    "content-type": "application/json",
    ...headers,
  })
    .map(([k, v]) => `${k}: ${v}`)
    .join(
      "\r\n",
    )}\r\n\r\n${typeof body === "string" ? body : JSON.stringify(body)}`;
const item = (full, extra = {}) => ({
  repository: { full_name: full, fork: false },
  ...extra,
});
const page = (items, total = items.length, extra = {}) => ({
  total_count: total,
  incomplete_results: false,
  items,
  ...extra,
});
const qOf = (args) => args.find((a) => a.startsWith("q=")).slice(2);
const pageOf = (args) =>
  Number(args.find((a) => a.startsWith("page=")).slice(5));

/** fake gh: handler(q, page, call) returns a stdout string. */
const fake = (handler) => {
  const calls = [];
  const run = async (args) => {
    calls.push(args);
    return {
      code: 0,
      stdout: handler(qOf(args), pageOf(args), calls.length),
      stderr: "",
    };
  };
  return { run, calls };
};
const quick = (run, extra = {}) => {
  const sleeps = [];
  const search = makeSearch({
    run,
    sleep: async (ms) => void sleeps.push(ms),
    intervalMs: 0,
    ...extra,
  });
  return { search, sleeps };
};
const opts = { verify: null, maxPages: 10 };

test("dedupes repositories across items and pages", async (t) => {
  const { run } = fake((q, p) =>
    resp(
      200,
      p === 1
        ? page(
            Array.from({ length: 100 }, (_, i) => item(`o${i % 50}/r`)),
            150,
          )
        : page(
            Array.from({ length: 50 }, (_, i) => item(`o${i + 10}/r`)),
            150,
          ),
    ),
  );
  const { search } = quick(run);
  const r = await runQuery(search, "x", opts);
  t.is(r.repos.size, 60);
  t.is(r.totalCount, 150);
  t.false(r.truncated);
});

test("paging stops when the total is reached and sends page numbers", async (t) => {
  const { run, calls } = fake((q, p) =>
    resp(
      200,
      page(
        Array.from({ length: 100 }, (_, i) => item(`a/${p}-${i}`)),
        200,
      ),
    ),
  );
  const { search } = quick(run);
  const r = await runQuery(search, "x", opts);
  t.is(calls.length, 2);
  t.is(r.repos.size, 200);
});

test("excludes our own repo (any case) and forks", async (t) => {
  const { run } = fake(() =>
    resp(
      200,
      page([
        item(OWN_REPO),
        item("Adobe/Spectrum-Design-Data"),
        { repository: { full_name: "me/fork", fork: true } },
        item("keep/me"),
      ]),
    ),
  );
  const r = await runQuery(quick(run).search, "x", opts);
  t.deepEqual([...r.repos], ["keep/me"]);
  t.is(r.totalCount, 4);
});

test("verify drops hits whose fragments lack an exact mention", async (t) => {
  const frag = (f) => ({ text_matches: [{ fragment: f }] });
  const { run } = fake(() =>
    resp(
      200,
      page([
        item("a/core", frag('"@adobe/design-data": "1.0.0"')),
        item("b/mcp", frag('"@adobe/design-data-mcp": "1.0.0"')),
        item("c/nofrag"),
      ]),
    ),
  );
  const spec = buildQueries().find((q) => q.id === "npm:@adobe/design-data");
  const r = await runQuery(quick(run).search, "x", {
    ...opts,
    verify: spec.verify,
  });
  t.deepEqual([...r.repos].sort(), ["a/core", "c/nofrag"]);
});

test("empty results", async (t) => {
  const { run } = fake(() => resp(200, page([])));
  const r = await runQuery(quick(run).search, "x", opts);
  t.is(r.repos.size, 0);
  t.is(r.totalCount, 0);
  t.false(r.truncated);
});

test("truncated at the 1,000 cap (422 past the last page)", async (t) => {
  const { run, calls } = fake((q, p) =>
    p > 10
      ? resp(422, { message: "Cannot access beyond the first 1000 results" })
      : resp(
          200,
          page(
            Array.from({ length: 100 }, (_, i) => item(`o/${p}-${i}`)),
            5000,
          ),
        ),
  );
  const r = await runQuery(quick(run).search, "x", {
    verify: null,
    maxPages: 12,
  });
  t.true(r.truncated);
  t.is(r.repos.size, 1000);
  t.is(calls.length, 11);
});

test("truncated when maxPages stops paging early, and on incomplete_results", async (t) => {
  const { run } = fake((q, p) =>
    resp(
      200,
      page(
        Array.from({ length: 100 }, (_, i) => item(`o/${p}-${i}`)),
        500,
      ),
    ),
  );
  const r = await runQuery(quick(run).search, "x", {
    verify: null,
    maxPages: 2,
  });
  t.true(r.truncated);
  const f2 = fake(() =>
    resp(200, page([item("a/b")], 1, { incomplete_results: true })),
  );
  t.true((await runQuery(quick(f2.run).search, "x", opts)).truncated);
});

test("incomplete_results on an early page keeps the run truncated", async (t) => {
  const { run } = fake((q, p) =>
    resp(
      200,
      page(
        Array.from({ length: 100 }, (_, i) => item(`o/${p}-${i}`)),
        150,
        { incomplete_results: p === 1 },
      ),
    ),
  );
  t.true((await runQuery(quick(run).search, "x", opts)).truncated);
});

test("429 with Retry-After sleeps that long then succeeds", async (t) => {
  const { run } = fake((q, p, n) =>
    n === 1
      ? resp(429, {}, { "retry-after": "17" })
      : resp(200, page([item("a/b")])),
  );
  const { search, sleeps } = quick(run);
  const r = await runQuery(search, "x", opts);
  t.is(r.repos.size, 1);
  t.deepEqual(sleeps, [17000]);
});

test("403 secondary limit without headers backs off exponentially", async (t) => {
  const { run } = fake((q, p, n) =>
    n < 3
      ? resp(403, { message: "secondary rate limit" })
      : resp(200, page([])),
  );
  const { search, sleeps } = quick(run);
  await search("x", 1);
  t.deepEqual(sleeps, [15000, 30000]);
});

test("403 with exhausted quota waits for x-ratelimit-reset", async (t) => {
  const now = () => 1_000_000_000;
  const { run } = fake((q, p, n) =>
    n === 1
      ? resp(
          403,
          {},
          { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1000030" },
        )
      : resp(200, page([])),
  );
  const { search, sleeps } = quick(run, { now });
  await search("x", 1);
  t.deepEqual(sleeps, [30000]);
});

test("a Retry-After above the cap, or endless limiting, exits 3", async (t) => {
  let f = fake(() => resp(429, {}, { "retry-after": "999" }));
  let e = await t.throwsAsync(quick(f.run).search("x", 1));
  t.is(e.code, 3);
  t.is(f.calls.length, 1);
  f = fake(() => resp(429, {}, { "retry-after": "1" }));
  e = await t.throwsAsync(quick(f.run).search("x", 1));
  t.is(e.code, 3);
  t.is(f.calls.length, 5);
});

test("requests are spaced by the interval", async (t) => {
  let clock = 0;
  const { run } = fake(() => resp(200, page([])));
  const sleeps = [];
  const search = makeSearch({
    run,
    now: () => clock,
    sleep: async (ms) => {
      sleeps.push(ms);
      clock += ms;
    },
    intervalMs: 7000,
  });
  await search("x", 1);
  await search("x", 1);
  t.deepEqual(sleeps, [7000]);
});

test("HTTP errors exit 3, malformed bodies exit 4", async (t) => {
  for (const [status, code] of [
    [401, 3],
    [404, 3],
    [500, 3],
  ]) {
    const f = fake(() => resp(status, {}));
    t.is((await t.throwsAsync(quick(f.run).search("x", 1))).code, code);
  }
  for (const body of [
    "not json",
    "{}",
    '{"total_count":1}',
    '{"total_count":"1","items":[]}',
  ]) {
    const f = fake(() => resp(200, body));
    t.is((await t.throwsAsync(quick(f.run).search("x", 1))).code, 4, body);
  }
  const f = fake(() => "garbage with no headers");
  t.is((await t.throwsAsync(quick(f.run).search("x", 1))).code, 4);
  const g = fake(() => resp(200, page([{ repository: {} }])));
  t.is((await t.throwsAsync(runQuery(quick(g.run).search, "x", opts))).code, 4);
});

test("gh failing with no output exits 3", async (t) => {
  const search = makeSearch({
    run: async () => ({ code: 1, stdout: "", stderr: "boom" }),
    intervalMs: 0,
  });
  t.is((await t.throwsAsync(search("x", 1))).code, 3);
});

test("the request is a read-only GET through gh api, no auth flags", async (t) => {
  const { run, calls } = fake(() => resp(200, page([])));
  await quick(run).search("a b", 3);
  const a = calls[0];
  t.deepEqual(a.slice(0, 6), [
    "api",
    "--hostname",
    "github.com",
    "-i",
    "-X",
    "GET",
  ]);
  t.true(a.includes("Accept: application/vnd.github.text-match+json"));
  t.true(a.includes("per_page=100"));
  t.true(a.includes("search/code"));
  t.false(a.some((x) => /token|authorization|--input/i.test(x)));
  t.true(a.includes("q=a b"));
  t.true(a.includes("page=3"));
});

test("parseResponse reads status, headers and body", (t) => {
  const r = parseResponse(resp(200, '{"a":1}', { "Retry-After": "3" }));
  t.is(r.status, 200);
  t.is(r.headers["retry-after"], "3");
  t.is(r.body, '{"a":1}');
});

test("query set covers every package x lockfile, install, manifests and agent config", (t) => {
  const qs = buildQueries();
  for (const p of PACKAGES) {
    const q = qs.find((x) => x.id === `npm:${p}`);
    t.is(q.queries.length, 4);
    t.true(q.queries.every((s) => s.startsWith(`"${p}" filename:`)));
  }
  t.true(qs.some((q) => q.id === "cli-install"));
  const m = qs.find((q) => q.id === "platform-manifest");
  t.regex(
    m.queries[0],
    /specVersion foundationVersion filename:manifest\.json path:platforms/,
  );
  for (const id of [
    "mcp-json",
    "agents-md",
    "claude-md",
    "cursor-rules",
    "skills",
  ])
    t.true(qs.some((q) => q.id === `agent:${id}`));
  t.is(new Set(qs.map((q) => q.id)).size, qs.length);
});

// ---- whole-run fixtures ----

const world = (extra = {}) =>
  fake((q) => {
    if (q.includes('"@adobe/design-data-mcp" filename:package.json'))
      return resp(
        200,
        page(
          [item("acme/app"), item("acme/other"), item("zed/x"), item(OWN_REPO)],
          4,
        ),
      );
    if (q.includes("filename:CLAUDE.md"))
      return resp(200, page([item("men/tion")], 1));
    return resp(200, page([]));
  });
const setup = () => {
  const dir = mkdtempSync(join(tmpdir(), "adoption-"));
  return { dir, file: join(dir, "adoption.json") };
};
const go = (run, file, extra = {}) =>
  runAdoption({
    search: quick(run).search,
    file,
    date: "2026-12-06",
    maxPages: 10,
    ...extra,
  });

test("counts distinct repos and owners per id, rollup dedupes across ids", async (t) => {
  const { file } = setup();
  const r = await go(world().run, file);
  const q = r.source.queries;
  t.is(q["npm:@adobe/design-data-mcp"].distinctRepos, 3);
  t.is(q["npm:@adobe/design-data-mcp"].distinctOwners, 2);
  t.is(q["npm:@adobe/design-data-mcp"].totalCount, 4);
  t.is(q["agent:claude-md"].distinctRepos, 1);
  t.is(q.any.distinctRepos, 3);
  t.is(q.any.distinctOwners, 2);
  t.deepEqual(r.names.any, ["acme/app", "acme/other", "zed/x"]);
  t.deepEqual(r.names.mentions, ["men/tion"]);
  t.is(q.mentions.distinctRepos, 1);
  t.is(q.mentions.totalCount, 2);
});

test("the committed text has counts only: no repo names, no token", async (t) => {
  const { file } = setup();
  const r = await go(world().run, file);
  t.false(r.text.includes("acme/"));
  t.false(r.text.includes("zed/"));
  t.false(r.text.includes(TOKEN));
  t.is(JSON.parse(r.text).sources[0].source, "github-public");
  t.deepEqual(validateAdoption(JSON.parse(r.text)), []);
});

test("writes, then a rerun is unchanged and byte-identical (even on another date)", async (t) => {
  const { file } = setup();
  const a = await go(world().run, file);
  t.true(a.diff);
  const first = readFileSync(file, "utf8");
  const b = await go(world().run, file, { date: "2027-01-01" });
  t.false(b.diff);
  t.is(readFileSync(file, "utf8"), first);
  t.true(first.endsWith("}\n"));
});

test("check and dry-run write nothing and report a difference", async (t) => {
  const { file } = setup();
  t.true((await go(world().run, file, { check: true })).diff);
  t.false(existsSync(file));
  t.true((await go(world().run, file, { dryRun: true })).diff);
  t.false(existsSync(file));
});

test("a changed count rewrites the file; check then sees it", async (t) => {
  const { file } = setup();
  await go(world().run, file);
  const more = fake(() => resp(200, page([item("n/one")], 1)));
  t.true((await go(more.run, file, { check: true })).diff);
  await go(more.run, file);
  t.false((await go(more.run, file, { check: true })).diff);
});

test("another source in the committed file is kept (phase 2 shape)", async (t) => {
  const { file } = setup();
  await go(world().run, file);
  const doc = JSON.parse(readFileSync(file, "utf8"));
  doc.sources.push({
    source: "github-enterprise",
    queries: {
      any: {
        distinctRepos: 1,
        distinctOwners: 1,
        totalCount: 1,
        truncated: false,
        queriedAt: "2026-12-06",
        queries: ["x"],
      },
    },
  });
  writeFileSync(file, JSON.stringify(doc));
  const more = fake(() => resp(200, page([item("n/one")], 1)));
  await go(more.run, file);
  const out = JSON.parse(readFileSync(file, "utf8"));
  t.deepEqual(
    out.sources.map((s) => s.source),
    ["github-enterprise", "github-public"],
  );
});

test("orgs scope every query and are recorded", async (t) => {
  const { file } = setup();
  const f = fake(() => resp(200, page([])));
  const r = await go(f.run, file, { orgs: ["adobe", "acme"] });
  t.true(f.calls.every((c) => / org:(adobe|acme)$/.test(qOf(c))));
  t.deepEqual(r.source.scope, ["acme", "adobe"]);
  t.is(r.source.queries["npm:@adobe/design-data-mcp"].queries.length, 8);
});

test("changed ignores queriedAt only", (t) => {
  const a = { x: { queriedAt: "1", n: 1 } };
  t.false(changed(a, { x: { queriedAt: "2", n: 1 } }));
  t.true(changed(a, { x: { queriedAt: "1", n: 2 } }));
  t.true(changed(undefined, a));
});

// ---- schema bounds ----

const good = () => ({
  schemaVersion: 1,
  sources: [
    {
      source: "github-public",
      queries: {
        any: {
          distinctRepos: 2,
          distinctOwners: 1,
          totalCount: 5,
          truncated: false,
          queriedAt: "2026-12-06",
          queries: ["q"],
        },
      },
    },
  ],
});
const mut = (fn) => {
  const d = good();
  fn(d.sources[0].queries.any, d);
  return d;
};

test("schema accepts the good shape and rejects out-of-bounds fixtures", (t) => {
  t.deepEqual(validateAdoption(good()), []);
  const bad = [
    mut((q) => (q.distinctRepos = -1)),
    mut((q) => (q.distinctRepos = 1.5)),
    mut((q) => (q.distinctOwners = 3)),
    mut((q) => (q.totalCount = -1)),
    mut((q) => (q.truncated = "no")),
    mut((q) => (q.queriedAt = "12/06/2026")),
    mut((q) => (q.queries = [])),
    mut((q) => delete q.distinctOwners),
    mut((q, d) => (d.schemaVersion = 2)),
    mut((q, d) => (d.sources = [])),
    mut((q, d) => (d.sources[0].source = "Bad Source")),
    mut((q, d) => (d.sources[0].queries = {})),
  ];
  bad.forEach((d, i) => t.not(validateAdoption(d).length, 0, `fixture ${i}`));
});

test("schema allows extra fields and a second source", (t) => {
  const d = good();
  d.extra = 1;
  d.sources.push({
    ...good().sources[0],
    source: "github-enterprise",
    more: true,
  });
  t.deepEqual(validateAdoption(d), []);
});

test("a malformed committed file exits 4 and is never overwritten", async (t) => {
  const { file } = setup();
  writeFileSync(file, "{nope");
  t.is((await t.throwsAsync(go(world().run, file))).code, 4);
  writeFileSync(file, JSON.stringify({ schemaVersion: 1, sources: [] }));
  t.is((await t.throwsAsync(go(world().run, file))).code, 4);
  t.is(
    readFileSync(file, "utf8"),
    JSON.stringify({ schemaVersion: 1, sources: [] }),
  );
  t.true(t.throws(() => readAdoption(file)) instanceof AdoptionError);
});

test("the committed adoption.json (when present) is valid", (t) => {
  t.notThrows(() => readAdoption());
});

// ---- CLI: a fake `gh` on PATH, no network ----

test("CLI: fake gh on PATH; exit codes, --list, and the token never printed", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "adoption-cli-"));
  const gh = join(dir, "gh");
  const body = JSON.stringify(page([item("acme/app")], 1));
  writeFileSync(
    gh,
    `#!/bin/sh\nprintf 'HTTP/2.0 200 OK\\r\\ncontent-type: application/json\\r\\n\\r\\n%s' '${body}'\n`,
    { mode: 0o755 },
  );
  const out = join(METRICS_DIR, `.adoption-test-${process.pid}.json`);
  t.teardown(() => rmSync(out, { force: true }));
  const run = (...args) =>
    spawnSync(
      process.execPath,
      [
        new URL("../adoption.mjs", import.meta.url).pathname,
        "--interval-ms",
        "0",
        "--out",
        out,
        "--date",
        "2026-12-06",
        ...args,
      ],
      {
        encoding: "utf8",
        env: {
          ...process.env,
          PATH: `${dir}:${process.env.PATH}`,
          GH_TOKEN: TOKEN,
        },
      },
    );
  let r = run("--check");
  t.is(r.status, 2);
  r = run("--list");
  t.is(r.status, 0);
  t.regex(r.stdout, /any\n {2}acme\/app/);
  t.is(run("--check").status, 0);
  t.is(run("--date", "nope").status, 1);
  t.is(run("--max-pages", "11").status, 1);
  t.is(run("--org", "bad org").status, 1);
  for (const x of [r, run("--dry-run")])
    t.false((x.stdout + x.stderr).includes(TOKEN));
  t.false(readFileSync(out, "utf8").includes("acme/"));
});

test("CLI: missing gh exits 1; failing gh exits 3", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "adoption-cli-"));
  const run = (path) =>
    spawnSync(
      process.execPath,
      [new URL("../adoption.mjs", import.meta.url).pathname, "--check"],
      {
        encoding: "utf8",
        env: { PATH: path },
      },
    );
  t.is(run(dir).status, 1);
  writeFileSync(join(dir, "gh"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  t.is(
    spawnSync(
      process.execPath,
      [
        new URL("../adoption.mjs", import.meta.url).pathname,
        "--check",
        "--interval-ms",
        "0",
      ],
      { encoding: "utf8", env: { PATH: `${dir}:${process.env.PATH}` } },
    ).status,
    3,
  );
});

// ---- round 2 ----

test("repository and owner names dedupe case-insensitively", async (t) => {
  const { run } = fake(() =>
    resp(200, page([item("Acme/App"), item("acme/app"), item("ACME/Other")])),
  );
  const r = await runQuery(quick(run).search, "x", opts);
  t.deepEqual([...r.repos].sort(), ["acme/app", "acme/other"]);
  const f = await go(
    run
      ? fake(() => resp(200, page([item("Acme/App"), item("ACME/Other")]))).run
      : null,
    setup().file,
  );
  t.is(f.source.queries.any.distinctOwners, 1);
  t.is(f.source.queries.any.distinctRepos, 2);
  t.deepEqual(
    (
      await runQuery(
        quick(
          fake(() => resp(200, page([item("ADOBE/Spectrum-Design-Data")]))).run,
        ).search,
        "x",
        opts,
      )
    ).repos.size,
    0,
  );
});

test("malformed full_name, text_matches and total_count exit 4 without echoing content", async (t) => {
  for (const name of ["/", "/repo", "owner/", "a/b/c", "a b/c", 5]) {
    const f = fake(() =>
      resp(200, page([item("ok/ok"), { repository: { full_name: name } }])),
    );
    const e = await t.throwsAsync(runQuery(quick(f.run).search, "x", opts));
    t.is(e.code, 4);
    t.regex(e.message, /item 1 of page 1/);
    t.false(e.message.includes(String(name)) && String(name).length > 2);
  }
  const f = fake(() =>
    resp(200, page([item("a/b", { text_matches: "oops" })])),
  );
  t.is((await t.throwsAsync(runQuery(quick(f.run).search, "x", opts))).code, 4);
  for (const total of [-1, 1.5, "3", null]) {
    const g = fake(() => resp(200, { total_count: total, items: [] }));
    t.is((await t.throwsAsync(quick(g.run).search("x", 1))).code, 4);
  }
});

test("truncated is true whenever fewer items were seen than the total", async (t) => {
  const early = fake(() => resp(200, page([], 500)));
  t.true((await runQuery(quick(early.run).search, "x", opts)).truncated);
  const f422 = fake((q, p) =>
    p === 1
      ? resp(
          200,
          page(
            Array.from({ length: 100 }, (_, i) => item(`o/${i}`)),
            500,
          ),
        )
      : resp(422, {}),
  );
  t.true((await runQuery(quick(f422.run).search, "x", opts)).truncated);
});

test("the 1,000 cap boundary: exactly 1,000 is complete, 1,001 is truncated", async (t) => {
  const mk = (total) =>
    fake((q, p) =>
      p > 10
        ? resp(422, {})
        : resp(
            200,
            page(
              Array.from({ length: 100 }, (_, i) => item(`o/${p}-${i}`)),
              total,
            ),
          ),
    );
  t.false((await runQuery(quick(mk(1000).run).search, "x", opts)).truncated);
  t.true((await runQuery(quick(mk(1001).run).search, "x", opts)).truncated);
});

test("a 422 on page 1 is a rejected query (exit 3), not an empty result", async (t) => {
  const f = fake(() => resp(422, { message: "Validation Failed" }));
  t.is((await t.throwsAsync(runQuery(quick(f.run).search, "x", opts))).code, 3);
});

test("a 403 that is not a rate limit stops at once with exit 3", async (t) => {
  const f = fake(() => resp(403, { message: "Resource not accessible" }));
  const { search, sleeps } = quick(f.run);
  const e = await t.throwsAsync(search("x", 1));
  t.is(e.code, 3);
  t.regex(e.message, /not a rate limit/);
  t.is(f.calls.length, 1);
  t.deepEqual(sleeps, []);
});

test("a 403 is retried for each rate-limit signal", async (t) => {
  for (const [h, body] of [
    [{ "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1000030" }, {}],
    [{ "retry-after": "5" }, {}],
    [{}, { message: "You have exceeded a secondary rate limit" }],
  ]) {
    const f = fake((q, p, n) =>
      n === 1 ? resp(403, body, h) : resp(200, page([])),
    );
    const { search } = quick(f.run, { now: () => 1_000_000_000 });
    await search("x", 1);
    t.is(f.calls.length, 2);
  }
});

test("the x-ratelimit-remaining 0 check is what makes a bare 403 retryable", (t) => {
  const mk = (remaining) => ({
    headers: { "x-ratelimit-remaining": remaining, "x-ratelimit-reset": "100" },
    body: "{}",
  });
  t.not(
    rateLimitWait(mk("0"), 0, () => 0),
    null,
  );
  t.is(
    rateLimitWait(mk("5"), 0, () => 0),
    null,
  );
});

test("Retry-After: HTTP date, NaN, Infinity, negative, zero", (t) => {
  const now = () => Date.parse("2026-12-06T00:00:00Z");
  const w = (ra) =>
    rateLimitWait({ headers: { "retry-after": ra }, body: "" }, 0, now);
  t.is(w("Sun, 06 Dec 2026 00:00:30 GMT"), 30);
  t.is(w("Sat, 05 Dec 2026 00:00:00 GMT"), 1);
  t.is(w("1e309"), Infinity);
  t.is(w("-5"), 15);
  t.is(w("0"), 15);
  t.is(w("soon"), 15);
  t.is(w(""), 15);
  t.is(w("7"), 7);
});

test("an unbounded or too-long Retry-After exits 3 with no sleep", async (t) => {
  for (const ra of ["1e309", "Wed, 01 Jan 2031 00:00:00 GMT", "121"]) {
    const f = fake(() => resp(429, {}, { "retry-after": ra }));
    const { search, sleeps } = quick(f.run, {
      now: () => Date.parse("2026-12-06T00:00:00Z"),
    });
    t.is((await t.throwsAsync(search("x", 1))).code, 3, ra);
    t.deepEqual(sleeps, []);
  }
});

test("no sleep after the final retry", async (t) => {
  const f = fake(() => resp(429, {}, { "retry-after": "1" }));
  const { search, sleeps } = quick(f.run);
  await t.throwsAsync(search("x", 1));
  t.is(sleeps.length, 4);
});

test("gh stderr never reaches an error message", async (t) => {
  const search = makeSearch({
    run: async () => ({
      code: 1,
      stdout: "",
      stderr: `bad credentials ${TOKEN}`,
    }),
    intervalMs: 0,
  });
  const e = await t.throwsAsync(search("x", 1));
  t.false(e.message.includes(TOKEN));
  t.false(e.message.includes("credentials"));
});

test("describeError shows only the code of an unexpected error", (t) => {
  const e = Object.assign(new Error(`boom ${TOKEN} /secret/path`), {
    code: "EACCES",
  });
  t.deepEqual(describeError(e), { message: "error: EACCES", code: 1 });
  t.deepEqual(describeError(new Error("x")), {
    message: "error: failed",
    code: 1,
  });
  t.deepEqual(describeError(new AdoptionError(3, "net")), {
    message: "net",
    code: 3,
  });
});

// fake gh binary that records argv and env
const recorder = () => {
  const dir = mkdtempSync(join(tmpdir(), "adoption-rec-"));
  const bin = join(dir, "gh");
  const log = join(dir, "log.json");
  writeFileSync(
    bin,
    `#!/usr/bin/env node
require("fs").writeFileSync(${JSON.stringify(log)}, JSON.stringify({ argv: process.argv.slice(2), env: process.env }));
process.stdout.write("HTTP/2.0 200 OK\\r\\ncontent-type: x\\r\\n\\r\\n" + JSON.stringify({ total_count: 0, items: [] }));
`,
    { mode: 0o755 },
  );
  return { bin, log, dir };
};

test("gh is called with --hostname github.com and a sanitized environment", async (t) => {
  const { bin, log } = recorder();
  const poisoned = {
    ...process.env,
    GH_HOST: "git.corp.example.com",
    GH_ENTERPRISE_TOKEN: "ent-secret",
    GITHUB_ENTERPRISE_TOKEN: "ent-secret2",
    GH_REPO: "evil/repo",
    GH_DEBUG: "api",
    GH_FORCE_TTY: "1",
    GH_TOKEN: "dotcom-token",
    GITHUB_TOKEN: "dotcom-token2",
  };
  const out = await ghRunner(
    ["api", "--hostname", "github.com", "search/code"],
    { bin, env: poisoned },
  );
  t.is(out.code, 0);
  const rec = JSON.parse(readFileSync(log, "utf8"));
  t.deepEqual(rec.argv.slice(0, 3), ["api", "--hostname", "github.com"]);
  for (const k of [
    "GH_HOST",
    "GH_ENTERPRISE_TOKEN",
    "GITHUB_ENTERPRISE_TOKEN",
    "GH_REPO",
    "GH_DEBUG",
    "GH_FORCE_TTY",
  ])
    t.false(k in rec.env, k);
  t.is(rec.env.GH_TOKEN, "dotcom-token");
  t.is(rec.env.GITHUB_TOKEN, "dotcom-token2");
  t.is(rec.env.GH_PROMPT_DISABLED, "1");
  t.is(rec.env.GH_PAGER, "");
  t.is(rec.env.NO_COLOR, "1");
  t.false("GH_HOST" in ghEnv({ GH_HOST: "x" }));
});

test("the search client names the host on every request (via the real runner)", async (t) => {
  const { bin, log } = recorder();
  const search = makeSearch({
    run: (args) => ghRunner(args, { bin }),
    intervalMs: 0,
  });
  await search("x", 1);
  t.deepEqual(JSON.parse(readFileSync(log, "utf8")).argv.slice(0, 3), [
    "api",
    "--hostname",
    "github.com",
  ]);
});

test("a hung gh is killed at the timeout and maps to exit 3", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "adoption-hang-"));
  const bin = join(dir, "gh");
  writeFileSync(bin, "#!/bin/sh\nexec sleep 30\n", { mode: 0o755 });
  const e = await t.throwsAsync(ghRunner(["api"], { bin, timeoutMs: 200 }));
  t.is(e.code, 3);
  t.regex(e.message, /timed out/);
});

test("--out is confined to a plain .json file in the metrics directory", (t) => {
  const root = mkdtempSync(join(tmpdir(), "adoption-root-"));
  const outside = mkdtempSync(join(tmpdir(), "adoption-outside-"));
  const ok = resolveOut(join(root, "a.json"), root);
  t.true(ok.endsWith("a.json"));
  const cases = [
    "",
    join(outside, "a.json"),
    join(root, "..", "x.json"),
    join(root, "sub", "a.json"),
    join(root, "a.txt"),
  ];
  for (const c of cases) t.is(t.throws(() => resolveOut(c, root)).code, 1, c);
  symlinkSync(join(outside, "t.json"), join(root, "link.json"));
  t.is(t.throws(() => resolveOut(join(root, "link.json"), root)).code, 1);
  const linkDir = join(outside, "linked");
  symlinkSync(root, linkDir);
  t.is(t.throws(() => resolveOut(join(linkDir, "a.json"), root)).code, 1);
});

test("validDate is a strict calendar check", (t) => {
  t.true(validDate("2026-12-06"));
  t.true(validDate("2028-02-29"));
  for (const d of [
    "2026-02-30",
    "2026-13-01",
    "2026-1-1",
    "",
    "2026-12-06T00:00",
    undefined,
  ])
    t.false(validDate(d), String(d));
});

test("orgs are validated, lower-cased, deduped and sorted", (t) => {
  t.deepEqual(normalizeOrgs(["Zed", "adobe", "ADOBE"]), ["adobe", "zed"]);
  for (const bad of ["adobe-", "-adobe", "a b", "", "a/b"])
    t.is(t.throws(() => normalizeOrgs([bad])).code, 1, bad);
});

test("query order does not depend on --org order", async (t) => {
  const a = fake(() => resp(200, page([])));
  const b = fake(() => resp(200, page([])));
  await go(a.run, setup().file, { orgs: ["b", "a"] });
  await go(b.run, setup().file, { orgs: ["a", "b", "A"] });
  t.deepEqual(a.calls.map(qOf), b.calls.map(qOf));
});

test("schema checks: duplicate sources, impossible dates, wrong sort", (t) => {
  const d = good();
  d.sources.push(good().sources[0]);
  t.regex(validateAdoption(d).join(), /duplicate source/);
  t.regex(
    validateAdoption(mut((q) => (q.queriedAt = "2026-02-30"))).join(),
    /calendar date/,
  );
  t.deepEqual(
    mergeSource(
      { sources: [{ source: "b" }, { source: "Z" }] },
      { source: "a" },
    ).map((s) => s.source),
    ["Z", "a", "b"],
  );
});

test("readAdoption refuses symlinks, directories and oversized files", (t) => {
  const { dir, file } = setup();
  const real = join(dir, "real.json");
  writeFileSync(real, JSON.stringify(good()));
  symlinkSync(real, file);
  t.is(t.throws(() => readAdoption(file)).code, 4);
  t.is(t.throws(() => readAdoption(dir)).code, 4);
  const big = join(dir, "big.json");
  writeFileSync(big, " ".repeat(1024 * 1024 + 1));
  t.is(t.throws(() => readAdoption(big)).code, 4);
  t.notThrows(() => readAdoption(real));
});

test("a crash mid-write leaves the committed file intact and no temp file", (t) => {
  const { dir, file } = setup();
  writeFileSync(file, "old");
  const crash = (io) => t.throws(() => writeAtomic(file, "new", io));
  crash({
    renameSync: () => {
      throw new Error("rename failed");
    },
  });
  crash({
    writeFileSync: (f) => {
      writeFileSync(f, "ne");
      throw new Error("disk full");
    },
  });
  t.is(readFileSync(file, "utf8"), "old");
  t.deepEqual(readdirSync(dir), ["adoption.json"]);
  writeAtomic(file, "new");
  t.is(readFileSync(file, "utf8"), "new");
});

test("the temp file is created exclusively with a random name", (t) => {
  const { file } = setup();
  const seen = [];
  const io = {
    writeFileSync: (f, d, o) => {
      seen.push([f, o]);
      writeFileSync(f, d, o);
    },
  };
  writeAtomic(file, "a", io);
  writeAtomic(file, "b", io);
  t.is(seen[0][1].flag, "wx");
  t.not(seen[0][0], seen[1][0]);
  t.not(seen[0][0], `${file}.${process.pid}.tmp`);
});
