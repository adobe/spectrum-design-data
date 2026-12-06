// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import test from "ava";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { FILES, reduce } from "../lib/figma.mjs";
import { run } from "../lib/figma-run.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const alias = (id) => ({ type: "VARIABLE_ALIAS", id });

const raw = () => ({
  variableCollections: {
    C2: {
      id: "C2",
      key: "ck2",
      name: "Layout",
      description: "dropped",
      defaultModeId: "m3",
      hiddenFromPublishing: true,
      remote: false,
      variableIds: ["z", "a"],
      modes: [{ modeId: "m3", name: "Mobile" }],
    },
    R: {
      id: "R",
      key: "ckr",
      name: "Remote lib",
      defaultModeId: "mr",
      remote: true,
      modes: [{ modeId: "mr", name: "Mode 1" }],
    },
    C1: {
      id: "C1",
      key: "ck1",
      name: "Palette",
      defaultModeId: "m1",
      modes: [
        { modeId: "m1", name: "light" },
        { modeId: "m2", name: "dark" },
      ],
    },
  },
  variables: {
    z: {
      id: "z",
      key: "vk-z",
      name: "Component/Button/Fg",
      description: "dropped",
      scopes: ["ALL_SCOPES"],
      hiddenFromPublishing: false,
      resolvedType: "FLOAT",
      variableCollectionId: "C2",
      codeSyntax: { WEB: "button-fg", iOS: "dropped" },
      valuesByMode: { m3: 12 },
    },
    a: {
      id: "a",
      key: "vk-a",
      name: "Palette/Gray/25",
      resolvedType: "COLOR",
      variableCollectionId: "C1",
      valuesByMode: {
        m2: { r: 0, g: 0, b: 0, a: 1 },
        m1: { r: 1, g: 1, b: 1, a: 1 },
      },
    },
    hid: {
      id: "hid",
      key: "vk-hid",
      name: "Hidden/x",
      resolvedType: "FLOAT",
      hiddenFromPublishing: true,
      variableCollectionId: "C2",
      valuesByMode: { m3: alias("a") },
    },
    rem: {
      id: "rem",
      key: "vk-rem",
      name: "Remote/y",
      resolvedType: "FLOAT",
      remote: true,
      variableCollectionId: "C2",
      valuesByMode: { m3: 1 },
    },
  },
});

const walk = (v, f) => {
  if (Array.isArray(v)) v.forEach((x) => walk(x, f));
  else if (v && typeof v === "object") {
    f(v);
    Object.values(v).forEach((x) => walk(x, f));
  }
};

test("reduce keeps what the diff reads and drops the rest", (t) => {
  const r = reduce(raw());
  t.deepEqual(r.variables.z, {
    codeSyntax: { WEB: "button-fg" },
    id: "z",
    key: "vk-z",
    name: "Component/Button/Fg",
    resolvedType: "FLOAT",
    valuesByMode: { m3: 12 },
    variableCollectionId: "C2",
  });
  t.is(r.variables.hid.hiddenFromPublishing, true);
  t.is(r.variables.rem.remote, true);
  t.is(r.variableCollections.R.remote, true);
  t.false("remote" in r.variableCollections.C1);
  t.false("remote" in r.variables.a);
  t.deepEqual(r.variableCollections.C2, {
    defaultModeId: "m3",
    id: "C2",
    key: "ck2",
    modes: [{ modeId: "m3", name: "Mobile" }],
    name: "Layout",
  });
  const keys = new Set();
  walk(r, (o) => Object.keys(o).forEach((k) => keys.add(k)));
  for (const k of ["description", "scopes", "variableIds"])
    t.false(keys.has(k), k);
});

test("reduce output is sorted and independent of input key order", (t) => {
  const a = JSON.stringify(reduce(raw()));
  const shuffled = raw();
  shuffled.variables = Object.fromEntries(
    Object.entries(shuffled.variables).reverse(),
  );
  shuffled.variableCollections.C2.variableIds.reverse();
  t.is(JSON.stringify(reduce(shuffled)), a);
  const r = reduce(raw());
  t.deepEqual(Object.keys(r.variables), ["a", "hid", "rem", "z"]);
  t.deepEqual(Object.keys(r.variables.a.valuesByMode), ["m1", "m2"]);
  t.deepEqual(Object.keys(r), ["variableCollections", "variables"]);
});

const req = (m) => async (p) =>
  p.endsWith("/meta")
    ? { file: { name: "F", version: "7", last_touched_at: "T" } }
    : { meta: m };

test("run writes <id>.snapshot.json, byte-stable, rewritten when missing or stale", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "figma-snap-"));
  const base = {
    ids: ["ios"],
    outDir: dir,
    log: () => {},
    request: req(raw()),
  };
  const snap = join(dir, "ios.snapshot.json");
  const json = join(dir, "ios.figma.json");
  t.is(await run({ ...base, check: true }), 2);
  t.false(existsSync(snap));
  const saved = process.env.FIGMA_TOKEN;
  process.env.FIGMA_TOKEN = "figd_SENTINEL_not_a_real_token";
  t.is(await run(base), 0);
  process.env.FIGMA_TOKEN = saved;
  if (saved === undefined) delete process.env.FIGMA_TOKEN;
  for (const f of [snap, json])
    t.false(/SENTINEL|figd_/.test(readFileSync(f, "utf8")));
  const first = readFileSync(snap);
  t.is(first.toString().at(-1), "\n");
  t.true(first.toString().startsWith('{\n  "variableCollections"'));
  t.is(await run({ ...base, check: true }), 0);
  t.is(await run({ ...base, force: true }), 0);
  t.true(first.equals(readFileSync(snap)));
  // A missing snapshot with an unchanged figma.json: only the snapshot is written.
  const jsonBytes = readFileSync(json);
  rmSync(snap);
  t.is(await run({ ...base, check: true }), 2);
  t.is(await run(base), 0);
  t.true(first.equals(readFileSync(snap)));
  t.true(jsonBytes.equals(readFileSync(json)));
  // A stale snapshot is rewritten.
  writeFileSync(snap, "{}\n");
  t.is(await run({ ...base, check: true }), 2);
  await run(base);
  t.true(first.equals(readFileSync(snap)));
  // A value change moves the snapshot too.
  const changed = raw();
  changed.variables.z.valuesByMode.m3 = 13;
  t.is(await run({ ...base, request: req(changed) }), 0);
  t.not(readFileSync(snap).toString(), first.toString());
  // A malformed response writes nothing.
  const before = readFileSync(snap);
  await t.throwsAsync(() =>
    run({ ...base, force: true, request: async () => ({}) }),
  );
  t.true(before.equals(readFileSync(snap)));
  rmSync(dir, { recursive: true });
});

test("the HTTP layer refuses a write method", async (t) => {
  const { makeClient } = await import("../lib/figma-http.mjs");
  const request = makeClient({ token: "x" });
  for (const method of ["POST", "PUT", "DELETE", "PATCH"])
    await t.throwsAsync(() => request("/v1/files/K/variables", { method }), {
      code: 1,
    });
});

test("only the official main file keys are fetched", async (t) => {
  t.deepEqual(
    Object.fromEntries(Object.entries(FILES).map(([k, v]) => [k, v.key])),
    {
      web: "xHBWBBIe2eo5vwoCeNrC4Q",
      ios: "OQExiy8bX0pRqee71eAWX6",
      android: "Yzbd4jgLTo6KhEPZKwv1WA",
    },
  );
  const dir = mkdtempSync(join(tmpdir(), "figma-snap-"));
  const seen = [];
  await run({
    ids: ["web", "ios", "android"],
    outDir: dir,
    log: () => {},
    request: async (p) => {
      seen.push(p);
      return req(raw())(p);
    },
  });
  t.deepEqual(
    seen,
    Object.values(FILES).flatMap(({ key }) => [
      `/v1/files/${key}/meta`,
      `/v1/files/${key}/variables/local`,
    ]),
  );
  t.true(
    seen.every((p) =>
      /^\/v1\/files\/[A-Za-z0-9]+\/(meta|variables\/local)$/.test(p),
    ),
  );
  rmSync(dir, { recursive: true });
});

test("committed snapshots hold only the reduced fields, sorted, no secret", (t) => {
  const allowedVar = new Set([
    "id",
    "key",
    "name",
    "resolvedType",
    "variableCollectionId",
    "valuesByMode",
    "remote",
    "hiddenFromPublishing",
    "codeSyntax",
  ]);
  for (const id of Object.keys(FILES)) {
    const text = readFileSync(
      join(ROOT, `platforms/figma/${id}.snapshot.json`),
      "utf8",
    );
    t.false(/figd_|FIGMA_TOKEN|Bearer/.test(text), id);
    const s = JSON.parse(text);
    t.deepEqual(Object.keys(s), ["variableCollections", "variables"]);
    t.deepEqual(Object.keys(s.variables), Object.keys(s.variables).sort());
    for (const v of Object.values(s.variables)) {
      t.true(
        Object.keys(v).every((k) => allowedVar.has(k)),
        v.id,
      );
      t.deepEqual(Object.keys(v.codeSyntax ?? { WEB: 1 }), ["WEB"]);
    }
    const fig = JSON.parse(
      readFileSync(join(ROOT, `platforms/figma/${id}.figma.json`), "utf8"),
    );
    t.is(fig.counts.variables, Object.keys(s.variables).length, id);
  }
});

const cli = [
  process.env.DESIGN_DATA_CLI,
  join(ROOT, "sdk/target/release/design-data"),
  join(ROOT, "sdk/target/debug/design-data"),
].find((p) => p && existsSync(p));
const cliTest = cli ? test : test.skip;

const tally = (args) => {
  const r = spawnSync(cli, ["figma", "diff", ...args, "--format", "json"], {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 1 << 28,
  });
  if (r.status !== 0) throw new Error(`figma diff failed (${r.status})`);
  const c = {};
  for (const e of JSON.parse(r.stdout).entries)
    c[e.class] = (c[e.class] ?? 0) + 1;
  return c;
};
const snap = (id) => join(ROOT, `platforms/figma/${id}.snapshot.json`);

cliTest(
  "figma diff reads the committed snapshots and reproduces the pinned numbers",
  (t) => {
    t.deepEqual(
      tally([
        "--snapshot",
        snap("ios"),
        "--manifest",
        "platforms/ios/manifest.json",
        "--name-rule",
        "codesyntax-web",
        "--mode-map",
        "ios",
        "--contrast",
        "regular",
      ]),
      { match: 351, "multi-mode-mismatch": 6, "figma-only": 138 },
    );
    t.deepEqual(
      tally([
        "--snapshot",
        snap("android"),
        "--name-rule",
        "codesyntax-web",
        "--mode-map",
        "android",
        "--contrast",
        "regular",
      ]),
      {
        match: 88,
        "value-mismatch": 11,
        "multi-mode-mismatch": 10,
        "figma-only": 37,
      },
    );
  },
);

cliTest(
  "figma diff numbers move when a field the diff reads is dropped",
  (t) => {
    const dir = mkdtempSync(join(tmpdir(), "figma-snap-"));
    const args = (p) => [
      "--snapshot",
      p,
      "--name-rule",
      "codesyntax-web",
      "--mode-map",
      "android",
      "--contrast",
      "regular",
    ];
    const good = tally(args(snap("android")));
    for (const drop of ["codeSyntax", "hiddenFromPublishing"]) {
      const s = JSON.parse(readFileSync(snap("android"), "utf8"));
      walk(s, (o) => {
        delete o[drop];
      });
      const p = join(dir, `${drop}.json`);
      writeFileSync(p, JSON.stringify(s));
      t.notDeepEqual(tally(args(p)), good, drop);
    }
    rmSync(dir, { recursive: true });
  },
);
