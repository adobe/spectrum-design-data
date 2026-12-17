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
import { createHash } from "node:crypto";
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

// A foundation record matches an `exclude` query when every `key=value` pair matches its name (or
// its uuid); a list value (state) matches when it contains the value.
const manifest = JSON.parse(
  readFileSync(join(repo, "platforms/ios/manifest.json"), "utf8"),
);
const excludes = manifest.exclude ?? [];
const platformDir = join(repo, "platforms/ios");
const declared = new Set(
  JSON.parse(readFileSync(join(platformDir, "include-names.json"), "utf8"))
    .tokens,
);
function matches(record, query) {
  return query.split(",").every((pair) => {
    const at = pair.indexOf("=");
    const key = pair.slice(0, at);
    const want = pair.slice(at + 1);
    const have = key === "uuid" ? record.uuid : record.name?.[key];
    if (have === undefined) return false;
    return Array.isArray(have) ? have.includes(want) : String(have) === want;
  });
}
const stable = (v) =>
  Array.isArray(v)
    ? `[${v.map(stable).join(",")}]`
    : v && typeof v === "object"
      ? `{${Object.keys(v)
          .sort()
          .map((k) => `${JSON.stringify(k)}:${stable(v[k])}`)
          .join(",")}}`
      : JSON.stringify(v);
// Identity of an iOS-own record: a short hash of its name object (names repeat across the
// imported records, so the fixture is a sorted multiset).
const recordKey = (t) =>
  createHash("sha1").update(stable(t.name)).digest("hex").slice(0, 12);
const ownRecordsFixture = join(
  repo,
  ".github/scripts/fixtures/ios-own-records.json",
);
const regenerate =
  "UPDATE_OWN_RECORDS=1 node --test --test-name-pattern 'committed set' .github/scripts/ios-manifest-tokens.test.mjs";
const queryAll = (...extra) =>
  JSON.parse(
    run(
      "query",
      ...extra,
      "--filter",
      "property=*",
      "--detail",
      "full",
      "--format",
      "json",
    ),
  );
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
      "--detail",
      "full",
      "--format",
      "json",
    ),
  );
  // The applied set is the foundation records whose legacy key the manifest declares (minus the
  // wireframe mode), plus the records the platform adds itself. Each side is read from the data, so
  // a foundation addition moves both sides alike.
  const foundation = queryAll();
  const own = platformFiles("tokens").flat().length;
  const wanted = foundation.filter(
    (r) =>
      declared.has(keys.get(r.uuid)) && !excludes.some((q) => matches(r, q)),
  );
  assert.equal(applied.length, wanted.length + own);
  const foundationIds = new Set(foundation.map((r) => r.uuid));
  const appliedFoundation = applied.filter((r) => foundationIds.has(r.uuid));
  assert.deepEqual(
    appliedFoundation.map((r) => r.uuid).sort(),
    wanted.map((r) => r.uuid).sort(),
    "applied foundation records differ from the declared names",
  );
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
      "--detail",
      "full",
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
  // names, and the stopgap files hold names iOS does not ship (bound by the two recipes).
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
  // Every stopgap name is applied, and the extras are exactly the stopgap names iOS does not ship.
  assert.deepEqual(
    [...stopgap].filter((name) => !names.has(name)),
    [],
    "stopgap names that are not applied",
  );
  assert.deepEqual(
    [...extras].sort(),
    [...stopgap].filter((name) => !shipped.has(name)).sort(),
  );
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
  assert.ok(Object.keys(expected.fontSizes).length > 0, "fixture lists sizes");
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

test("the iOS-own records are the committed set", () => {
  // The platform's own records (stopgap, iOS-only, imported) change only when someone edits the
  // extension files; regenerate the fixture with UPDATE_OWN_RECORDS=1 and review the diff.
  const keys = platformFiles("tokens").flat().map(recordKey).sort();
  if (process.env.UPDATE_OWN_RECORDS) {
    writeFileSync(ownRecordsFixture, `${JSON.stringify(keys, null, 2)}\n`);
  }
  const want = JSON.parse(readFileSync(ownRecordsFixture, "utf8"));
  const count = (list) =>
    list.reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map());
  const have = count(keys);
  const wanted = count(want);
  const diff = (a, b) =>
    [...a].filter(([k, n]) => n > (b.get(k) ?? 0)).map(([k]) => k);
  const fix = `regenerate with: ${regenerate}`;
  assert.deepEqual(diff(wanted, have), [], `own records removed; ${fix}`);
  assert.deepEqual(diff(have, wanted), [], `own records added; ${fix}`);
});

// The names the manifest declares, as the platform's usage file lists them.
const usageNames = new Set(
  JSON.parse(readFileSync(join(platformDir, "usage.json"), "utf8")).names,
);
const foundationEntries = JSON.parse(
  run("dump-legacy-keys", "packages/design-data/tokens", "--tokens-only"),
);
const foundationKeySet = (entries) =>
  new Set(entries.map((e) => e.legacyKey).filter(Boolean));
const independent = (keySet) =>
  [...usageNames].filter((n) => keySet.has(n)).sort();

// A project directory that holds a copy of the platform and of the foundation tokens.
const tokensDir = join(repo, "packages/design-data/tokens");
const scratch = (mutate = () => {}) => {
  const dir = mkdtempSync(join(tmpdir(), "ios-manifest-"));
  mkdirSync(join(dir, "platforms"));
  cpSync(platformDir, join(dir, "platforms/ios"), { recursive: true });
  cpSync(tokensDir, join(dir, "tokens"), { recursive: true });
  writeFileSync(
    join(dir, ".design-data.toml"),
    '[platforms]\nios = "platforms/ios/manifest.json"\n',
  );
  mutate(dir);
  return dir;
};
const withScratch = (mutate, body) => {
  const dir = scratch(mutate);
  try {
    return body(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};
const inScratch = (dir, ...args) =>
  spawnSync(cli, [...args, "--platform", "ios"], {
    cwd: dir,
    encoding: "utf8",
    maxBuffer: 1 << 28,
  });
const namesFile = (dir) => join(dir, "platforms/ios/include-names.json");
const readNames = (dir) => JSON.parse(readFileSync(namesFile(dir), "utf8"));
const writeNames = (dir, names) =>
  writeFileSync(namesFile(dir), JSON.stringify(names));
const editManifest = (dir, edit) => {
  const file = join(dir, "platforms/ios/manifest.json");
  const m = JSON.parse(readFileSync(file, "utf8"));
  edit(m);
  writeFileSync(file, JSON.stringify(m));
};

// Legacy keys of the foundation records a platform applies. Records the platform adds itself
// (extensions, imported) are not counted: they can carry a foundation name.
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
    "json",
  );
  assert.equal(result.status, 0, result.stderr);
  const entries = JSON.parse(
    run("dump-legacy-keys", join(dir, "tokens"), "--tokens-only"),
  );
  const keys = new Map(entries.map((e) => [e.uuid, e.legacyKey]));
  return [
    ...new Set(
      JSON.parse(result.stdout)
        .filter((t) => keys.has(t.uuid))
        .map((t) => keys.get(t.uuid))
        .filter(Boolean),
    ),
  ].sort();
};
const unchanged = () => independent(foundationKeySet(foundationEntries));
const countOf = (result) => Number(result.stdout.match(/\d+/)?.[0]);

test("the manifest declares names and keeps only the wireframe mode exclude", () => {
  assert.equal(manifest.includeNames, "include-names.json");
  assert.deepEqual(excludes, ["colorScheme=wireframe"]);
  assert.ok(
    excludes.every((q) => !/^(uuid|property|anatomy|structure)=/.test(q)),
    "no name or uuid excludes remain",
  );
});

test("the declared names are the usage file's names that are foundation token legacy keys", () => {
  const { tokens } = JSON.parse(
    readFileSync(join(platformDir, "include-names.json"), "utf8"),
  );
  assert.deepEqual(tokens, unchanged());
  assert.deepEqual(tokens, [...new Set(tokens)].sort());
  assert.ok(tokens.length > 900, `${tokens.length} names`);
});

test("the applied foundation token names equal the usage file's names that are foundation names", () => {
  withScratch(undefined, (dir) => {
    assert.deepEqual(appliedFoundationNames(dir), unchanged());
  });
});

test("usage names without a foundation token are not declared", () => {
  const keySet = foundationKeySet(foundationEntries);
  const without = [...usageNames].filter((n) => !keySet.has(n));
  assert.ok(without.length > 1000, "most usage names are relationship-only");
  for (const name of without) {
    assert.ok(!declared.has(name), `${name} is declared`);
  }
});

test("colorScheme=wireframe records stay out of the applied set", () => {
  const foundation = queryAll();
  const keys = keysByUuid();
  const wireframe = foundation.filter(
    (r) => r.name?.colorScheme === "wireframe",
  );
  assert.ok(wireframe.length > 400, `${wireframe.length} wireframe records`);
  // Without the exclude the declared names would ship these records, so the exclude is doing work.
  const declaredWireframe = wireframe.filter((r) =>
    declared.has(keys.get(r.uuid)),
  );
  assert.ok(declaredWireframe.length > 400, `${declaredWireframe.length}`);
  const applied = queryAll("--platform", "ios");
  assert.equal(
    applied.filter((r) => r.name?.colorScheme === "wireframe").length,
    0,
  );
});

test("dropping the wireframe exclude ships the wireframe records", () => {
  withScratch(
    (d) => editManifest(d, (m) => delete m.exclude),
    (dir) => {
      const result = inScratch(
        dir,
        "query",
        "./tokens",
        "--filter",
        "colorScheme=wireframe",
        "--count",
      );
      assert.ok(countOf(result) > 400, result.stdout);
    },
  );
});

test("every declared name matches a foundation token (SPEC-133 is clean)", () => {
  const { stdout, stderr } = spawnSync(
    cli,
    ["validate", "--platform", "ios", "packages/design-data/tokens"],
    { cwd: repo, encoding: "utf8", maxBuffer: 1 << 28 },
  );
  assert.doesNotMatch(stdout + stderr, /SPEC-133/);
});

test("a name that matches no foundation token fails SPEC-133", () => {
  withScratch(
    (d) => writeNames(d, { tokens: [...readNames(d).tokens, "no-such-token"] }),
    (dir) => {
      const result = inScratch(dir, "validate", "./tokens");
      assert.notEqual(result.status, 0);
      assert.match(result.stdout + result.stderr, /SPEC-133/);
    },
  );
});

test("dropping a declared name changes the applied set away from usage.json", () => {
  withScratch(
    (d) =>
      writeNames(d, {
        tokens: readNames(d).tokens.filter((n) => n !== "blue-500"),
      }),
    (dir) => {
      const applied = appliedFoundationNames(dir);
      assert.notDeepEqual(applied, unchanged());
      assert.ok(!applied.includes("blue-500"));
    },
  );
});

test("declaring a foundation token that usage.json does not list ships it", () => {
  const extra = [...foundationKeySet(foundationEntries)]
    .filter((n) => !usageNames.has(n))
    .sort()[0];
  assert.ok(extra, "the foundation has a name usage.json does not list");
  withScratch(
    (d) => writeNames(d, { tokens: [...readNames(d).tokens, extra].sort() }),
    (dir) => {
      const applied = appliedFoundationNames(dir);
      assert.ok(applied.includes(extra));
      assert.notDeepEqual(applied, unchanged());
    },
  );
});

test("a token added to the foundation is not shipped", () => {
  withScratch(
    (d) =>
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
        ]),
      ),
    (dir) => {
      const fake = ["query", "./tokens", "--filter", "property=zz-fake"];
      const foundation = execFileSync(cli, [...fake, "--count"], {
        cwd: dir,
        encoding: "utf8",
      });
      assert.match(foundation, /1\D*$/, "the fake token is in the foundation");
      const shipped = inScratch(dir, ...fake, "--count");
      assert.match(shipped.stdout.trim(), /^\D*0\D*$/, shipped.stdout);
      const applied = appliedFoundationNames(dir);
      assert.ok(!applied.includes("zz-fake-token"), "the fake name leaked");
    },
  );
});

test("a manifest without includeNames ships far more than usage.json lists", () => {
  withScratch(
    (d) => editManifest(d, (m) => delete m.includeNames),
    (dir) => {
      // Exactly the legacy keys of the non-wireframe foundation records, so the difference from the
      // declared names is the foundation's undeclared keys.
      const keys = keysByUuid();
      const all = [
        ...new Set(
          queryAll()
            .filter((r) => r.name?.colorScheme !== "wireframe")
            .map((r) => keys.get(r.uuid))
            .filter(Boolean),
        ),
      ].sort();
      const applied = appliedFoundationNames(dir);
      assert.deepEqual(applied, all);
      assert.equal(applied.length - declared.size, all.length - declared.size);
      assert.ok(all.length > declared.size, "undeclared foundation keys exist");
    },
  );
});

test("an empty names list ships no foundation token", () => {
  withScratch(
    (d) => writeNames(d, { tokens: [] }),
    (dir) => {
      const applied = appliedFoundationNames(dir);
      assert.deepEqual(applied, []);
    },
  );
});

for (const name of ["gray-25", "corner-radius-100", "font-size-100"]) {
  test(`dropping ${name} removes exactly that name`, () => {
    withScratch(
      (d) =>
        writeNames(d, {
          tokens: readNames(d).tokens.filter((n) => n !== name),
        }),
      (dir) => {
        assert.deepEqual(
          appliedFoundationNames(dir),
          unchanged().filter((n) => n !== name),
        );
      },
    );
  });
}

test("platform-owned extension records are not narrowed by includeNames", () => {
  // An empty names list drops every foundation token but none of the platform's own records.
  withScratch(
    (d) => writeNames(d, { tokens: [] }),
    (dir) => {
      const result = inScratch(
        dir,
        "query",
        "./tokens",
        "--filter",
        "property=*",
        "--count",
      );
      assert.equal(
        countOf(result),
        platformFiles("tokens").flat().length,
        result.stdout,
      );
    },
  );
});

const generator = join(repo, "tools/platform-usage/include-names.mjs");
const generate = (dir, ...args) =>
  spawnSync(
    "node",
    [generator, "--platform", "ios", "--dir", dir, "--cli", cli, ...args],
    { cwd: repo, encoding: "utf8", maxBuffer: 1 << 28 },
  );

test("the names generator is current, sorted, and --check exits 2 when stale", () => {
  assert.equal(generate(platformDir, "--check").status, 0);
  withScratch(undefined, (dir) => {
    const file = join(dir, "platforms/ios/include-names.json");
    const names = readNames(dir);
    writeNames(dir, { tokens: [...names.tokens].reverse() });
    const stale = generate(join(dir, "platforms/ios"), "--check");
    assert.equal(stale.status, 2, stale.stderr);
    assert.equal(
      readFileSync(file, "utf8"),
      JSON.stringify({ tokens: [...names.tokens].reverse() }),
    );
    // The generator sorts: a usage file in reverse order still yields the sorted list.
    const usageFile = join(dir, "platforms/ios/usage.json");
    const usage = JSON.parse(readFileSync(usageFile, "utf8"));
    writeFileSync(
      usageFile,
      JSON.stringify({ ...usage, names: [...usage.names].sort().reverse() }),
    );
    assert.equal(generate(join(dir, "platforms/ios")).status, 0);
    assert.deepEqual(readNames(dir), names);
  });
});

test("the names generator fails on a usage file without names and leaves the file untouched", () => {
  withScratch(undefined, (dir) => {
    const platform = join(dir, "platforms/ios");
    writeFileSync(join(platform, "usage.json"), JSON.stringify({ source: {} }));
    const before = readFileSync(join(platform, "include-names.json"), "utf8");
    const result = generate(platform);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /has no names array/);
    assert.equal(
      readFileSync(join(platform, "include-names.json"), "utf8"),
      before,
    );
  });
});
