// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import { readFileSync } from "node:fs";
import test from "ava";
import { Dataset } from "../pkg/node/design_data_wasm.js";

const field = (name) =>
  JSON.parse(
    readFileSync(
      new URL(
        `../../../packages/design-data/fields/${name}.json`,
        import.meta.url,
      ),
      "utf8",
    ),
  );

const BTN = "7c0c0000-0000-4000-8000-0000000000b1";
const SCHEME = "7c0c0000-0000-4000-8000-0000000000c1";
const SCALE = "7c0c0000-0000-4000-8000-0000000000c2";
const CONTRAST = "7c0c0000-0000-4000-8000-0000000000c3";
const DENSITY = "7c0c0000-0000-4000-8000-0000000000c4";

// The Studio path: a caller-owned foundation (its own fields, registry terms, components and
// mode sets) built with Dataset.fromSource, then the manifest methods on it.
function source(extra = {}) {
  return {
    tokens: [
      {
        uuid: "u-btn-bg",
        name: { property: "background-color", component: "button" },
        value: "#aaa",
      },
    ],
    modeSets: [
      {
        name: "colorScheme",
        uuid: SCHEME,
        modes: ["light", "dark"],
        default: "light",
      },
      {
        name: "scale",
        uuid: SCALE,
        modes: ["desktop", "mobile"],
        default: "desktop",
      },
      {
        name: "contrast",
        uuid: CONTRAST,
        modes: ["regular", "high"],
        default: "regular",
      },
      {
        name: "density",
        uuid: DENSITY,
        modes: ["cozy", "tight"],
        default: "cozy",
      },
    ],
    components: [{ name: "button", uuid: BTN }],
    fields: [field("component"), field("property"), field("renderingBehavior")],
    registries: {
      states: { values: [{ id: "default" }, { id: "zz-caller" }] },
    },
    ...extra,
  };
}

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

function run(m, method, input = source()) {
  const ds = Dataset.fromSource(input);
  try {
    return ds[method](m);
  } finally {
    ds.free();
  }
}

const codes = (diagnostics) => diagnostics.map((d) => d.code).sort();

test("(a) a manifest field and a token using it work on the caller's field catalog", (t) => {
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
  t.is(r.diff.changes.length, 1);
  t.is(r.diff.changes[0].change, "added");
  t.is(
    r.diff.changes[0].name,
    "background-color[component=button,renderingBehavior=transparent]",
  );
});

test("(a) a manifest that adds its own field is accepted on the caller's catalog", (t) => {
  const m = manifest({
    extensions: {
      fields: [
        {
          name: "elevationLevel",
          kind: "semantic",
          registry: null,
          validation: "none",
          valueType: "integer",
          serialization: { position: 90 },
        },
      ],
      tokens: [ghost({ elevationLevel: 2 }, "u-int")],
    },
  });
  t.deepEqual(run(m, "diagnoseManifest"), []);
  t.is(
    run(m, "diffPlatform").diff.changes[0].name,
    "background-color[component=button,elevationLevel=2]",
  );
});

test("(a) the caller's field catalog replaces the embedded one, it is not merged", (t) => {
  const zzFeel = (position) =>
    manifest({
      extensions: {
        fields: [
          {
            name: "zzFeel",
            kind: "semantic",
            registry: null,
            validation: "none",
            serialization: { position },
          },
        ],
      },
    });
  const moved = {
    ...field("renderingBehavior"),
    serialization: { position: 77 },
  };
  const input = source({
    fields: [field("component"), field("property"), moved],
  });
  // Position 30 is renderingBehavior's in the embedded catalog; the caller moved it to 77.
  t.deepEqual(run(zzFeel(30), "diagnoseManifest", input), []);
  t.deepEqual(codes(run(zzFeel(77), "diagnoseManifest", input)), [
    "MANIFEST-017",
  ]);
  // Without the key the embedded catalog applies.
  const embedded = source();
  delete embedded.fields;
  t.deepEqual(codes(run(zzFeel(30), "diagnoseManifest", embedded)), [
    "MANIFEST-017",
  ]);
});

test("(a) a non-empty caller list drops the embedded fields it omits", (t) => {
  const zzFeel = manifest({
    extensions: {
      fields: [
        {
          name: "zzFeel",
          kind: "semantic",
          registry: null,
          validation: "none",
          serialization: { position: 30 },
        },
      ],
    },
  });
  // renderingBehavior (embedded position 30) is not in the caller's list, so it is gone.
  const input = source({ fields: [field("component"), field("property")] });
  t.deepEqual(run(zzFeel, "diagnoseManifest", input), []);
  const kept = source({
    fields: [field("component"), field("property"), field("renderingBehavior")],
  });
  t.deepEqual(codes(run(zzFeel, "diagnoseManifest", kept)), ["MANIFEST-017"]);
});

test("(c) an embedded term absent from the caller's registry is not found", (t) => {
  const add = (id) =>
    manifest({ extensions: { registry: { states: [{ id }] } } });
  // "hover" is an embedded state; the caller's states registry lacks it, so it is added.
  t.deepEqual(run(add("hover"), "diagnoseManifest"), []);
  // With no caller registry the embedded one holds it and the term is skipped.
  const embedded = source();
  delete embedded.registries;
  t.deepEqual(codes(run(add("hover"), "diagnoseManifest", embedded)), [
    "MANIFEST-015",
  ]);
});

test("(d) a catalog without renderingBehavior: what a token using it gets", (t) => {
  const m = manifest({
    extensions: {
      tokens: [ghost({ renderingBehavior: "transparent" }, "u-ghost")],
    },
  });
  const input = source({ fields: [field("component"), field("property")] });
  const d = run(m, "diagnoseManifest", input);
  const applied = run(m, "applyPlatformChecked", input);
  const r = run(m, "diffPlatform", input);
  // The manifest path does not check a token's fields against the catalog (that is a validate
  // rule), so a field the catalog lacks raises nothing and still serializes into the name.
  t.deepEqual(d, []);
  t.is(applied.error, undefined);
  t.deepEqual(applied.diagnostics, []);
  t.is(
    r.diff.changes[0].name,
    "background-color[component=button,renderingBehavior=transparent]",
  );
});

test("(b) a component rename by uuid works on a fromSource dataset", (t) => {
  const m = manifest({
    extensions: {
      components: [
        {
          op: "rename",
          uuid: BTN,
          name: "pill-button",
          basis: { name: "button" },
        },
      ],
    },
  });
  t.deepEqual(run(m, "diagnoseManifest"), []);
  const r = run(m, "diffPlatform");
  t.is(r.error, undefined);
  const renamed = r.diff.changes.find(
    (c) => c.layer === "component" && c.change === "renamed",
  );
  t.truthy(renamed);
  t.is(renamed.before, "button");
  t.is(renamed.component, "pill-button");
});

test("(b) a mode-set rename by uuid works, and the guard refuses colorScheme, scale and contrast", (t) => {
  const rename = (uuid, name) =>
    manifest({ extensions: { modeSets: [{ op: "rename", uuid, name }] } });
  const ok = rename(DENSITY, "spacing");
  t.deepEqual(run(ok, "diagnoseManifest"), []);
  const applied = run(ok, "applyPlatformChecked");
  t.is(applied.error, undefined);
  const r = run(ok, "diffPlatform");
  t.is(r.error, undefined);
  t.true(
    r.diff.changes.some((c) => c.change === "renamed"),
    JSON.stringify(r.diff.changes),
  );
  for (const uuid of [SCHEME, SCALE, CONTRAST]) {
    const m = rename(uuid, "renamed");
    const d = run(m, "diagnoseManifest");
    t.deepEqual(codes(d), ["MANIFEST-013"]);
    t.true(d[0].message.includes("cannot be renamed"));
    t.truthy(run(m, "applyPlatformChecked").error);
  }
});

test("(c) a manifest registry term lands on the caller's registry", (t) => {
  const add = (id) =>
    manifest({ extensions: { registry: { states: [{ id }] } } });
  t.deepEqual(run(add("zz-new"), "diagnoseManifest"), []);
  // zz-caller exists only in the caller's registry; the embedded states registry lacks it.
  const dup = run(add("zz-caller"), "diagnoseManifest");
  t.deepEqual(codes(dup), ["MANIFEST-015"]);
  // The caller's registry replaced the embedded one whole: an embedded-only term is new.
  t.deepEqual(run(add("hover"), "diagnoseManifest"), []);
  // A registry the caller did not supply keeps the embedded terms.
  const embeddedSizes = manifest({
    extensions: { registry: { sizes: [{ id: "m" }] } },
  });
  t.deepEqual(codes(run(embeddedSizes, "diagnoseManifest")), ["MANIFEST-015"]);
});

test("omitting fields and registries keeps the embedded catalogs", (t) => {
  const input = source();
  delete input.fields;
  delete input.registries;
  const m = manifest({
    extensions: {
      tokens: [ghost({ renderingBehavior: "transparent" }, "u-ghost")],
      registry: { states: [{ id: "hover" }] },
    },
  });
  t.deepEqual(codes(run(m, "diagnoseManifest", input)), ["MANIFEST-015"]);
});

test("an empty fields list is an empty catalog", (t) => {
  const m = manifest({
    extensions: {
      fields: [
        {
          name: "zzFeel",
          kind: "semantic",
          registry: null,
          validation: "none",
          serialization: { position: 30 },
        },
      ],
    },
  });
  t.deepEqual(run(m, "diagnoseManifest", source({ fields: [] })), []);
});

test("malformed fields and registries fail with a located error", (t) => {
  const bad = (patch, pattern) =>
    t.throws(() => Dataset.fromSource(source(patch)), { message: pattern });
  bad({ fields: ["x"] }, /fields\[0\]/);
  bad({ fields: [{ position: 1 }] }, /fields\[0\].*name/);
  bad(
    { fields: [{ name: "a" }] },
    /fields\[0\] \('a'\).*serialization\.position/,
  );
  bad(
    { fields: [field("component"), field("component")] },
    /fields\[1\].*duplicate field name 'component'/,
  );
  bad(
    {
      fields: [
        field("component"),
        {
          ...field("property"),
          serialization: field("component").serialization,
        },
      ],
    },
    /fields\[1\].*duplicate serialization\.position/,
  );
  bad({ registries: { states: {} } }, /registries\.states.*values/);
  bad({ registries: { states: [] } }, /registries\.states.*values/);
  bad(
    { registries: { states: { values: [{}] } } },
    /registries\.states\.values\[0\].*id/,
  );
  bad({ fields: "x" }, /^fields: expected an array/);
  bad({ registries: "x" }, /^registries: expected an object/);
  bad({ registries: [] }, /^registries: expected an object/);
  bad(
    { registries: { states: { values: [{ id: "a" }, { id: "a" }] } } },
    /registries\.states\.values\[1\].*duplicate id 'a'/,
  );
  bad(
    { registries: { states: { values: [{ id: " " }] } } },
    /registries\.states\.values\[0\].*nonempty/,
  );
  bad(
    {
      fields: [
        { ...field("component"), uuid: "same" },
        { ...field("property"), uuid: "same" },
      ],
    },
    /fields\[1\].*duplicate uuid 'same'/,
  );
  bad(
    { registries: { nope: { values: [] } } },
    /registries\.nope.*unknown registry/,
  );
});
