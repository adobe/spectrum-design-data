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
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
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
  readFileSync(join(repo, "platforms/react-spectrum/manifest.json"), "utf8")
);
const semver = (version) => version.split(".").map(Number);

test("the foundation pin is a release that is not newer than the dataset", () => {
  // This cannot detect drift, only a malformed pin or a pin from the future (a typo). The pin records the release the manifest was authored against. Dataset releases move without
  // touching this manifest, so equality would fail on every release; a pin newer than the dataset
  // the test resolves, or a malformed one, is always wrong.
  const match = /^@adobe\/spectrum-design-data@(\d+\.\d+\.\d+)$/.exec(
    manifest.foundationVersion
  );
  assert.ok(match, `malformed pin ${manifest.foundationVersion}`);
  const dataset = JSON.parse(
    readFileSync(join(repo, "packages/design-data/package.json"), "utf8")
  ).version;
  const [pin, current] = [semver(match[1]), semver(dataset)];
  const firstDifference = pin.findIndex((part, i) => part !== current[i]);
  assert.ok(
    firstDifference === -1 || pin[firstDifference] < current[firstDifference],
    `pin ${match[1]} is newer than dataset ${dataset}`
  );
});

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

const tokensDir = join(repo, "packages/design-data/tokens");
const platformDir = join(repo, "platforms/react-spectrum");
const usageNames = new Set(
  JSON.parse(readFileSync(join(platformDir, "usage.json"), "utf8")).names
);
const foundationEntries = JSON.parse(
  run("dump-legacy-keys", tokensDir, "--tokens-only")
);
const foundationKeys = (entries) =>
  new Set(entries.map((entry) => entry.legacyKey).filter(Boolean));
const independent = (foundation) =>
  [...usageNames].filter((name) => foundation.has(name)).sort();

// A project directory that holds a copy of the platform, with a copy of the foundation tokens when a mutation needs one.
const scratch = (mutate = () => {}) => {
  const dir = mkdtempSync(join(tmpdir(), "rsp-manifest-"));
  mkdirSync(join(dir, "platforms"));
  cpSync(platformDir, join(dir, "platforms/react-spectrum"), {
    recursive: true,
  });
  cpSync(tokensDir, join(dir, "tokens"), { recursive: true });
  writeFileSync(
    join(dir, ".design-data.toml"),
    '[platforms]\nreact-spectrum = "platforms/react-spectrum/manifest.json"\n'
  );
  mutate(dir);
  return dir;
};
const inScratch = (dir, ...args) =>
  spawnSync(cli, [...args, "--platform", "react-spectrum"], {
    cwd: dir,
    encoding: "utf8",
    maxBuffer: 1 << 28,
  });
const namesFile = (dir) =>
  join(dir, "platforms/react-spectrum/include-names.json");
const readNames = (dir) => JSON.parse(readFileSync(namesFile(dir), "utf8"));
const writeNames = (dir, names) =>
  writeFileSync(namesFile(dir), JSON.stringify(names));
const appliedFoundationNames = (dir) => {
  const result = inScratch(
    dir,
    "query",
    "./tokens",
    "--filter",
    "property=*",
    "--detail",
    "full",
    "--format",
    "json"
  );
  assert.equal(result.status, 0, result.stderr);
  const entries = JSON.parse(
    run("dump-legacy-keys", join(dir, "tokens"), "--tokens-only")
  );
  const keys = new Map(entries.map((entry) => [entry.uuid, entry.legacyKey]));
  const foundation = foundationKeys(entries);
  return [
    ...new Set(
      JSON.parse(result.stdout)
        .map((token) => token.name.legacyKey ?? keys.get(token.uuid))
        .filter((name) => foundation.has(name))
    ),
  ].sort();
};

test("react-spectrum manifest declares the names S2 references", () => {
  run("validate-manifest", "--platform", "react-spectrum");
  assert.equal(manifest.includeNames, "include-names.json");
  assert.equal(manifest.exclude, undefined, "the manifest has no exclude");
  const applied = JSON.parse(
    run(
      "query",
      "--platform",
      "react-spectrum",
      "--filter",
      "property=*",
      "--detail",
      "full",
      "--format",
      "json"
    )
  );
  const keys = new Map(
    foundationEntries.map((entry) => [entry.uuid, entry.legacyKey])
  );
  const names = new Set(
    applied.map((token) => token.name.legacyKey ?? keys.get(token.uuid))
  );
  for (const name of SHIPPED) assert.ok(names.has(name), `${name} is shipped`);
  for (const name of EXCLUDED) {
    assert.ok(!names.has(name), `${name} is not shipped`);
  }
});

test("the applied foundation token names equal the usage file's names that are foundation tokens", () => {
  const expected = independent(foundationKeys(foundationEntries));
  assert.ok(expected.length > 500, "usage.json yields the shipped names");
  const declared = JSON.parse(
    readFileSync(join(platformDir, "include-names.json"), "utf8")
  ).tokens;
  assert.deepEqual(declared, expected, "include-names.json is stale");
  assert.deepEqual(
    JSON.parse(run("platform", "names", "react-spectrum")).tokens,
    expected
  );
  const dir = scratch();
  try {
    assert.deepEqual(appliedFoundationNames(dir), expected);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("colorScheme=wireframe records stay applied", () => {
  assert.ok(
    !JSON.stringify(manifest.exclude ?? []).includes("colorScheme"),
    "the manifest has no colorScheme exclude"
  );
  const wireframe = JSON.parse(
    run(
      "query",
      "--platform",
      "react-spectrum",
      "--filter",
      "colorScheme=wireframe",
      "--detail",
      "full",
      "--format",
      "json"
    )
  );
  assert.equal(wireframe.length, 384, "wireframe records applied");
});

test("every declared name matches a foundation token (SPEC-133 is clean)", () => {
  const { status, stdout, stderr } = spawnSync(
    cli,
    ["validate", "--platform", "react-spectrum", "packages/design-data/tokens"],
    { cwd: repo, encoding: "utf8", maxBuffer: 1 << 28 }
  );
  assert.equal(status, 0, stderr);
  assert.doesNotMatch(stdout + stderr, /SPEC-133/);
});

test("a name that matches no foundation token fails SPEC-133", () => {
  const dir = scratch((d) => {
    const names = readNames(d);
    names.tokens.push("no-such-token-name");
    writeNames(d, names);
  });
  try {
    const result = inScratch(dir, "validate", "./tokens");
    assert.notEqual(result.status, 0);
    assert.match(result.stdout + result.stderr, /SPEC-133/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("dropping a declared name changes the applied set away from usage.json", () => {
  const dir = scratch((d) => {
    const names = readNames(d);
    names.tokens = names.tokens.filter((name) => name !== "blue-500");
    writeNames(d, names);
  });
  try {
    const expected = independent(foundationKeys(foundationEntries));
    const applied = appliedFoundationNames(dir);
    assert.notDeepEqual(applied, expected);
    assert.ok(!applied.includes("blue-500"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("declaring a foundation token that usage.json does not list changes the applied set", () => {
  const extra = foundationEntries
    .map((entry) => entry.legacyKey)
    .find((name) => name && !usageNames.has(name));
  assert.ok(extra, "the foundation has a token S2 does not use");
  const dir = scratch((d) => {
    const names = readNames(d);
    names.tokens = [...names.tokens, extra].sort();
    writeNames(d, names);
  });
  try {
    const expected = independent(foundationKeys(foundationEntries));
    const applied = appliedFoundationNames(dir);
    assert.ok(applied.includes(extra));
    assert.notDeepEqual(applied, expected);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a token added to the foundation is not shipped", () => {
  const dir = scratch((d) => {
    writeFileSync(
      join(d, "tokens/zz-fake.tokens.json"),
      JSON.stringify([
        {
          name: { property: "zz-fake", legacyKey: "zz-fake-token" },
          $schema:
            "https://opensource.adobe.com/spectrum-design-data/schemas/token-types/font-weight.json",
          value: "black",
          uuid: "11111111-2222-4333-8444-555555555555",
          conceptId: "3cc7b870-87c4-4b59-8897-06a59959e4f7",
        },
      ])
    );
  });
  try {
    const foundation = JSON.parse(
      execFileSync(
        cli,
        [
          "query",
          "./tokens",
          "--filter",
          "property=zz-fake",
          "--detail",
          "full",
          "--format",
          "json",
        ],
        { cwd: dir, encoding: "utf8" }
      )
    );
    assert.equal(foundation.length, 1, "the fake token is in the foundation");
    const shipped = inScratch(
      dir,
      "query",
      "./tokens",
      "--filter",
      "property=zz-fake",
      "--count"
    );
    assert.match(shipped.stdout.trim(), /^\D*0\D*$/, shipped.stdout);
    const applied = appliedFoundationNames(dir);
    assert.ok(!applied.includes("zz-fake-token"), "the fake name leaked");
    assert.deepEqual(applied, independent(foundationKeys(foundationEntries)));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the names file is sorted, unique and holds only foundation token names", () => {
  const { tokens } = JSON.parse(
    readFileSync(join(platformDir, "include-names.json"), "utf8")
  );
  assert.deepEqual(tokens, [...new Set(tokens)].sort());
  const foundation = foundationKeys(foundationEntries);
  assert.deepEqual(
    tokens.filter((name) => !foundation.has(name)),
    []
  );
});

test("usage names without a foundation token are not declared", () => {
  const foundation = foundationKeys(foundationEntries);
  const orphans = [...usageNames].filter((name) => !foundation.has(name));
  assert.ok(orphans.length > 0, "usage.json lists names with no token");
  const declared = new Set(
    JSON.parse(
      readFileSync(join(platformDir, "include-names.json"), "utf8")
    ).tokens
  );
  assert.deepEqual(
    orphans.filter((name) => declared.has(name)),
    []
  );
});

test("a manifest without includeNames ships far more than usage.json lists", () => {
  const dir = scratch((d) => {
    const file = join(d, "platforms/react-spectrum/manifest.json");
    const m = JSON.parse(readFileSync(file, "utf8"));
    delete m.includeNames;
    writeFileSync(file, JSON.stringify(m));
  });
  try {
    const expected = independent(foundationKeys(foundationEntries));
    const applied = appliedFoundationNames(dir);
    assert.ok(applied.length > expected.length * 2, `${applied.length}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("an empty names list ships no foundation token", () => {
  const dir = scratch((d) => writeNames(d, { tokens: [] }));
  try {
    const result = inScratch(
      dir,
      "query",
      "./tokens",
      "--filter",
      "property=*",
      "--count"
    );
    assert.match(result.stdout.trim(), /^\D*0\D*$/, result.stdout);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

for (const name of ["gray-25", "drop-shadow-elevated", "font-size-100"]) {
  test(`dropping ${name} removes exactly that name`, () => {
    const dir = scratch((d) => {
      const names = readNames(d);
      names.tokens = names.tokens.filter((n) => n !== name);
      writeNames(d, names);
    });
    try {
      const expected = independent(foundationKeys(foundationEntries)).filter(
        (n) => n !== name
      );
      assert.deepEqual(appliedFoundationNames(dir), expected);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}

test("applying the manifest raises no override or relationship warning", () => {
  const { error, status, stdout, stderr } = spawnSync(
    cli,
    ["validate", "--platform", "react-spectrum", "packages/design-data/tokens"],
    { cwd: repo, encoding: "utf8", maxBuffer: 1 << 28 }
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
      scale
    )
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
      JSON.stringify(mobile[name].$value)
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
    }
  );
  const gaps = JSON.parse(stdout).warnings.filter(
    (d) =>
      d.rule_id === "SPEC-076" &&
      /alert-dialog.*fontFamily: no relationship 'font-family'/.test(d.message)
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
        "platforms/react-spectrum/extensions/relationships/rsp-unshipped.json"
      ),
      "utf8"
    )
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
      .map((record) => record.uuid)
  );
  const unknown = removed.filter((uuid) => !foundation.has(uuid));
  assert.deepEqual(unknown, [], "remove ops that match no foundation record");
});
