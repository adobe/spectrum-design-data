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

const codes = (diagnostics) => diagnostics.map((d) => d.code).sort();

function diagnose(m, pin) {
  const ds = foundation();
  try {
    return ds.diagnoseManifest(m, pin);
  } finally {
    ds.free();
  }
}

test("a clean manifest has no diagnostics", (t) => {
  t.deepEqual(
    diagnose(
      manifest({
        overrides: [{ target: "u-btn-bg", value: "#bbb", reason: "r" }],
      }),
    ),
    [],
  );
});

test("MANIFEST-008: an owned token reuses a foundation uuid", (t) => {
  const d = diagnose(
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
  t.deepEqual(codes(d), ["MANIFEST-008"]);
  t.is(d[0].severity, "error");
  t.true(d[0].message.includes("MANIFEST-008"));
});

test("MANIFEST-010: an override that sets what the foundation has", (t) => {
  const d = diagnose(
    manifest({
      overrides: [{ target: "u-btn-bg", value: "#aaa", reason: "r" }],
    }),
  );
  t.deepEqual(codes(d), ["MANIFEST-010"]);
  t.is(d[0].severity, "warning");
  t.is(d[0].entry, "/overrides/0");
});

test("MANIFEST-011: an override whose basis drifted", (t) => {
  const d = diagnose(
    manifest({
      overrides: [
        {
          target: "u-btn-bg",
          value: "#bbb",
          basis: { value: "#999" },
          reason: "r",
        },
      ],
    }),
  );
  t.deepEqual(codes(d), ["MANIFEST-011"]);
  t.is(d[0].severity, "warning");
});

test("MANIFEST-012: two entries for one target", (t) => {
  const d = diagnose(
    manifest({
      overrides: [
        { target: "u-btn-bg", value: "#bbb", reason: "a" },
        { target: "u-btn-bg", value: "#ccc", reason: "b" },
      ],
    }),
  );
  t.deepEqual(codes(d), ["MANIFEST-012"]);
  t.is(d[0].severity, "warning");
});

const collidingRename = manifest({
  overrides: [
    {
      target: "u-btn-bg",
      name: { property: "color", component: "button" },
      reason: "r",
    },
  ],
});

test("MANIFEST-013: a rename onto a taken name is one structured error, not a throw", (t) => {
  const d = diagnose(collidingRename);
  t.deepEqual(codes(d), ["MANIFEST-013"]);
  t.is(d[0].severity, "error");
});

test("the pin is compared when given", (t) => {
  const d = diagnose(manifest({}), "2.0.0");
  t.deepEqual(codes(d), ["MANIFEST-002"]);
  t.deepEqual(codes(diagnose(manifest({}), "1.0.0")), []);
});

test("diagnoseManifest does not change the dataset", (t) => {
  const ds = foundation();
  try {
    ds.diagnoseManifest(
      manifest({
        overrides: [{ target: "u-btn-bg", value: "#bbb", reason: "r" }],
      }),
    );
    t.is(ds.query("component=button").length, 2);
    t.is(
      ds.query("component=button").find((x) => x.raw.uuid === "u-btn-bg").raw
        .value,
      "#aaa",
    );
  } finally {
    ds.free();
  }
});

test("applyPlatform still throws a string-bearing error on a bad manifest", (t) => {
  const ds = foundation();
  try {
    const e = t.throws(() => ds.applyPlatform(collidingRename));
    t.true(e.message.includes("MANIFEST-013"));
  } finally {
    ds.free();
  }
});

test("applyPlatformChecked returns the failure and leaves the dataset unchanged", (t) => {
  const ds = foundation();
  try {
    const before = {
      count: ds.tokenCount(),
      value: ds.resolveReference("{button-background-color}", {}).value,
    };
    const r = ds.applyPlatformChecked(collidingRename);
    t.true(r.error.includes("MANIFEST-013"));
    t.deepEqual(codes(r.diagnostics), ["MANIFEST-013"]);
    t.deepEqual(r.modeSetRestrictions, {});
    t.is(ds.tokenCount(), before.count);
    t.is(
      ds.resolveReference("{button-background-color}", {}).value,
      before.value,
    );
    t.is(ds.query("component=button").length, 2);
  } finally {
    ds.free();
  }
});

test("applyPlatformChecked applies a good manifest and reports its warnings", (t) => {
  const ds = foundation();
  try {
    const r = ds.applyPlatformChecked(
      manifest({
        overrides: [{ target: "u-btn-bg", value: "#aaa", reason: "r" }],
      }),
    );
    t.is(r.error, undefined);
    t.deepEqual(codes(r.diagnostics), ["MANIFEST-010"]);
  } finally {
    ds.free();
  }
  const ds2 = foundation();
  try {
    const ok = ds2.applyPlatformChecked(
      manifest({
        overrides: [{ target: "u-btn-bg", value: "#bbb", reason: "r" }],
      }),
    );
    t.deepEqual(ok.diagnostics, []);
    t.is(
      ds2.query("component=button").find((x) => x.raw.uuid === "u-btn-bg").raw
        .value,
      "#bbb",
    );
  } finally {
    ds2.free();
  }
});

test("after applyPlatformChecked, query returns the applied records with provenance", (t) => {
  const ds = foundation();
  try {
    ds.applyPlatformChecked(
      manifest({
        overrides: [{ target: "u-btn-bg", value: "#bbb", reason: "r" }],
      }),
    );
    const { raw } = ds
      .query("component=button")
      .find((x) => x.raw.uuid === "u-btn-bg");
    t.is(raw.value, "#bbb");
    t.deepEqual(raw.overriddenFrom, { value: "#aaa" });
    t.deepEqual(raw.overriddenBy, { platform: "fixture" });
  } finally {
    ds.free();
  }
});

const rename = manifest({
  overrides: [
    {
      target: "u-btn-bg",
      name: {
        property: "background-color",
        component: "button",
        variant: "accent",
      },
      reason: "r",
    },
  ],
});
const oldName = "{button-background-color}";

for (const method of ["applyPlatform", "applyPlatformChecked"]) {
  test(`${method} drops the old legacy name from resolveReference after a rename`, (t) => {
    const ds = foundation();
    try {
      t.is(ds.resolveReference(oldName, {}).value, "#aaa");
      ds[method](rename);
      t.is(ds.resolveReference(oldName, {}), undefined);
    } finally {
      ds.free();
    }
  });
}

test("diagnoseManifest on a dataset with a platform applied is one clear error", (t) => {
  const ds = foundation();
  try {
    const m = manifest({
      overrides: [{ target: "u-btn-bg", value: "#bbb", reason: "r" }],
    });
    ds.applyPlatform(m);
    const d = ds.diagnoseManifest(m);
    t.deepEqual(codes(d), ["platform-applied"]);
    t.is(d[0].severity, "error");
  } finally {
    ds.free();
  }
});

test("applyPlatformChecked refuses a second apply with an error", (t) => {
  const ds = foundation();
  try {
    const m = manifest({
      overrides: [{ target: "u-btn-bg", value: "#bbb", reason: "r" }],
    });
    t.is(ds.applyPlatformChecked(m).error, undefined);
    const r = ds.applyPlatformChecked(m);
    t.truthy(r.error);
    t.deepEqual(codes(r.diagnostics), ["platform-applied"]);
  } finally {
    ds.free();
  }
});

for (const bad of [null, 5, "x", []]) {
  test(`a non-object manifest (${JSON.stringify(bad)}) is an error, not clean`, (t) => {
    const ds = foundation();
    try {
      const d = ds.diagnoseManifest(bad);
      t.is(d.length, 1);
      t.is(d[0].severity, "error");
      const r = ds.applyPlatformChecked(bad);
      t.truthy(r.error);
      t.is(r.diagnostics.length, 1);
    } finally {
      ds.free();
    }
  });
}

test("the pin message does not mention project files", (t) => {
  const [d] = diagnose(manifest({}), "2.0.0");
  t.is(d.code, "MANIFEST-002");
  t.false(/design-data\.toml|\[source\]/.test(d.message));
  t.true(d.message.includes("2.0.0"));
});

test("the generated types narrow severity", async (t) => {
  const { readFile } = await import("node:fs/promises");
  const dts = await readFile(
    new URL("../pkg/node/design_data_wasm.d.ts", import.meta.url),
    "utf8",
  );
  t.true(dts.includes('severity: "error" | "warning" | "info"'));
});

test("MANIFEST-016: a correct op: replace raises nothing on a dataset with no catalogs", (t) => {
  const record = {
    $id: "https://example.com/components/button",
    name: "button",
    displayName: "Button",
    meta: { category: "actions", documentationUrl: "https://example.com" },
  };
  for (const op of ["replace", undefined]) {
    const d = diagnose(
      manifest({ extensions: { components: [{ ...record, op }] } }),
    );
    t.false(codes(d).includes("MANIFEST-016"), JSON.stringify(d));
  }
});

test("op: rename on a component is skipped on a dataset with no components", (t) => {
  const entry = {
    op: "rename",
    uuid: "7c0c0000-0000-4000-8000-000000000001",
    name: "pill-button",
    basis: { name: "button" },
  };
  const m = manifest({ extensions: { components: [entry] } });
  // The Dataset holds no components catalog, so it cannot tell an unknown uuid from an
  // unloaded catalog: no MANIFEST-013, and the entry is not added as a component.
  t.deepEqual(diagnose(m), []);
  const ds = foundation();
  try {
    const r = ds.applyPlatformChecked(m);
    t.is(r.error, undefined);
    t.deepEqual(r.diagnostics, []);
  } finally {
    ds.free();
  }
});

test("MANIFEST-017 and MANIFEST-018: a manifest field's position and shape", (t) => {
  const field = (extra) => ({
    name: "zzFeel",
    kind: "semantic",
    registry: null,
    validation: "none",
    serialization: { position: 50 },
    ...extra,
  });
  const run = (...fields) => diagnose(manifest({ extensions: { fields } }));
  t.deepEqual(codes(run(field({}))), []);
  const held = run(field({ serialization: { position: 9 } }));
  t.deepEqual(codes(held), ["MANIFEST-017"]);
  t.is(held[0].severity, "error");
  const tie = run(field({}), field({ name: "zzTone" }));
  t.deepEqual(codes(tie), ["MANIFEST-017"]);
  t.is(tie[0].severity, "warning");

  const nameless = field({});
  delete nameless.name;
  const positionless = field({});
  delete positionless.serialization;
  for (const bad of [
    nameless,
    positionless,
    field({ impliesTokenTier: "bogus" }),
  ]) {
    const d = run(bad);
    t.deepEqual(codes(d), ["MANIFEST-018"], JSON.stringify(d));
    t.is(d[0].severity, "error");
  }
  t.deepEqual(codes(run(field({ impliesTokenTier: "none" }))), []);
});
