// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import test from "ava";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { Dataset } from "../pkg/node/design_data_wasm.js";
import { loadPlatformManifest } from "./helpers/platform-manifest.js";

const repo = fileURLToPath(new URL("../../..", import.meta.url));

const foundation = () =>
  Dataset.fromTokens([
    {
      name: { property: "background-color", component: "button" },
      value: "#aaa",
      uuid: "u-btn-bg",
    },
    {
      name: { property: "color", component: "button" },
      value: "#111",
      uuid: "u-btn-fg",
    },
  ]);

const manifest = (extra) => ({
  specVersion: "1.0.0-draft",
  foundationVersion: "1.0.0",
  platform: "fixture",
  ...extra,
});

function diffOf(m) {
  const ds = foundation();
  try {
    return ds.diffPlatform(m);
  } finally {
    ds.free();
  }
}

test("an override is a change attributed to its manifest entry", (t) => {
  const r = diffOf(
    manifest({ overrides: [{ target: "u-btn-bg", value: "#bbb" }] }),
  );
  t.is(r.base, "foundation");
  t.is(r.head, "fixture");
  t.is(r.error, undefined);
  t.is(r.diff.changes.length, 1);
  const c = r.diff.changes[0];
  t.is(c.change, "updated");
  t.is(c.id, "u-btn-bg");
  t.deepEqual(
    c.provenance.map((p) => [p.side, p.entry]),
    [["head", "/overrides/0"]],
  );
});

test("an added token has one row per field it sets, before absent", (t) => {
  const r = diffOf(
    manifest({
      extensions: {
        tokens: [
          {
            name: { property: "color", component: "toast" },
            value: "#000",
            description: "toast text",
            uuid: "u-new",
          },
        ],
      },
    }),
  );
  t.is(r.error, undefined);
  const c = r.diff.changes.find((x) => x.id === "u-new");
  t.is(c.change, "added");
  const row = (p) => c.fields.find((f) => f.path === p);
  t.is(row("value").new_value, "#000");
  t.is(row("value").original_value, undefined);
  t.is(row("description").new_value, "toast text");
  t.is(row("uuid"), undefined);
});

test("an override still has before and after rows", (t) => {
  const r = diffOf(
    manifest({ overrides: [{ target: "u-btn-bg", value: "#bbb" }] }),
  );
  const f = r.diff.changes[0].fields.find((x) => x.path === "value");
  t.is(f.original_value, "#aaa");
  t.is(f.new_value, "#bbb");
});

test("an exclude removes the token and names the exclude entry", (t) => {
  const r = diffOf(manifest({ exclude: ["property=color"] }));
  t.is(r.error, undefined);
  const removed = r.diff.changes.filter((c) => c.change === "removed");
  t.is(removed.length, 1);
  t.is(removed[0].id, "u-btn-fg");
  t.true(removed[0].provenance.length > 0);
  t.true(removed[0].provenance.every((p) => p.entry.startsWith("/exclude")));
});

test("a manifest that cannot be applied returns structured diagnostics, not a throw", (t) => {
  const r = diffOf(
    manifest({
      extensions: { relationships: [{ op: "remove", target: "zzz" }] },
    }),
  );
  t.is(r.diff, undefined);
  t.truthy(r.error);
  t.deepEqual(
    r.diagnostics.map((d) => d.code),
    ["SPEC-082"],
  );
  const r2 = diffOf(["not", "an", "object"]);
  t.is(r2.diff, undefined);
  t.is(r2.diagnostics[0].code, "SPEC-082");
});

test("an applied manifest with an error finding still diffs and carries the finding", (t) => {
  const r = diffOf(
    manifest({
      extensions: {
        tokens: [
          {
            name: { property: "corner-radius", component: "card" },
            value: "8px",
            uuid: "u-btn-bg",
            reason: "r",
          },
        ],
      },
    }),
  );
  t.is(r.error, undefined);
  t.deepEqual(
    r.diagnostics.map((d) => d.code),
    ["MANIFEST-008"],
  );
  t.true(r.diff.changes.length > 0);
});

test("pin: a foundationVersion that differs from the pin is a MANIFEST-002 error and still diffs", (t) => {
  const m = manifest({ overrides: [{ target: "u-btn-bg", value: "#bbb" }] });
  const ds = foundation();
  const bad = ds.diffPlatform(m, "2.0.0");
  const ok = ds.diffPlatform(m, "1.0.0");
  ds.free();
  t.deepEqual(
    bad.diagnostics.map((d) => [d.code, d.severity]),
    [["MANIFEST-002", "error"]],
  );
  t.is(bad.error, undefined);
  t.is(bad.diff.changes.length, 1);
  t.deepEqual(ok.diagnostics, []);
  t.is(ok.diff.changes.length, 1);
});

test("the dataset is unchanged and a second call gives the same diff", (t) => {
  const ds = foundation();
  const m = manifest({ overrides: [{ target: "u-btn-bg", value: "#bbb" }] });
  const a = ds.diffPlatform(m);
  const b = ds.diffPlatform(m);
  t.deepEqual(a, b);
  t.is(ds.diff(foundation()).updated.length, 0);
  ds.free();
});

test("a dataset with a platform applied refuses the diff", (t) => {
  const ds = foundation();
  ds.applyPlatform(manifest({}));
  const r = ds.diffPlatform(manifest({}));
  t.is(r.diff, undefined);
  t.is(r.diagnostics[0].code, "platform-applied");
  ds.free();
});

test("a lifecycle override is per-field rows on the platform that sets it", (t) => {
  const r = diffOf(
    manifest({
      overrides: [
        {
          target: "u-btn-bg",
          deprecatedIn: "3.2.0",
          deprecatedComment: "merged",
          replacedBy: "u-btn-fg",
        },
      ],
    }),
  );
  t.is(r.error, undefined);
  t.is(r.diff.changes.length, 1);
  const c = r.diff.changes[0];
  t.deepEqual(c.fields.map((f) => f.path).sort(), [
    "lifecycle.deprecatedComment",
    "lifecycle.deprecatedIn",
    "lifecycle.replacedBy",
  ]);
  const din = c.fields.find((f) => f.path === "lifecycle.deprecatedIn");
  t.is(din.new_value, "3.2.0");
  t.is(din.original_value, undefined);
  t.deepEqual(
    c.provenance.map((p) => p.entry),
    ["/overrides/0"],
  );
  // a platform that does not deprecate it reports no change
  t.is(diffOf(manifest({})).diff.changes.length, 0);
});

const cli = [
  process.env.DESIGN_DATA_CLI,
  process.env.CARGO_TARGET_DIR &&
    join(process.env.CARGO_TARGET_DIR, "debug/design-data"),
  join(repo, "sdk/target/debug/design-data"),
].find((p) => p && existsSync(p));

// CI always has the CLI (`sdk-wasm:build` depends on `cache-build`, which compiles it): a missing
// one fails there instead of skipping the parity tests.
if (!cli && process.env.CI) {
  test("the design-data CLI is available for the parity tests", (t) => {
    t.fail(
      "no design-data CLI found; set DESIGN_DATA_CLI or build sdk/target/debug/design-data",
    );
  });
}

for (const id of ["ios", "web-components"]) {
  (cli ? test : test.skip)(
    `${id}: equals design-data platform diff --json`,
    (t) => {
      const expected = JSON.parse(
        execFileSync(cli, ["platform", "diff", id, "--json"], {
          cwd: repo,
          encoding: "utf8",
          maxBuffer: 1 << 28,
        }),
      );
      const ds = Dataset.embedded();
      const r = ds.diffPlatform(loadPlatformManifest(repo, id));
      ds.free();
      t.is(r.error, undefined);
      t.true(r.diff.changes.length > 0);
      t.true(r.diff.changes.some((c) => c.provenance.length > 0));
      t.deepEqual({ base: r.base, head: r.head, diff: r.diff }, expected);
    },
  );
}

const aliasManifest = () => loadPlatformManifest(repo, "web-components");
const alias = (name, oldName, call) =>
  test(`${name} returns exactly what ${oldName} returns`, (t) => {
    const m = aliasManifest();
    const fresh = () => Dataset.embedded();
    t.deepEqual(call(fresh(), name, m), call(fresh(), oldName, m));
  });

alias("diffPlatformManifest", "diffPlatform", (d, n, m) => d[n](m));
alias("diagnosePlatformManifest", "diagnoseManifest", (d, n, m) => d[n](m));
alias("applyPlatformManifestChecked", "applyPlatformChecked", (d, n, m) =>
  d[n](m),
);
alias("applyPlatformManifest", "applyPlatform", (d, n, m) => d[n](m));

test("the deprecated names still work", (t) => {
  const m = aliasManifest();
  const d = Dataset.embedded();
  t.is(typeof d.diagnoseManifest(m).length, "number");
  t.is(d.diffPlatform(m).error, undefined);
  t.is(Dataset.embedded().applyPlatformChecked(m).error, undefined);
  t.is(typeof Dataset.embedded().applyPlatform(m), "object");
});
