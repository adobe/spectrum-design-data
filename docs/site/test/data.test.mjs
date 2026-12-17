// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { parse } from "yaml";
import {
  checkUnresolvedRefs,
  loadVisualInputs,
} from "../scripts/build-site-data.mjs";
import {
  assertComponentContract,
  assertStatsContract,
  assertTokenContract,
} from "../scripts/data-contract.mjs";
import {
  buildComponents,
  buildTokenTerms,
  buildTokens,
  buildUsage,
} from "../scripts/site-data.mjs";
import { buildDocs, renderMarkdown } from "../scripts/site-docs.mjs";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

test("token builders resolve aliases and preserve scale-specific values", () => {
  const { entries } = buildTokens(
    {
      "color-aliases.json": {
        "accent-color-default": {
          uuid: "accent-color-default",
          $schema: "https://example.test/schemas/token-types/color.json",
          value: "rgba(39, 77, 234, 1)",
        },
        "accent-background-color-hover": {
          uuid: "accent-background-color-hover",
          $schema: "https://example.test/schemas/token-types/color.json",
          value: "{accent-color-default}",
        },
      },
      "layout.json": {
        "component-height-medium": {
          uuid: "component-height-medium",
          $schema: "https://example.test/schemas/token-types/dimension.json",
          sets: {
            desktop: { uuid: "component-height-medium-desktop", value: "32px" },
            mobile: { uuid: "component-height-medium-mobile", value: "40px" },
          },
        },
      },
    },
    new Set(["accent-background-color-hover"]),
  );

  const byName = new Map(entries.map((token) => [token.name, token]));
  const alias = byName.get("accent-background-color-hover");
  assert.equal(alias.modes.any.value, "rgba(39, 77, 234, 1)");
  assert.equal(alias.modes.any.hex, "#274DEA");
  assert.deepEqual(alias.modes.any.chain, ["accent-color-default"]);
  assert.equal(alias.tier, "alias");
  assert.equal(alias.swcVar, true);

  const height = byName.get("component-height-medium");
  assert.equal(height.modes.desktop.value, "32px");
  assert.equal(height.modes.mobile.value, "40px");
});

test("usage maps relationship references and token aliases to components", () => {
  const all = {
    "accent-color-default": {
      uuid: "accent-color-default",
      value: "rgba(39, 77, 234, 1)",
    },
    "accent-background-color-hover": {
      uuid: "accent-background-color-hover",
      value: "{accent-color-default}",
    },
  };
  const { usage, live, unmatched } = buildUsage(all, [
    [
      {
        $ref: "accent-color-default",
        scope: {
          component: "button",
          part: "container",
          property: "background-color",
          options: { variant: "accent" },
        },
        context: "Background",
      },
      {
        $ref: "unknown-token",
        scope: { component: "button", property: "color" },
        context: "Text",
      },
      {
        $ref: "accent-color-default",
        lifecycle: { deprecatedIn: "1.0.0" },
        scope: { component: "archived-button", property: "background-color" },
      },
    ],
  ]);

  assert.equal(live, 2);
  assert.deepEqual(unmatched, [
    { component: "button", context: "Text", ref: "unknown-token" },
  ]);
  assert.deepEqual(usage["accent-color-default"].usedBy, [
    {
      component: "button",
      part: "container",
      context: "Background",
      property: "background-color",
      options: { variant: "accent" },
    },
  ]);
  assert.deepEqual(usage["accent-color-default"].referencedBy, [
    "accent-background-color-hover",
  ]);
});

test("component data keeps documentation URLs as metadata, not identity", () => {
  const components = buildComponents(
    [
      {
        name: "card",
        displayName: "Card",
        description: "A card.",
        meta: {
          category: "content",
          documentationUrl:
            "https://spectrum.adobe.com/web/rsp/components/cards",
        },
        options: {},
        states: [],
        anatomy: [],
      },
      {
        name: "bar-panel",
        displayName: "Bar panel",
        description: "A panel.",
        meta: { category: "containers" },
        options: {},
        states: [],
        anatomy: [],
      },
    ],
    {
      components: [{ name: "card", hasVisual: true }],
      compiled: {
        card: {
          sizeScale: { m: 200 },
          optionDefaults: {},
          variants: ["m-light-desktop"],
        },
      },
    },
  );

  const byName = new Map(
    components.map((component) => [component.name, component]),
  );
  assert.equal(
    byName.get("card").documentationUrl,
    "https://spectrum.adobe.com/web/rsp/components/cards",
  );
  assert.equal(byName.get("card").hasVisual, true);
  assert.equal(
    Object.hasOwn(byName.get("bar-panel"), "documentationUrl"),
    false,
  );
  assert.equal(byName.get("bar-panel").hasVisual, false);
});

test("token terms include registry identifiers, names, and normalized aliases", () => {
  const terms = buildTokenTerms({
    "color-roles.json": {
      values: [
        {
          id: "accent",
          label: "Accent",
          description: "The primary brand role.",
          tokenName: "accent-color",
          aliases: ["Brand accent"],
        },
      ],
    },
  });

  assert.equal(terms.accent.category, "role");
  assert.equal(terms["accent-color"].description, "The primary brand role.");
  assert.equal(terms["brand-accent"].label, "Accent");
});

test("visual inputs fall back for Node tests and fail when required for a live build", () => {
  const directory = mkdtempSync(join(tmpdir(), "site-data-visual-"));
  const catalogFile = join(directory, "catalog.json");
  const variantsDir = join(directory, "variants");

  try {
    assert.deepEqual(loadVisualInputs({ catalogFile, variantsDir }), {
      catalog: { components: [], compiled: {} },
      variantDirectories: [],
      visualVariants: {},
    });
    assert.throws(
      () =>
        loadVisualInputs({ catalogFile, variantsDir, requireVisuals: true }),
      /Visual assets are required/,
    );

    writeFileSync(
      catalogFile,
      JSON.stringify({
        components: [{ name: "button", hasVisual: true }],
        compiled: { button: {} },
      }),
    );
    mkdirSync(variantsDir);
    assert.deepEqual(loadVisualInputs({ catalogFile, variantsDir }), {
      catalog: { components: [], compiled: {} },
      variantDirectories: [],
      visualVariants: {},
    });
    assert.throws(
      () =>
        loadVisualInputs({ catalogFile, variantsDir, requireVisuals: true }),
      /Visual variants missing for button/,
    );

    mkdirSync(join(variantsDir, "button"));
    writeFileSync(join(variantsDir, "button/m-light-desktop.json"), "{}");
    const complete = loadVisualInputs({
      catalogFile,
      variantsDir,
      requireVisuals: true,
    });
    assert.equal(complete.catalog.compiled.button !== undefined, true);
    assert.deepEqual(complete.visualVariants.button, ["m-light-desktop"]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("spec documentation includes all current rules and value-type schemas", () => {
  const docs = buildDocs(REPO_ROOT);
  const spec = docs["spec.json"];
  const rulesDoc = parse(
    readFileSync(
      join(REPO_ROOT, "packages/design-data-spec/rules/rules.yaml"),
      "utf8",
    ),
  );
  const expectedRules = rulesDoc.rules.map((rule) => rule.id);
  const expectedManifestRules = expectedRules.filter((id) =>
    id.startsWith("MANIFEST-"),
  );
  const schemaRoot = join(REPO_ROOT, "packages/design-data-spec/schemas");
  const jsonCount = (dir) =>
    readdirSync(dir).filter((file) => file.endsWith(".json")).length;
  const expectedDocSchemas = jsonCount(schemaRoot);
  const expectedTokenSchemas = jsonCount(join(schemaRoot, "token-types"));
  const expectedValueSchemas = jsonCount(join(schemaRoot, "value-types"));

  const manifestRules = spec.rules.filter((rule) =>
    rule.id.startsWith("MANIFEST-"),
  );
  assert.equal(spec.rules.length, expectedRules.length);
  assert.equal(manifestRules.length, expectedManifestRules.length);
  assert.ok(manifestRules.some((rule) => rule.id === "MANIFEST-008"));
  assert.equal(
    spec.schemas.length,
    expectedDocSchemas + expectedTokenSchemas + expectedValueSchemas,
  );
  assert.equal(
    spec.schemas.filter((schema) => schema.kind === "value-type").length,
    expectedValueSchemas,
  );
});

test("unresolved relationship $ref ratchet allows baselined refs and rejects new ones", () => {
  const known = [{ component: "avatar", context: "Label", ref: "uuid-1" }];
  const ok = checkUnresolvedRefs(known, ["avatar · Label · uuid-1"]);
  assert.equal(ok.count, 1);
  assert.deepEqual(ok.resolved, []);

  const improved = checkUnresolvedRefs([], ["avatar · Label · uuid-1"]);
  assert.deepEqual(improved.resolved, ["avatar · Label · uuid-1"]);

  assert.throws(
    () =>
      checkUnresolvedRefs(
        [...known, { component: "button", context: "Height", ref: "uuid-2" }],
        ["avatar · Label · uuid-1"],
      ),
    /New unresolved relationship \$ref/,
  );
});

test("data contract rejects malformed token, component, and stats payloads", () => {
  assert.throws(
    () =>
      assertTokenContract({
        name: "bad-token",
        tier: "unknown-tier",
        kind: "color",
        job: "color",
        modes: {},
      }),
    /tier invalid/,
  );
  assert.throws(
    () =>
      assertComponentContract({
        name: "button",
        displayName: "Button",
        description: "Trigger",
        category: "actions",
        options: {},
        states: [],
        anatomy: [],
        hasVisual: "yes",
      }),
    /hasVisual must be a boolean/,
  );
  assert.throws(
    () => assertStatsContract({ tokens: 1 }),
    /must be a finite number/,
  );
});

test("markdown rule links include MANIFEST identifiers but leave code spans alone", () => {
  const { html } = renderMarkdown("MANIFEST-008 and `MANIFEST-009`", {
    sourcePath: "packages/design-data-spec/spec/manifest.md",
    chapters: new Set(["manifest"]),
    rules: new Set(["MANIFEST-008", "MANIFEST-009"]),
  });

  assert.match(html, /data-site-rule="MANIFEST-008"/);
  assert.match(html, /<code>MANIFEST-009<\/code>/);
});
