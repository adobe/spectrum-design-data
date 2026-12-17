// Copyright 2026 Adobe. All rights reserved.
// Runtime contract validator guarding the boundary between untyped data builders
// (scripts/build-site-data.mjs) and the React app's TypeScript interfaces (app/types.ts).
import assert from "node:assert/strict";

const TOKEN_TIERS = new Set([
  "palette",
  "semantic",
  "alias",
  "layout",
  "typography",
  "icons",
  "component",
]);
const TOKEN_KINDS = new Set([
  "color",
  "dimension",
  "number",
  "typography",
  "shadow",
]);
const TOKEN_JOBS = new Set([
  "color",
  "typography",
  "space",
  "shape",
  "shadow",
  "opacity",
]);
const TOKEN_MODES = new Set(["light", "dark", "desktop", "mobile", "any"]);
const TOKEN_TERM_CATEGORIES = new Set([
  "role",
  "family",
  "object",
  "property",
  "state",
  "size",
  "structure",
  "concept",
]);
const SPEC_SCHEMA_KINDS = new Set(["schema", "token-type", "value-type"]);
const PACKAGE_GROUPS = new Set([
  "package",
  "web",
  "internal",
  "area",
  "content",
]);
const PACKAGE_CHANNELS = new Set([
  "npm",
  "Homebrew",
  "design-data plugin",
  "Repository",
]);
const RELEASE_TYPES = new Set(["legacy", "stable", "beta", "snapshot"]);

function assertRecord(value, label) {
  assert.ok(
    value !== null && typeof value === "object" && !Array.isArray(value),
    `${label} must be an object`,
  );
}

function assertString(value, label) {
  assert.equal(typeof value, "string", `${label} must be a string`);
}

function assertNumber(value, label) {
  assert.equal(
    typeof value === "number" && Number.isFinite(value),
    true,
    `${label} must be a finite number`,
  );
}

export function assertStatsContract(stats) {
  assertRecord(stats, "stats");
  for (const key of [
    "tokens",
    "live",
    "deprecated",
    "renamed",
    "components",
    "liveComponents",
    "archived",
    "drawn",
    "relationships",
    "searchDocs",
    "registryFiles",
    "registryTerms",
    "drawingUnit",
    "specRules",
    "specChapters",
    "specSchemas",
    "guides",
  ]) {
    assertNumber(stats[key], `stats.${key}`);
  }
  assertString(stats.tokensVersion, "stats.tokensVersion");
}

export function assertTokenContract(token, label = token?.name ?? "token") {
  assertRecord(token, label);
  assertString(token.name, `${label}.name`);
  assert.ok(TOKEN_TIERS.has(token.tier), `${label}.tier invalid: ${token.tier}`);
  assert.ok(TOKEN_KINDS.has(token.kind), `${label}.kind invalid: ${token.kind}`);
  assert.ok(TOKEN_JOBS.has(token.job), `${label}.job invalid: ${token.job}`);
  assertRecord(token.modes, `${label}.modes`);
  for (const [mode, entry] of Object.entries(token.modes)) {
    assert.ok(TOKEN_MODES.has(mode), `${label}.modes key invalid: ${mode}`);
    assertRecord(entry, `${label}.modes.${mode}`);
    assertString(entry.value, `${label}.modes.${mode}.value`);
    assert.ok(
      Array.isArray(entry.chain),
      `${label}.modes.${mode}.chain must be an array`,
    );
  }
}

export function assertComponentContract(
  component,
  label = component?.name ?? "component",
) {
  assertRecord(component, label);
  assertString(component.name, `${label}.name`);
  assertString(component.displayName, `${label}.displayName`);
  assertString(component.description, `${label}.description`);
  assertString(component.category, `${label}.category`);
  assertRecord(component.options, `${label}.options`);
  assert.ok(Array.isArray(component.states), `${label}.states must be an array`);
  assert.ok(
    Array.isArray(component.anatomy),
    `${label}.anatomy must be an array`,
  );
  assert.equal(
    typeof component.hasVisual,
    "boolean",
    `${label}.hasVisual must be a boolean`,
  );
}

export function assertSpecContract(spec) {
  assertRecord(spec, "spec");
  assertString(spec.version, "spec.version");
  assertRecord(spec.overview, "spec.overview");
  assertString(spec.overview.slug, "spec.overview.slug");
  assert.ok(Array.isArray(spec.groups), "spec.groups must be an array");
  for (const group of spec.groups) {
    assertString(group.title, "spec.group.title");
    assert.ok(Array.isArray(group.chapters), "spec.group.chapters");
    for (const ch of group.chapters) {
      assertString(ch.slug, `spec.chapter.${ch.slug}.slug`);
      assertString(ch.title, `spec.chapter.${ch.slug}.title`);
      assert.ok(Array.isArray(ch.headings), `spec.chapter.${ch.slug}.headings`);
      assert.ok(Array.isArray(ch.rules), `spec.chapter.${ch.slug}.rules`);
    }
  }
  assert.ok(Array.isArray(spec.rules), "spec.rules must be an array");
  for (const rule of spec.rules) {
    assertString(rule.id, "spec.rule.id");
    assertString(rule.name, `spec.rule.${rule.id}.name`);
    assertString(rule.severity, `spec.rule.${rule.id}.severity`);
    assertString(rule.category, `spec.rule.${rule.id}.category`);
    assertString(rule.assert, `spec.rule.${rule.id}.assert`);
  }
  assert.ok(Array.isArray(spec.schemas), "spec.schemas must be an array");
  for (const schema of spec.schemas) {
    assertString(schema.file, "spec.schema.file");
    assertString(schema.id, `spec.schema.${schema.file}.id`);
    assert.ok(
      SPEC_SCHEMA_KINDS.has(schema.kind),
      `spec.schema.${schema.file}.kind invalid: ${schema.kind}`,
    );
  }
}

export function assertGeneratedDataContract({
  stats,
  tokens,
  deprecatedTokens,
  components,
  usage,
  tokenTerms,
  tokenTypes,
  spec,
  vocabulary,
  guides,
  packages,
  platforms,
  releases,
  behaviors,
}) {
  assertStatsContract(stats);
  assert.ok(Array.isArray(tokens), "tokens must be an array");
  assert.ok(
    Array.isArray(deprecatedTokens),
    "deprecatedTokens must be an array",
  );
  for (const token of tokens) assertTokenContract(token, `token:${token.name}`);
  for (const token of deprecatedTokens) {
    assertTokenContract(token, `deprecatedToken:${token.name}`);
  }

  assert.ok(Array.isArray(components), "components must be an array");
  for (const component of components) {
    assertComponentContract(component, `component:${component.name}`);
  }

  assertRecord(usage, "usage");
  for (const [tokenName, entry] of Object.entries(usage)) {
    assert.ok(
      Array.isArray(entry.usedBy),
      `usage.${tokenName}.usedBy must be an array`,
    );
    assert.ok(
      Array.isArray(entry.referencedBy),
      `usage.${tokenName}.referencedBy must be an array`,
    );
  }

  assertRecord(tokenTerms, "tokenTerms");
  for (const [key, term] of Object.entries(tokenTerms)) {
    assertString(term.label, `tokenTerms.${key}.label`);
    assertString(term.description, `tokenTerms.${key}.description`);
    assert.ok(
      TOKEN_TERM_CATEGORIES.has(term.category),
      `tokenTerms.${key}.category invalid: ${term.category}`,
    );
    assertString(term.source, `tokenTerms.${key}.source`);
  }

  assert.ok(Array.isArray(tokenTypes), "tokenTypes must be an array");
  for (const entry of tokenTypes) {
    assertString(entry.type, "tokenType.type");
    assertString(entry.file, `tokenType.${entry.type}.file`);
  }

  assertSpecContract(spec);

  assert.ok(Array.isArray(vocabulary), "vocabulary must be an array");
  for (const file of vocabulary) {
    assertString(file.file, "vocabulary.file");
    assertString(file.description, `vocabulary.${file.file}.description`);
    assert.ok(
      Array.isArray(file.values),
      `vocabulary.${file.file}.values must be an array`,
    );
  }

  assert.ok(Array.isArray(guides), "guides must be an array");
  for (const guide of guides) {
    assertString(guide.slug, "guide.slug");
    assertString(guide.title, `guide.${guide.slug}.title`);
    assertString(guide.html, `guide.${guide.slug}.html`);
    assertNumber(guide.minutes, `guide.${guide.slug}.minutes`);
  }

  assert.ok(Array.isArray(packages), "packages must be an array");
  for (const pkg of packages) {
    assertString(pkg.path, "package.path");
    assertString(pkg.name, `package.${pkg.path}.name`);
    assert.ok(
      PACKAGE_GROUPS.has(pkg.group),
      `package.${pkg.path}.group invalid: ${pkg.group}`,
    );
    assert.ok(
      PACKAGE_CHANNELS.has(pkg.channel),
      `package.${pkg.path}.channel invalid: ${pkg.channel}`,
    );
    assert.ok(
      Array.isArray(pkg.links),
      `package.${pkg.path}.links must be an array`,
    );
  }

  assert.ok(Array.isArray(platforms), "platforms must be an array");
  for (const [index, snapshot] of platforms.entries()) {
    assertRecord(snapshot, `platforms[${index}]`);
    assertRecord(snapshot.asOf, `platforms[${index}].asOf`);
    assertRecord(snapshot.platforms, `platforms[${index}].platforms`);
  }

  assertRecord(releases, "releases");
  assert.ok(Array.isArray(releases.releases), "releases.releases must be an array");
  for (const release of releases.releases) {
    assertString(release.tag, "release.tag");
    assert.ok(
      RELEASE_TYPES.has(release.type),
      `release.${release.tag}.type invalid: ${release.type}`,
    );
  }

  assertRecord(behaviors, "behaviors");
  for (const [key, behavior] of Object.entries(behaviors)) {
    assertString(behavior.component, `behaviors.${key}.component`);
  }
}
