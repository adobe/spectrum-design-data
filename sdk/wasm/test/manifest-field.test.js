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
import { Dataset } from "../pkg/node/design_data_wasm.js";

// The Studio path: Dataset.fromTokens(foundationTokens), then a manifest that adds a field
// and tokens using it. Every call gets a fresh dataset because applyPlatformChecked mutates.
const foundationTokens = [
  {
    name: { property: "background-color", component: "button" },
    value: "#aaa",
    uuid: "u-btn-bg",
  },
];
const fresh = () => Dataset.fromTokens(foundationTokens);

const manifest = (extra) => ({
  specVersion: "1.0.0-draft",
  foundationVersion: "1.0.0",
  platform: "fixture",
  ...extra,
});

const ghost = (name, uuid) => ({
  name: { property: "background-color", component: "button", ...name },
  value: "#0000",
  uuid,
  reason: "r",
});

function run(m, method) {
  const ds = fresh();
  try {
    return ds[method](m);
  } finally {
    ds.free();
  }
}

const integerField = {
  name: "elevationLevel",
  kind: "semantic",
  registry: null,
  validation: "none",
  valueType: "integer",
  excludeFromLegacyKey: true,
  serialization: { position: 90 },
};

test("renderingBehavior: transparent passes diagnose, applyPlatformChecked and shows in the diff", (t) => {
  const m = manifest({
    extensions: {
      tokens: [ghost({ renderingBehavior: "transparent" }, "u-ghost")],
    },
  });
  t.deepEqual(run(m, "diagnoseManifest"), []);
  const applied = run(m, "applyPlatformChecked");
  t.is(applied.error, undefined);
  t.deepEqual(applied.diagnostics, []);
  const r = run(m, "diffPlatform");
  t.is(r.error, undefined);
  t.deepEqual(r.diagnostics, []);
  t.is(r.diff.changes.length, 1);
  const [c] = r.diff.changes;
  t.is(c.change, "added");
  t.is(c.id, "u-ghost");
  t.is(
    c.name,
    "background-color[component=button,renderingBehavior=transparent]",
  );
  // An added token has one row per field it sets, the name keys included.
  const row = c.fields.find((f) => f.path === "name.renderingBehavior");
  t.is(row.new_value, "transparent");
  t.is(row.original_value, undefined);
});

test("an integer-valued manifest field is accepted and shown as digits", (t) => {
  const m = manifest({
    extensions: {
      fields: [integerField],
      tokens: [ghost({ elevationLevel: 2 }, "u-int")],
    },
  });
  t.deepEqual(run(m, "diagnoseManifest"), []);
  t.is(run(m, "applyPlatformChecked").error, undefined);
  const r = run(m, "diffPlatform");
  t.is(
    r.diff.changes[0].name,
    "background-color[component=button,elevationLevel=2]",
  );
});

test("a wrong-typed value for an integer field is SPEC-137 in diagnoseManifest and applyPlatformChecked", (t) => {
  const m = manifest({
    extensions: {
      fields: [integerField],
      tokens: [ghost({ elevationLevel: "two" }, "u-bad")],
    },
  });
  const d = run(m, "diagnoseManifest");
  t.deepEqual(
    d.map((x) => [x.code, x.severity, x.message]),
    [
      [
        "SPEC-137",
        "error",
        'name.elevationLevel must be an integer, found "two"',
      ],
    ],
  );
  t.is(d[0].target, "u-bad");
  t.is(d[0].entry, "/extensions/tokens/0/name/elevationLevel");
  const applied = run(m, "applyPlatformChecked");
  t.is(applied.error, undefined);
  t.deepEqual(
    applied.diagnostics.map((x) => x.code),
    ["SPEC-137"],
  );
  const r = run(m, "diffPlatform");
  t.is(
    r.diff.changes[0].name,
    "background-color[component=button,elevationLevel=two]",
  );
});

test("a name key no catalog declares is the warning MANIFEST-019", (t) => {
  const m = manifest({
    extensions: { tokens: [ghost({ zzNoSuchField: "x" }, "u-unk")] },
  });
  const d = run(m, "diagnoseManifest");
  t.deepEqual(
    d.map((x) => [x.code, x.severity]),
    [["MANIFEST-019", "warning"]],
  );
  t.true(d[0].message.includes("zzNoSuchField"));
});

test("a string-array field value is shown joined by commas", (t) => {
  const m = manifest({
    extensions: {
      fields: [{ ...integerField, valueType: "stringArray" }],
      tokens: [ghost({ elevationLevel: ["a", "b"] }, "u-arr")],
    },
  });
  t.deepEqual(run(m, "diagnoseManifest"), []);
  t.is(
    run(m, "diffPlatform").diff.changes[0].name,
    "background-color[component=button,elevationLevel=a,b]",
  );
});

test("MANIFEST-017 and MANIFEST-018 through diagnoseManifest and diffPlatform", (t) => {
  const collide = manifest({
    extensions: {
      fields: [{ ...integerField, serialization: { position: 30 } }],
    },
  });
  const d = run(collide, "diagnoseManifest");
  t.deepEqual(
    d.map((x) => x.code),
    ["MANIFEST-017"],
  );
  t.is(d[0].severity, "error");
  t.true(d[0].message.includes("renderingBehavior"));

  const noPosition = { ...integerField };
  delete noPosition.serialization;
  const missing = manifest({ extensions: { fields: [noPosition] } });
  const d18 = run(missing, "diagnoseManifest");
  t.deepEqual(
    d18.map((x) => x.code),
    ["MANIFEST-018"],
  );
  t.is(d18[0].severity, "error");
  const r = run(missing, "diffPlatform");
  t.truthy(r.error);
  t.true(r.diagnostics.some((x) => x.code === "MANIFEST-018"));
});

test("op: replace of the foundation renderingBehavior field raises nothing and changes nothing", (t) => {
  const m = manifest({
    extensions: {
      fields: [
        {
          op: "replace",
          name: "renderingBehavior",
          kind: "semantic",
          registry: null,
          validation: "advisory",
          serialization: { position: 30 },
        },
      ],
    },
  });
  t.deepEqual(run(m, "diagnoseManifest"), []);
  const r = run(m, "diffPlatform");
  t.deepEqual(r.diagnostics, []);
  t.deepEqual(r.diff.changes, []);
});

test("a component rename is skipped on fromTokens and works on Dataset.embedded()", (t) => {
  const rename = manifest({
    extensions: {
      components: [
        {
          op: "rename",
          uuid: "0b67ab36-5674-4aea-95f6-953758d5d9d3",
          name: "pill-button",
          basis: { name: "button" },
        },
      ],
    },
  });
  t.deepEqual(run(rename, "diagnoseManifest"), []);
  t.deepEqual(run(rename, "diffPlatform").diff.changes, []);

  const ds = Dataset.embedded();
  try {
    t.deepEqual(ds.diagnoseManifest(rename), []);
    const r = ds.diffPlatform(rename);
    t.is(r.error, undefined);
    const renamed = r.diff.changes.find(
      (c) => c.layer === "component" && c.change === "renamed",
    );
    t.truthy(renamed);
    t.is(renamed.before, "button");
    t.is(renamed.component, "pill-button");
  } finally {
    ds.free();
  }
});
