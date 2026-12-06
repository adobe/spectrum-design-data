// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language

import test from "ava";
import {
  NAME_RULES,
  canonical,
  contentHash,
  extract,
  structureHash,
} from "../lib/figma.mjs";
import { makeClient } from "../lib/figma-http.mjs";

const mode = (modeId, name) => ({ modeId, name });
const alias = (id) => ({ type: "VARIABLE_ALIAS", id });
const meta = () => ({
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
