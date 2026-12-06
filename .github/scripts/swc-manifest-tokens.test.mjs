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

const manifest = JSON.parse(
  readFileSync(join(repo, "platforms/web-components/manifest.json"), "utf8"),
);
const semver = (version) => version.split(".").map(Number);

test("the foundation pin is a release that is not newer than the dataset", () => {
  // This cannot detect drift, only a malformed pin or a pin from the future (a typo). The pin records the release the manifest was authored against. Dataset releases move without
  // touching this manifest, so equality would fail on every release; a pin newer than the dataset
  // the test resolves, or a malformed one, is always wrong.
  const match = /^@adobe\/spectrum-design-data@(\d+\.\d+\.\d+)$/.exec(
    manifest.foundationVersion,
  );
  assert.ok(match, `malformed pin ${manifest.foundationVersion}`);
  const dataset = JSON.parse(
    readFileSync(join(repo, "packages/design-data/package.json"), "utf8"),
  ).version;
  const [pin, current] = [semver(match[1]), semver(dataset)];
  const firstDifference = pin.findIndex((part, i) => part !== current[i]);
  assert.ok(
    firstDifference === -1 || pin[firstDifference] < current[firstDifference],
    `pin ${match[1]} is newer than dataset ${dataset}`,
  );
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
  const { error, status, stdout, stderr } = spawnSync(
    cli,
    ["validate", "--platform", "web-components", "packages/design-data/tokens"],
    { cwd: repo, encoding: "utf8", maxBuffer: 1 << 28 },
  );
  assert.equal(error, undefined, "the CLI ran");
  assert.equal(status, 0, `validate exited ${status}: ${stderr}`);
  assert.doesNotMatch(stdout + stderr, /SPEC-132|MANIFEST-00/);
});

const dtcg = (colorScheme, scale = "desktop") =>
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
      scale,
    ),
  );

test("every shipped token resolves to a value in both color schemes and both scales", () => {
  for (const scheme of ["light", "dark"]) {
    for (const scale of ["desktop", "mobile"]) {
      const document = dtcg(scheme, scale);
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
      assert.deepEqual(empty, [], `${scheme} ${scale}: tokens without a value`);
    }
  }
});

test("exactly 63 shipped tokens (scale-dependent names) differ between desktop and mobile", () => {
  const desktop = dtcg("light", "desktop");
  const mobile = dtcg("light", "mobile");
  assert.deepEqual(Object.keys(mobile).sort(), Object.keys(desktop).sort());
  const scaled = Object.keys(desktop).filter(
    (name) =>
      JSON.stringify(desktop[name].$value) !==
      JSON.stringify(mobile[name].$value),
  );
  assert.equal(scaled.length, 63, scaled.join(", "));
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

test("every relationship the manifest removes names a foundation record, once", () => {
  // A remove op that names no record is silent in validate-manifest, so a re-minted uuid would
  // leave the relationship shipped.
  const removed = JSON.parse(
    readFileSync(
      join(
        repo,
        "platforms/web-components/extensions/relationships/swc-unshipped.json",
      ),
      "utf8",
    ),
  ).map((op) => {
    assert.equal(op.op, "remove");
    return op.uuid;
  });
  // The count is pinned so dropping an op (the first or the last included) fails here: no CLI
  // command shows the applied relationship graph, and SPEC-076 does not change when an op is dropped.
  assert.equal(removed.length, 6, "number of remove ops");
  assert.equal(new Set(removed).size, removed.length, "duplicate remove ops");
  const dir = join(repo, "packages/design-data/relationships");
  const foundation = new Set(
    readdirSync(dir)
      .filter((file) => file.endsWith(".json"))
      .flatMap((file) => JSON.parse(readFileSync(join(dir, file), "utf8")))
      .map((record) => record.uuid),
  );
  const unknown = removed.filter((uuid) => !foundation.has(uuid));
  assert.deepEqual(unknown, [], "remove ops that match no foundation record");
});
