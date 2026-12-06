// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language

import test from "ava";
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
import {
  NAME_RULES,
  canonical,
  contentHash,
  extract,
  inputHash,
  structureHash,
} from "../lib/figma.mjs";
import { FigmaError, makeClient, parseValue } from "../lib/figma-http.mjs";
import { run as runCli, writeAtomic } from "../lib/figma-run.mjs";

const mode = (modeId, name) => ({ modeId, name });
const alias = (id) => ({ type: "VARIABLE_ALIAS", id });
const withTypes = (m) => {
  for (const v of Object.values(m.variables)) v.resolvedType ??= "FLOAT";
  return m;
};
const meta = () =>
  withTypes({
    variableCollections: {
      C1: {
        id: "C1",
        name: "Palette",
        defaultModeId: "m1",
        modes: [mode("m1", "Light"), mode("m2", "Dark")],
      },
      C2: {
        id: "C2",
        name: "Layout",
        defaultModeId: "m3",
        modes: [mode("m3", "Mobile")],
      },
    },
    variables: {
      a: {
        id: "a",
        name: "Palette/Gray/25",
        variableCollectionId: "C1",
        valuesByMode: {
          m1: { r: 1, g: 1, b: 1, a: 1 },
          m2: { r: 0, g: 0, b: 0, a: 1 },
        },
      },
      op: {
        id: "op",
        name: "Opacity/65",
        variableCollectionId: "C2",
        valuesByMode: { m3: 65 },
      },
      t: {
        id: "t",
        name: "Component/Button/Bg",
        variableCollectionId: "C1",
        valuesByMode: {
          m1: { color: alias("a"), opacity: alias("op") },
          m2: alias("a"),
        },
      },
      ws: {
        id: "ws",
        name: "Component/Button/Fg",
        codeSyntax: { WEB: "button-fg" },
        variableCollectionId: "C2",
        valuesByMode: { m3: 12 },
      },
      hid: {
        id: "hid",
        name: "Hidden/x",
        hiddenFromPublishing: true,
        variableCollectionId: "C2",
        valuesByMode: { m3: 1 },
      },
      rem: {
        id: "rem",
        name: "Remote/y",
        remote: true,
        variableCollectionId: "C2",
        valuesByMode: { m3: 1 },
      },
      ur: {
        id: "ur",
        name: "Component/Button/Ur",
        variableCollectionId: "C2",
        valuesByMode: { m3: alias("gone") },
      },
    },
  });
const src = { fileKey: "K", fileName: "F", version: "1", lastModified: "t" };
const run = (m, rule = "codesyntax-web") =>
  extract(m, { platform: "ios", rule, source: src });

test("resolves aliases per mode, color+opacity, hex, skips hidden/remote", (t) => {
  const o = run(meta());
  t.deepEqual(o.names["button-bg"], { Dark: "#000000", Light: "#ffffffa6" });
  t.deepEqual(o.names["button-fg"], { Mobile: 12 });
  t.false("hidden-x" in o.names);
  t.is(o.counts.hidden, 1);
  t.is(o.counts.remote, 1);
  t.deepEqual(o.names["button-ur"], { Mobile: null });
  t.is(o.counts.unresolvedRemoteAliases, 1);
});

test("name rules", (t) => {
  const v = { name: "Component/Button/Bg Fill", codeSyntax: {} };
  t.is(NAME_RULES["strip-first-segment"](v), "Button/Bg Fill");
  t.is(NAME_RULES["codesyntax-web"](v), "button-bg fill");
  t.is(NAME_RULES["codesyntax-web"]({ ...v, codeSyntax: { WEB: "x" } }), "x");
});

test("output is deterministic and key-sorted", (t) => {
  const a = JSON.stringify(run(meta()));
  const m = meta();
  m.variables = Object.fromEntries(Object.entries(m.variables).reverse());
  t.is(JSON.stringify(run(m)), a);
  t.deepEqual(
    Object.keys(run(meta()).names),
    Object.keys(run(meta()).names).sort(),
  );
});

test("contentHash ignores variableIds order, sees a value change", (t) => {
  const a = meta();
  a.variableCollections.C1.variableIds = ["a", "t"];
  const b = meta();
  b.variableCollections.C1.variableIds = ["t", "a"];
  t.is(contentHash(a), contentHash(b));
  b.variables.ws.valuesByMode.m3 = 13;
  t.not(contentHash(a), contentHash(b));
  t.deepEqual(canonical({ b: 1, a: [2] }), { a: [2], b: 1 });
});

test("structureHash moves on structure only", (t) => {
  const base = structureHash(meta());
  const v = meta();
  v.variables.ws.valuesByMode.m3 = 99;
  t.is(structureHash(v), base);
  const mode = meta();
  mode.variableCollections.C1.modes.push(mode_("m9", "Contrast"));
  t.not(structureHash(mode), base);
  const seg = meta();
  seg.variables.ws.name = "Brand/Button/Fg";
  t.not(structureHash(seg), base);
});
const mode_ = mode;

const res = (status, body = {}, headers = {}) => ({
  status,
  ok: status < 400,
  headers: { get: (k) => headers[k] ?? null },
  json: async () => body,
});

test("http client refuses non-GET and foreign paths", async (t) => {
  const calls = [];
  const req = makeClient({
    token: "SECRET",
    fetchImpl: async (...a) => (calls.push(a), res(200)),
  });
  for (const method of ["POST", "PUT", "DELETE", "PATCH"])
    await t.throwsAsync(() => req("/v1/files/K/variables", { method }), {
      message: /read-only/,
    });
  await t.throwsAsync(() => req("/v1/me"), { message: /not allowed/ });
  t.is(calls.length, 0);
});

test("http client retries 429 with Retry-After, errors carry no token", async (t) => {
  const waits = [];
  let n = 0;
  const req = makeClient({
    token: "SECRET",
    sleep: async (ms) => waits.push(ms),
    fetchImpl: async (_u, o) => {
      t.is(o.method, "GET");
      return n++ < 2
        ? res(429, {}, { "retry-after": "3" })
        : res(200, { ok: 1 });
    },
  });
  t.deepEqual(await req("/v1/files/K/meta"), { ok: 1 });
  t.deepEqual(waits, [3000, 3000]);
  const bad = makeClient({ token: "SECRET", fetchImpl: async () => res(403) });
  const e = await t.throwsAsync(() => bad("/v1/files/K/meta"));
  t.false(e.message.includes("SECRET"));
});

test("structureHash segments: deep rename is neutral, first-segment change moves", (t) => {
  const m = (n1, n2) => ({
    variableCollections: { C: { name: "C", modes: [{ name: "L" }] } },
    variables: { a: { name: n1 }, b: { name: n2 } },
  });
  const base = structureHash(m("Comp/Button/Bg", "Comp/Button/Fg"));
  t.is(structureHash(m("Comp/Button/Bg2", "Comp/Button/Fg")), base);
  t.not(structureHash(m("Brand/Button/Bg", "Comp/Button/Fg")), base);
});

test("structureHash ignores remote collections and variables", (t) => {
  const base = structureHash(meta());
  const m = meta();
  m.variableCollections.R = {
    id: "R",
    name: "Lib",
    remote: true,
    modes: [mode("r", "Only")],
  };
  m.variables.rem2 = {
    id: "rem2",
    name: "Lib/z",
    remote: true,
    variableCollectionId: "R",
    valuesByMode: {},
  };
  t.is(structureHash(m), base);
});

test("inputHash moves with the rule", (t) => {
  t.not(
    inputHash(meta(), "codesyntax-web"),
    inputHash(meta(), "strip-first-segment"),
  );
  t.not(inputHash(meta(), "codesyntax-web"), contentHash(meta()));
});

test("collisions count per name; first resolved value wins", (t) => {
  const m = meta();
  m.variables.ws2 = {
    id: "ws2",
    name: "Zed/Button/Fg",
    codeSyntax: { WEB: "button-fg" },
    variableCollectionId: "C2",
    valuesByMode: { m3: 7 },
  };
  m.variables.ws3 = {
    id: "ws3",
    name: "Zed2/Button/Fg",
    codeSyntax: { WEB: "button-fg" },
    variableCollectionId: "C2",
    valuesByMode: { m3: 8 },
  };
  let o = run(m);
  t.is(o.counts.nameCollisions, 1);
  t.deepEqual(o.names["button-fg"], { Mobile: 12 });
  const n = meta();
  n.variables.ws.valuesByMode.m3 = alias("gone");
  n.variables.ws2 = {
    id: "ws2",
    name: "Zed/Button/Fg",
    codeSyntax: { WEB: "button-fg" },
    variableCollectionId: "C2",
    valuesByMode: { m3: 7 },
  };
  o = run(n);
  t.deepEqual(o.names["button-fg"], { Mobile: 7 });
});

test("a variable named __proto__ is an ordinary name", (t) => {
  const m = meta();
  m.variables.p = {
    id: "p",
    name: "X/__proto__",
    variableCollectionId: "C2",
    valuesByMode: { m3: 1 },
  };
  const o = run(m, "strip-first-segment");
  t.deepEqual(Object.keys(o.names).includes("__proto__"), true);
  t.true(JSON.stringify(o).includes('"__proto__"'));
  t.is(Object.getPrototypeOf({}).Mobile, undefined);
});

test("http client rejects traversal and non-allow-listed paths", async (t) => {
  let calls = 0;
  const req = makeClient({
    token: "S",
    fetchImpl: async () => (calls++, res(200)),
  });
  for (const p of [
    "/v1/files/../me",
    "/v1/files/%2e%2e/me",
    "/v1/files/K/../../me",
    "/v1/files/K/meta?x=1",
    "/v1/files/K/variables/local/",
    "/v1/files/K/variables",
    "/v1/files/K/comments",
    "/v1/files/K%2Fx/meta",
  ])
    await t.throwsAsync(() => req(p), { message: /not allowed/ }, p);
  await t.notThrowsAsync(() => req("/v1/files/abc123/meta"));
  await t.notThrowsAsync(() => req("/v1/files/abc123/variables/local"));
  t.is(calls, 2);
});

test("http client does not follow redirects (token stays on the API host)", async (t) => {
  const seen = [];
  const other = createServer(
    (q, r) => (seen.push(q.headers["x-figma-token"]), r.end("{}")),
  );
  const first = createServer((q, r) => {
    r.writeHead(302, {
      location: `http://127.0.0.1:${other.address().port}/x`,
    });
    r.end();
  });
  await Promise.all(
    [other, first].map((s) => new Promise((r) => s.listen(0, "127.0.0.1", r))),
  );
  const req = makeClient({
    token: "S",
    host: `http://127.0.0.1:${first.address().port}`,
  });
  await t.throwsAsync(() => req("/v1/files/K/meta"));
  t.deepEqual(seen, []);
  first.close();
  other.close();
});

test("http client caps Retry-After and times out", async (t) => {
  const slept = [];
  const long = makeClient({
    token: "S",
    sleep: async (ms) => slept.push(ms),
    fetchImpl: async () => res(429, {}, { "retry-after": "3600" }),
  });
  await t.throwsAsync(() => long("/v1/files/K/meta"), { message: /cap/ });
  t.deepEqual(slept, []);
  const hang = makeClient({
    token: "S",
    timeoutMs: 20,
    fetchImpl: (_u, o) =>
      new Promise((_, rej) =>
        o.signal.addEventListener("abort", () => rej(new Error("aborted"))),
      ),
  });
  await t.throwsAsync(() => hang("/v1/files/K/meta"), { message: /aborted/ });
});

const CLI = join(ROOT, "tools/platform-usage/figma-extract.mjs");

test("a malformed token is rejected with a message that never shows it", (t) => {
  for (const tok of [
    "abc\0def",
    "abc\rdef",
    "abc\ndef",
    "abc\u201Cdef",
    "",
    "has space",
  ]) {
    const e = t.throws(() => makeClient({ token: tok }), {
      instanceOf: FigmaError,
    });
    t.is(e.code, 1);
    if (tok) t.false(e.message.includes(tok));
  }
});

test("CLI: malformed or empty FIGMA_TOKEN exits 1 and prints nothing secret", (t) => {
  for (const tok of ["TOPSECRET\rx", "TOPSECRET\nx", "TOPSECRET\u201Cx", ""]) {
    const r = spawnSync("node", [CLI, "--check"], {
      env: { ...process.env, FIGMA_TOKEN: tok },
      encoding: "utf8",
    });
    t.is(r.status, 1);
    t.false((r.stdout + r.stderr).includes("TOPSECRET"));
  }
});

test("CLI: --token-file is accepted (not Node's --env-file) and an unknown flag exits 1", (t) => {
  const r = spawnSync("node", [CLI, "--token-file", "/nonexistent"], {
    env: { ...process.env, FIGMA_TOKEN: undefined },
    encoding: "utf8",
  });
  t.is(r.status, 1);
  t.regex(r.stderr, /FIGMA_TOKEN is not set/);
  t.is(spawnSync("node", [CLI, "--bogus"], { encoding: "utf8" }).status, 1);
});

test("errors thrown below fetch are redacted", async (t) => {
  const req = makeClient({
    token: "TOPSECRET",
    fetchImpl: async () => {
      throw new Error('bad header "TOPSECRET"');
    },
  });
  const e = await t.throwsAsync(() => req("/v1/files/K/meta"));
  t.is(e.code, 3);
  t.false(e.message.includes("TOPSECRET"));
});

test("http client rejects non-string paths and near-miss endpoints", async (t) => {
  const req = makeClient({ token: "S", fetchImpl: async () => res(200) });
  let n = 0;
  const evil = { toString: () => (n++ === 0 ? "/v1/files/K/meta" : "/v1/me") };
  await t.throwsAsync(() => req(evil), { message: /not allowed/ });
  for (const p of [
    "/v1/files/K/versions",
    "/v1/files/K/",
    "/v1/files/K",
    "/v1/files//meta",
    "/v1/files/K/meta/x",
    "/v1/files/K/variables/published",
    "//v1/files/K/meta",
  ])
    await t.throwsAsync(() => req(p), { message: /not allowed/ }, p);
});

test("no sleep after the final 429", async (t) => {
  const slept = [];
  const req = makeClient({
    token: "S",
    sleep: async (ms) => slept.push(ms),
    fetchImpl: async () => res(429),
  });
  const e = await t.throwsAsync(() => req("/v1/files/K/meta"));
  t.is(e.code, 3);
  t.is(slept.length, 4);
});

test("color+opacity whose color is a string variable is unresolved", (t) => {
  const m = meta();
  m.variables.s = {
    id: "s",
    name: "S/str",
    variableCollectionId: "C2",
    valuesByMode: { m3: "hello" },
  };
  m.variables.t.valuesByMode.m1 = { color: alias("s"), opacity: alias("op") };
  const o = run(m);
  t.is(o.names["button-bg"].Light, null);
  t.is(o.counts.unresolvedOtherAliases, 1);
});

test("parseValue strips quotes and inline comments", (t) => {
  t.is(parseValue("abc # note"), "abc");
  t.is(parseValue('"abc" # note'), "abc");
  t.is(parseValue(" 'abc'"), "abc");
  t.is(parseValue("abc#frag"), "abc#frag");
});

test("writeAtomic leaves the committed file intact on failure", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "figma-"));
  const f = join(dir, "a.json");
  writeFileSync(f, "old");
  t.throws(() =>
    writeAtomic(f, "new", {
      rename: () => {
        throw new Error("boom");
      },
    }),
  );
  t.is(readFileSync(f, "utf8"), "old");
  t.deepEqual(readdirSync(dir), ["a.json"]);
  writeAtomic(f, "new");
  t.is(readFileSync(f, "utf8"), "new");
  rmSync(dir, { recursive: true });
});

const fixtureReq = (m) => async (p) =>
  p.endsWith("/meta")
    ? { file: { name: "F", version: "7", last_touched_at: "T" } }
    : { meta: m };

test("run: round-trip is byte-stable, exit codes, malformed response writes nothing", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "figma-"));
  const base = { ids: ["android"], outDir: dir, log: () => {} };
  const request = fixtureReq(meta());
  t.is(await runCli({ ...base, request, check: true }), 2);
  t.deepEqual(readdirSync(dir), []);
  t.is(await runCli({ ...base, request }), 0);
  const f = join(dir, "android.figma.json");
  const first = readFileSync(f);
  t.is(await runCli({ ...base, request, check: true }), 0);
  t.is(await runCli({ ...base, request, force: true }), 0);
  t.true(first.equals(readFileSync(f)));
  const changed = meta();
  changed.variables.ws.valuesByMode.m3 = 13;
  t.is(await runCli({ ...base, request: fixtureReq(changed), check: true }), 2);
  const e = await t.throwsAsync(() =>
    runCli({ ...base, request: async () => ({}), force: true }),
  );
  t.is(e.code, 4);
  t.true(first.equals(readFileSync(f)));
  const half = async (p) =>
    p.endsWith("/meta")
      ? { file: { name: "F", version: "7", last_touched_at: "T" } }
      : { meta: {} };
  t.is(
    (await t.throwsAsync(() => runCli({ ...base, request: half, force: true })))
      .code,
    4,
  );
  t.true(first.equals(readFileSync(f)));
  t.is(
    (await t.throwsAsync(() => runCli({ ...base, ids: ["nope"], request })))
      .code,
    1,
  );
  rmSync(dir, { recursive: true });
});
