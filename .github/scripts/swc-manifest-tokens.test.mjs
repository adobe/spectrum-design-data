// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

// Applies platforms/web-components to the foundation with the real CLI and checks the token set
// the Spectrum Web Components gen2 stylesheet ships. Needs `moon run sdk:build` first.

import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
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

// 2,761 foundation records, minus 680 the platform does not ship, plus 44 platform-only records.
const SHIPPED_RECORDS = 2761 - 680 + 44;
const SHIPPED = [
  "accent-background-color-default",
  "blue-500",
  "corner-radius-100",
  "font-size-100",
  "gray-100",
  "neutral-background-color-down",
  "seafoam-visual-color",
  "spacing-100",
  "ui-icon-small",
  "animation-duration-100",
  "font-family",
];
const EXCLUDED = [
  "drop-shadow-blur",
  "drop-shadow-x",
  "icon-color-inverse",
  "gap-horizontal",
  "window-to-edge",
  "component-m-bold",
  "corner-radius-button-small",
  "negative-subdued-background-color-hover",
  "field-edge-to-text-quiet",
  "side-label-character-count-to-field",
];

test("web-components manifest yields the shipped SWC gen2 token set", () => {
  run("validate-manifest", "--platform", "web-components");
  const keys = new Map(
    JSON.parse(
      run("dump-legacy-keys", "packages/design-data/tokens", "--tokens-only"),
    ).map((entry) => [entry.uuid, entry.legacyKey]),
  );
  const applied = JSON.parse(
    run(
      "query",
      "--platform",
      "web-components",
      "--filter",
      "property=*",
      "--format",
      "json",
    ),
  );
  assert.equal(applied.length, SHIPPED_RECORDS);
  const names = new Set(
    applied.map((token) => token.name.legacyKey ?? keys.get(token.uuid)),
  );
  for (const name of SHIPPED) assert.ok(names.has(name), `${name} is shipped`);
  for (const name of EXCLUDED) {
    assert.ok(!names.has(name), `${name} is not shipped`);
  }
});

test("applying the manifest raises no override or relationship warning", () => {
  const { stdout, stderr } = spawnSync(
    cli,
    ["validate", "--platform", "web-components", "packages/design-data/tokens"],
    { cwd: repo, encoding: "utf8", maxBuffer: 1 << 28 },
  );
  assert.doesNotMatch(stdout + stderr, /SPEC-132|MANIFEST-00/);
});

const dtcg = (colorScheme) =>
  JSON.parse(
    run(
      "query",
      "--platform",
      "web-components",
      "--filter",
      "property=*",
      "--format",
      "dtcg",
      "--color-scheme",
      colorScheme,
      "--scale",
      "desktop",
    ),
  );

test("every shipped token resolves to a value in both color schemes", () => {
  for (const scheme of ["light", "dark"]) {
    const document = dtcg(scheme);
    const empty = Object.entries(document)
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

test("tokens that alias excluded foundation tokens are re-pointed at SWC's own", () => {
  const light = dtcg("light");
  assert.equal(light["overlay-color"].$value, "#000000");
  assert.equal(light["static-white-track-color"].$value, "#ffffff29");
  assert.equal(light["component-size-width-ratio-down"].$value, 0.33);
});

test("platform-only checkerboard tokens follow the color scheme", () => {
  assert.equal(
    dtcg("light")["opacity-checkerboard-square-dark-dark"].$value,
    "#292929",
  );
  assert.equal(
    dtcg("dark")["opacity-checkerboard-square-dark-dark"].$value,
    "#dbdbdb",
  );
});

test("the relationships the platform does not ship are removed", () => {
  // The foundation opacity-checkerboard relationships are the ones removed; the recipes that
  // bind them report SPEC-076 under this platform only if the removal took effect.
  const { stdout } = spawnSync(
    cli,
    [
      "validate",
      "./tokens",
      "--platform",
      "web-components",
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
      /opacity-checkerboard: patternFill/.test(d.message),
  );
  assert.ok(gaps.length >= 6, `${gaps.length} checkerboard gaps`);
});

test("platform-only literal tokens carry a DTCG $type from their $schema", () => {
  const light = dtcg("light");
  assert.equal(light["overlay-opacity-light"].$type, "number");
  assert.equal(light["popover-border-opacity-dark"].$type, "number");
  assert.equal(light["font-family-korean"].$type, "fontFamily");
  assert.equal(light["code-font"].$type, "fontFamily");
});
