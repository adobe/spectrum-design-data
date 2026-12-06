// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

// Applies platforms/ios to the foundation with the real CLI and checks the token set Spectrum iOS
// ships (the generated Swift token files of spectrum-tokens-ios). Needs `moon run sdk:build` first.

import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../..", import.meta.url));
const cli =
  process.env.DESIGN_DATA_CLI ?? join(repo, "sdk/target/debug/design-data");
const run = (...args) =>
  execFileSync(cli, args, {
    cwd: repo,
    encoding: "utf8",
    maxBuffer: 1 << 28,
    stdio: ["ignore", "pipe", "pipe"],
  });

// 2,761 foundation records, minus 1,154 the platform does not ship (496 wireframe records and 658
// others), plus 255 iOS-only records, 64 button and switch stopgap records and 1,058 imported
// light, dark and increased-contrast records.
const SHIPPED_RECORDS = 2761 - 1154 + 255 + 64 + 1058;
const SHIPPED = [
  "accent-background-color-default",
  "blue-500",
  "corner-radius-100",
  "font-size-100",
  "gray-100",
  "neutral-background-color-down",
  "seafoam-visual-color",
  "spacing-100",
  "button-sm-h-padding",
  "background-browsing-base-color",
  "letter-spacing-body-l",
  "system-font-family",
];
const EXCLUDED = [
  "transparent-neutral-100",
  "component-m-bold",
  "ui-icon-small",
  "size-1500",
  "visual-size-75",
  "container-minimum-width-3x-large",
  "accessory-gap-2x-large",
];

// Legacy key of an applied record: foundation records by uuid, platform records by `legacyKey`, and
// the imported records (no uuid, no `legacyKey`) the way the engine derives it from the name.
function nameOf(token, keys) {
  if (token.uuid && keys.has(token.uuid)) return keys.get(token.uuid);
  const n = token.name;
  if (n.legacyKey) return n.legacyKey;
  if (n.property === "color" && n.colorFamily) {
    return `${n.colorFamily}-${n.scaleIndex}`;
  }
  let key = n.property;
  if (n.state) key += `-${[].concat(n.state).join("-")}`;
  if (n.variant === "static") return `static-${key}`;
  if (n.variant) key += `-${n.variant}`;
  return key;
}

const expected = JSON.parse(
  readFileSync(
    join(repo, ".github/scripts/fixtures/ios-shipped-names.json"),
    "utf8",
  ),
);
const keysByUuid = () =>
  new Map(
    JSON.parse(
      run("dump-legacy-keys", "packages/design-data/tokens", "--tokens-only"),
    ).map((entry) => [entry.uuid, entry.legacyKey]),
  );
const platformFiles = (dir) =>
  readdirSync(join(repo, "platforms/ios/extensions", dir)).map((f) =>
    JSON.parse(
      readFileSync(join(repo, "platforms/ios/extensions", dir, f), "utf8"),
    ),
  );

test("ios manifest yields the shipped Spectrum iOS token set", () => {
  run("validate-manifest", "--platform", "ios");
  const keys = new Map(
    JSON.parse(
      run("dump-legacy-keys", "packages/design-data/tokens", "--tokens-only"),
    ).map((entry) => [entry.uuid, entry.legacyKey]),
  );
  const applied = JSON.parse(
    run(
      "query",
      "--platform",
      "ios",
      "--filter",
      "property=*",
      "--format",
      "json",
    ),
  );
  assert.equal(applied.length, SHIPPED_RECORDS);
  const names = new Set(applied.map((token) => nameOf(token, keys)));
  for (const name of SHIPPED) assert.ok(names.has(name), `${name} is shipped`);
  for (const name of EXCLUDED) {
    assert.ok(!names.has(name), `${name} is not shipped`);
  }
});

test("applying the manifest raises no override or relationship warning", () => {
  const { stdout, stderr } = spawnSync(
    cli,
    ["validate", "--platform", "ios", "packages/design-data/tokens"],
    { cwd: repo, encoding: "utf8", maxBuffer: 1 << 28 },
  );
  assert.doesNotMatch(stdout + stderr, /SPEC-132|MANIFEST-00/);
});

const dtcg = (colorScheme, scale = "mobile") =>
  JSON.parse(
    run(
      "query",
      "--platform",
      "ios",
      "--filter",
      "property=*",
      "--format",
      "dtcg",
      "--color-scheme",
      colorScheme,
      "--scale",
      scale,
    ),
  );

test("every shipped token resolves to a value in both color schemes", () => {
  for (const scheme of ["light", "dark"]) {
    const empty = Object.entries(dtcg(scheme))
      .filter(([, token]) => {
        const value = token.$value;
        return (
          value === undefined ||
          value === "" ||
          (typeof value === "object" && Object.keys(value).length === 0)
        );
      })
      .map(([name]) => name);
    assert.deepEqual(empty, [], `${scheme}: tokens without a value`);
  }
});

test("iOS overrides replace the Figma-mobile values", () => {
  const light = dtcg("light");
  const dark = dtcg("dark");
  assert.equal(light["corner-radius-100"].$value, "8px");
  assert.equal(light["corner-radius-small-default"].$value, "8px");
  assert.equal(light["corner-radius-1000"].$value, 9999);
  assert.equal(light["font-size-100"].$value, "14px");
  assert.equal(light["neutral-content-color-default"].$value, "#000000");
  assert.equal(dark["neutral-content-color-default"].$value, "#ffffff");
});

test("iOS-only tokens carry their Swift values and a DTCG type", () => {
  const light = dtcg("light");
  const dark = dtcg("dark");
  assert.equal(light["background-browsing-base-color"].$type, "color");
  assert.notEqual(
    light["background-browsing-base-color"].$value,
    dark["background-browsing-base-color"].$value,
  );
  assert.equal(light["system-font-family"].$type, "fontFamily");
  assert.equal(light["sp-zero-opacity"].$type, "number");
  assert.equal(light["letter-spacing-body-l"].$type, "dimension");
});

test("the relationships the platform does not ship are removed", () => {
  // The avatar gradient-stop relationships are among the removed ones; the avatar recipe binds
  // them, so it reports SPEC-076 under this platform only if the removal took effect.
  const { stdout } = spawnSync(
    cli,
    [
      "validate",
      "./tokens",
      "--platform",
      "ios",
      "--components-path",
      "./components",
      "--relationships-path",
      "./relationships",
      "--visuals-path",
      "./visuals",
      "--icons-path",
      "./icons",
      "--mode-sets-path",
      "./mode-sets",
      "--exceptions-path",
      "./naming-exceptions.json",
      "--format",
      "json",
    ],
    {
      cwd: join(repo, "packages/design-data"),
      encoding: "utf8",
      maxBuffer: 1 << 28,
    },
  );
  const gaps = JSON.parse(stdout).warnings.filter(
    (d) =>
      d.rule_id === "SPEC-076" &&
      /avatar: gradient: no relationship 'gradient-stop'/.test(d.message),
  );
  assert.ok(gaps.length >= 1, `${gaps.length} avatar gradient-stop gaps`);
});

test("the applied names are exactly the shipped set plus the documented extras", () => {
  const keys = keysByUuid();
  const applied = JSON.parse(
    run(
      "query",
      "--platform",
      "ios",
      "--filter",
      "property=*",
      "--format",
      "json",
    ),
  );
  const names = new Set(applied.map((token) => nameOf(token, keys)));
  const shipped = new Set([
    ...expected.tokenNames,
    ...expected.extensionNames,
    ...expected.otherNames,
  ]);
  const missing = [...expected.tokenNames, ...expected.extensionNames].filter(
    (name) => !names.has(name),
  );
  assert.deepEqual(missing, [], "shipped names that the manifest drops");
  // Extras: the imported increased-contrast records name relationship-only and iOS-deprecated
  // names, and the stopgap files hold 39 names iOS does not ship (bound by the two recipes).
  const stopgap = new Set(
    platformFiles("tokens")
      .flat()
      .filter((t) => t.description?.startsWith("Stopgap"))
      .map((t) => t.name.legacyKey),
  );
  const extras = [...names].filter((name) => !shipped.has(name));
  assert.deepEqual(
    extras.filter((name) => !stopgap.has(name)),
    [],
    "names that iOS does not ship",
  );
  assert.equal(extras.length, 39);
});

test("every iOS extension record's $schema matches the shape of its value", () => {
  const types =
    "https://opensource.adobe.com/spectrum-design-data/schemas/token-types/";
  const length = /^(-?\d+(\.\d+)?(px|rem|em|%)|0|\d+dp)$/;
  const weights = ["light", "regular", "medium", "bold", "extra-bold", "black"];
  const check = {
    "alias.json": (t) => typeof t.$ref === "string" && t.value === undefined,
    "color.json": (t) => /^(rgba?\(|#[0-9a-f]{6,8}$)/i.test(t.value),
    "dimension.json": (t) => length.test(t.value),
    "font-size.json": (t) => length.test(t.value),
    "font-family.json": (t) =>
      typeof t.value === "string" && t.value.length > 0,
    "font-weight.json": (t) => weights.includes(t.value),
    "opacity.json": (t) =>
      typeof t.value === "string" && !Number.isNaN(Number(t.value)),
    "multiplier.json": (t) => typeof t.value === "number",
    "gradient-stop.json": (t) => typeof t.value === "number",
  };
  let checked = 0;
  for (const token of platformFiles("tokens").flat()) {
    if (token.$ref !== undefined) {
      assert.equal(
        token.$schema,
        `${types}alias.json`,
        JSON.stringify(token.name),
      );
    }
    if (!token.$schema) continue;
    const type = token.$schema.slice(types.length);
    assert.ok(check[type], `${type}: no shape check`);
    assert.ok(
      check[type](token),
      `${type} does not fit ${JSON.stringify(token)}`,
    );
    checked += 1;
  }
  assert.ok(checked > 250, `${checked} typed records checked`);
});

test("every iOS font size override carries the value Swift ships", () => {
  const light = dtcg("light");
  for (const [name, value] of Object.entries(expected.fontSizes)) {
    assert.equal(light[name].$value, value, name);
  }
  assert.equal(Object.keys(expected.fontSizes).length, 18);
});

test("the names the tests assert are not named by an imported record", () => {
  // Imported increased-contrast records win nondeterministically when no contrast is requested,
  // so a value asserted on one of their names would flake.
  const imported = new Set(
    JSON.parse(
      readFileSync(
        join(repo, "platforms/ios/extensions/tokens/imported.tokens.json"),
        "utf8",
      ),
    ).map((t) => nameOf(t, new Map())),
  );
  for (const name of [
    "neutral-content-color-default",
    "background-browsing-base-color",
    "corner-radius-100",
    "corner-radius-small-default",
    "corner-radius-1000",
    "font-size-100",
    "system-font-family",
    "sp-zero-opacity",
    "letter-spacing-body-l",
  ]) {
    assert.ok(!imported.has(name), `${name} is named by an imported record`);
  }
});
