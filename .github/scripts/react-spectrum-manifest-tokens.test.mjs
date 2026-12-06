// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

// Applies platforms/react-spectrum to the foundation with the real CLI and checks the token set
// the React Spectrum S2 style macro references. Needs `moon run sdk:build` first.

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
  readFileSync(join(repo, "platforms/react-spectrum/manifest.json"), "utf8"),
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

// 2,761 foundation records, minus 1,442 the platform does not ship; no platform-only records.
const SHIPPED_RECORDS = 2761 - 1442;
const SHIPPED = [
  "accent-background-color-default",
  "blue-500",
  "gray-25",
  "corner-radius-100",
  "font-size-100",
  "neutral-content-color-default",
  "transparent-white-100",
  "drop-shadow-elevated",
  "border-width-100",
];
const EXCLUDED = [
  "spacing-100",
  "focus-indicator-thickness",
  "drop-shadow-blur",
  "icon-color-inverse",
  "gap-horizontal",
  "window-to-edge",
  "component-m-bold",
  "side-label-character-count-to-field",
];

test("react-spectrum manifest yields the shipped S2 token set", () => {
  run("validate-manifest", "--platform", "react-spectrum");
  const keys = new Map(
    JSON.parse(
      run("dump-legacy-keys", "packages/design-data/tokens", "--tokens-only"),
    ).map((entry) => [entry.uuid, entry.legacyKey]),
  );
  const applied = JSON.parse(
    run(
      "query",
      "--platform",
      "react-spectrum",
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
    ["validate", "--platform", "react-spectrum", "packages/design-data/tokens"],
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
      "react-spectrum",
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

test("exactly 12 shipped tokens (font sizes) differ between desktop and mobile", () => {
  const desktop = dtcg("light", "desktop");
  const mobile = dtcg("light", "mobile");
  assert.deepEqual(Object.keys(mobile).sort(), Object.keys(desktop).sort());
  const scaled = Object.keys(desktop).filter(
    (name) =>
      JSON.stringify(desktop[name].$value) !==
      JSON.stringify(mobile[name].$value),
  );
  assert.equal(scaled.length, 12, scaled.join(", "));
});

test("resolved values match the S2 token set", () => {
  const light = dtcg("light");
  const dark = dtcg("dark");
  assert.equal(light["gray-25"].$value, "#ffffff");
  assert.equal(dark["gray-25"].$value, "#111111");
  assert.equal(light["neutral-content-color-default"].$value, "#292929");
  assert.deepEqual(light["font-size-100"].$value, { value: 14, unit: "px" });
  assert.equal(light["drop-shadow-elevated"].$value.length, 3);
});

test("the relationships the platform does not ship are removed", () => {
  // The foundation recipes bind removed relationships; SPEC-076 reports them under this
  // platform only if the removal took effect (the alert-dialog font-family relationships).
  const { stdout } = spawnSync(
    cli,
    [
      "validate",
      "./tokens",
      "--platform",
      "react-spectrum",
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
      /alert-dialog.*fontFamily: no relationship 'font-family'/.test(d.message),
  );
  assert.ok(gaps.length >= 1, "the removed font-family relationships report");
});

test("every relationship the manifest removes names a foundation record, once", () => {
  // A remove op that names no record is silent in validate-manifest, so a re-minted uuid would
  // leave the relationship shipped.
  const removed = JSON.parse(
    readFileSync(
      join(
        repo,
        "platforms/react-spectrum/extensions/relationships/rsp-unshipped.json",
      ),
      "utf8",
    ),
  ).map((op) => {
    assert.equal(op.op, "remove");
    return op.uuid;
  });
  // The count is pinned so dropping an op (the first or the last included) fails here: no CLI
  // command shows the applied relationship graph, and SPEC-076 does not change when an op is dropped.
  assert.equal(removed.length, 511, "number of remove ops");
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
