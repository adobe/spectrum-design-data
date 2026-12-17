// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { assertGeneratedDataContract } from "./data-contract.mjs";
import {
  CANONICAL_BASE_PATH,
  CANONICAL_SITE_ORIGIN,
} from "./hub-search-feed.mjs";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const SITE_DIR = path.resolve(SCRIPT_DIR, "..");
const REPO_ROOT = path.resolve(SITE_DIR, "../..");
const GENERATED_DIR = path.join(SITE_DIR, "generated");
const ALLOWED_TAGS = new Set([
  "Overview",
  "Component spec",
  "Tokens",
  "Guide",
  "Spec",
  "Rule",
  "Vocabulary",
  "Platforms",
  "AI setup",
  "Token",
]);

const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));
const jsonFiles = (directory) =>
  readdirSync(directory)
    .filter((file) => file.endsWith(".json"))
    .sort();

function collectSwcVarNames(directory, names = new Set()) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      collectSwcVarNames(file, names);
    } else if (entry.name.endsWith(".css")) {
      const css = readFileSync(file, "utf8");
      for (const match of css.matchAll(/--swc-([a-z0-9-]+)\s*:/g)) {
        names.add(match[1]);
      }
    }
  }
  return names;
}

function assertFeedContract(feed, label, provenance, tokensVersion, seen) {
  assert.equal(feed.schemaVersion, 1, `${label}: schemaVersion`);
  assert.equal(feed.siteOrigin, CANONICAL_SITE_ORIGIN, `${label}: siteOrigin`);
  assert.deepEqual(feed.snapshot, {
    commit: provenance.commit.slice(0, 7),
    committedAt: provenance.committedAt,
    tokensVersion,
  });
  assert.equal(feed.count, feed.records.length, `${label}: count`);

  for (const [index, record] of feed.records.entries()) {
    assert.ok(
      record.url.startsWith(`${CANONICAL_SITE_ORIGIN}/`),
      `${label}: invalid URL ${record.url}`,
    );
    const sitePath = record.url.slice(CANONICAL_SITE_ORIGIN.length);
    assert.equal(record.objectID, `sdd:${sitePath}`, `${label}: objectID`);
    assert.equal(
      record.path,
      `${CANONICAL_BASE_PATH}${sitePath}`,
      `${label}: path`,
    );
    assert.equal(
      seen.objectIds.has(record.objectID),
      false,
      `${label}: duplicate objectID`,
    );
    assert.equal(
      seen.paths.has(record.path),
      false,
      `${label}: duplicate path`,
    );
    seen.objectIds.add(record.objectID);
    seen.paths.add(record.path);

    assert.equal(record.external, true, `${label}: external`);
    assert.equal(typeof record.title, "string", `${label}: title type`);
    assert.ok(
      record.title.length > 0 && record.title.length <= 80,
      `${label}: title length`,
    );
    assert.equal(
      /\s*›\s*$/.test(record.title),
      false,
      `${label}: title separator`,
    );
    assert.ok(
      Array.isArray(record.tags) && record.tags.length > 0,
      `${label}: tags`,
    );
    assert.ok(
      ALLOWED_TAGS.has(record.tags[0]),
      `${label}: tag ${record.tags[0]}`,
    );
    assert.equal(
      record.hierarchy.lvl0,
      "Spectrum Design Data",
      `${label}: hierarchy`,
    );
    assert.ok(
      typeof record.hierarchy.lvl1 === "string" &&
        record.hierarchy.lvl1.length > 0,
      `${label}: hierarchy level 1`,
    );
    assert.equal(
      record.implementation,
      "Design data",
      `${label}: implementation`,
    );
    assert.equal(record.platform, "", `${label}: platform`);
    assert.equal(record.section, "design-data", `${label}: section`);
    assert.ok(record.level === 2 || record.level === 3, `${label}: level`);
    assert.equal(typeof record.content, "string", `${label}: content type`);
    assert.ok(
      record.content.length > 0 && record.content.length <= 8000,
      `${label}: content length`,
    );
    assert.equal(
      record.content.includes("#studio"),
      false,
      `${label}: legacy route`,
    );
    assert.equal(
      /<\/?(?:p|div|h[1-6]|ul|ol|li|table|thead|tbody|tr|th|td|pre|code|a|strong|em|blockquote|hr|section)\b[^>]*>/i.test(
        record.content,
      ),
      false,
      `${label}: HTML content`,
    );
    assert.equal(record.position, index, `${label}: position`);
    assert.equal(
      Number.isInteger(record.lastModified),
      true,
      `${label}: timestamp`,
    );
    assert.equal(
      record.lastModified,
      Math.floor(Date.parse(provenance.committedAt) / 1000),
      `${label}: lastModified`,
    );
  }
}

export function verifySiteData({
  root = REPO_ROOT,
  generatedDir = GENERATED_DIR,
} = {}) {
  const repoRoot = path.resolve(root);
  const outDir = path.resolve(generatedDir);
  const stats = readJson(path.join(outDir, "stats.json"));
  const provenance = readJson(path.join(outDir, "provenance.json"));
  const head = execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: repoRoot,
    encoding: "utf8",
  }).trim();
  const tokens = readJson(path.join(outDir, "tokens.json"));
  const deprecatedTokens = readJson(
    path.join(outDir, "tokens-deprecated.json"),
  );
  const components = readJson(path.join(outDir, "components.json"));
  const usage = readJson(path.join(outDir, "usage.json"));
  const search = readJson(path.join(outDir, "search.json"));
  const tokenTerms = readJson(path.join(outDir, "token-terms.json"));
  const tokenTypes = readJson(path.join(outDir, "token-types.json"));
  const vocabulary = readJson(path.join(outDir, "vocabulary.json"));
  const spec = readJson(path.join(outDir, "spec.json"));
  const guides = readJson(path.join(outDir, "guides.json"));
  const packages = readJson(path.join(outDir, "packages.json"));
  const platforms = readJson(path.join(outDir, "platforms.json"));
  const releases = readJson(path.join(outDir, "releases.json"));
  const behaviors = readJson(path.join(outDir, "behaviors.json"));
  const variants = readJson(path.join(outDir, "visual-variants.json"));
  assertGeneratedDataContract({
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
  });
  const curated = readJson(path.join(outDir, "public/search-hub.json"));
  const tokenFeed = readJson(
    path.join(outDir, "public/search-hub-tokens.json"),
  );
  const tokensVersion = readJson(
    path.join(repoRoot, "packages/tokens/package.json"),
  ).version;
  const sourceComponents = jsonFiles(
    path.join(repoRoot, "packages/design-data/components"),
  ).map((file) =>
    readJson(path.join(repoRoot, "packages/design-data/components", file)),
  );
  const liveComponentNames = sourceComponents
    .filter((component) => !component.lifecycle?.deprecatedIn)
    .map((component) => component.name)
    .sort();
  const archivedComponentNames = sourceComponents
    .filter((component) => component.lifecycle?.deprecatedIn)
    .map((component) => component.name);
  const rulesDocument = parse(
    readFileSync(
      path.join(repoRoot, "packages/design-data-spec/rules/rules.yaml"),
      "utf8",
    ),
  );
  const ruleIds = rulesDocument.rules.map((rule) => rule.id).sort();
  const relationshipFiles = jsonFiles(
    path.join(repoRoot, "packages/design-data/relationships"),
  ).map((file) =>
    readJson(path.join(repoRoot, "packages/design-data/relationships", file)),
  );
  const liveRelationshipCount = relationshipFiles
    .flat()
    .filter((record) => !record.lifecycle?.deprecatedIn && record.$ref).length;
  const registryFiles = jsonFiles(
    path.join(repoRoot, "packages/design-data/registry"),
  ).map((file) => file.replace(/\.json$/, ""));
  const schemasDir = path.join(repoRoot, "packages/design-data-spec/schemas");
  const schemaCount =
    jsonFiles(schemasDir).length +
    jsonFiles(path.join(schemasDir, "token-types")).length +
    jsonFiles(path.join(schemasDir, "value-types")).length;
  const catalog = readJson(path.join(repoRoot, "sdk/wasm-visual/catalog.json"));
  const compiledComponents = Object.keys(catalog.compiled ?? {}).sort();
  const swcVarNames = collectSwcVarNames(
    path.join(repoRoot, "node_modules/@adobe/spectrum-wc"),
  );
  assert.ok(
    swcVarNames.size > 0,
    "installed Spectrum Web Components CSS is required",
  );
  const allTokens = [...tokens, ...deprecatedTokens];
  const expectedSwcTokens = allTokens
    .filter((token) => swcVarNames.has(token.name))
    .map((token) => token.name)
    .sort();
  const actualSwcTokens = allTokens
    .filter((token) => token.swcVar)
    .map((token) => token.name)
    .sort();

  assert.equal(stats.tokens, tokens.length + deprecatedTokens.length);
  assert.equal(stats.live, tokens.length);
  assert.equal(stats.deprecated, deprecatedTokens.length);
  assert.equal(stats.tokensVersion, tokensVersion);
  assert.deepEqual(
    actualSwcTokens,
    expectedSwcTokens,
    "swcVar flags must match the installed Spectrum Web Components CSS",
  );
  assert.equal(provenance.commit, head);
  assert.ok(Number.isFinite(Date.parse(provenance.committedAt)));
  assert.equal(stats.relationships, liveRelationshipCount);
  assert.equal(stats.components, components.length);
  assert.equal(
    stats.liveComponents,
    components.filter((component) => !component.lifecycle?.deprecatedIn).length,
  );
  assert.equal(stats.liveComponents, liveComponentNames.length);
  assert.equal(
    stats.archived,
    components.filter((component) => component.lifecycle?.deprecatedIn).length,
  );
  assert.equal(stats.drawn, compiledComponents.length);
  assert.equal(stats.searchDocs, search.length);
  assert.equal(stats.registryFiles, registryFiles.length);
  assert.equal(stats.specRules, ruleIds.length);
  assert.ok(stats.specRules >= 146);
  assert.equal(stats.specSchemas, schemaCount);
  assert.ok(stats.specSchemas >= 51);
  assert.equal(stats.guides, guides.length);
  assert.ok(
    usage && typeof usage === "object" && !Array.isArray(usage),
    "usage output must be an object",
  );
  assert.equal(spec.rules.length, ruleIds.length);
  assert.equal(spec.schemas.length, schemaCount);
  assert.equal(vocabulary.length, registryFiles.length);

  const variantComponents = new Set(Object.keys(variants));
  const missingVariants = compiledComponents.filter(
    (name) => !variantComponents.has(name) || variants[name].length === 0,
  );
  assert.deepEqual(
    missingVariants,
    [],
    "compiled components need visual variants",
  );

  const expectedComponentIds = new Set(
    liveComponentNames.map((name) => `sdd:/components/${name}/`),
  );
  const actualComponentIds = new Set(
    curated.records
      .filter(
        (record) =>
          record.objectID.startsWith("sdd:/components/") &&
          record.objectID !== "sdd:/components/",
      )
      .map((record) => record.objectID),
  );
  assert.deepEqual(
    [...actualComponentIds].sort(),
    [...expectedComponentIds].sort(),
    "search feed must include every live component and no archived components",
  );
  for (const name of archivedComponentNames) {
    assert.equal(
      actualComponentIds.has(`sdd:/components/${name}/`),
      false,
      `archived component ${name} must not appear in the feed`,
    );
  }

  const expectedTokenIds = new Set(
    tokens.map((token) => `sdd:/tokens/${token.name}/`),
  );
  const actualTokenIds = new Set(
    tokenFeed.records.map((record) => record.objectID),
  );
  assert.deepEqual(
    [...actualTokenIds].sort(),
    [...expectedTokenIds].sort(),
    "token feed must include every active token and no deprecated tokens",
  );
  const expectedRuleIds = new Set(
    ruleIds.map((id) => `sdd:/spec/rules/${id}/`),
  );
  const actualRuleIds = new Set(
    curated.records
      .filter(
        (record) =>
          record.objectID.startsWith("sdd:/spec/rules/") &&
          record.objectID !== "sdd:/spec/rules/",
      )
      .map((record) => record.objectID),
  );
  assert.deepEqual(
    [...actualRuleIds].sort(),
    [...expectedRuleIds].sort(),
    "search feed must include every SPEC and MANIFEST rule",
  );
  for (const file of registryFiles) {
    assert.ok(
      curated.records.some(
        (record) => record.objectID === `sdd:/registry/${file}/`,
      ),
      `search feed is missing registry file ${file}`,
    );
  }

  const seen = { objectIds: new Set(), paths: new Set() };
  assert.equal(curated.count, curated.records.length);
  assert.equal(tokenFeed.count, tokenFeed.records.length);
  assert.ok(curated.count >= 334);
  assert.equal(tokenFeed.count, tokens.length);
  assertFeedContract(
    curated,
    "search-hub.json",
    provenance,
    tokensVersion,
    seen,
  );
  assertFeedContract(
    tokenFeed,
    "search-hub-tokens.json",
    provenance,
    tokensVersion,
    seen,
  );
  assert.equal(seen.objectIds.size, curated.count + tokenFeed.count);
  return {
    tokens: stats.tokens,
    liveTokens: stats.live,
    components: stats.liveComponents,
    drawn: stats.drawn,
    registryFiles: stats.registryFiles,
    rules: stats.specRules,
    schemas: stats.specSchemas,
    curatedRecords: curated.count,
    tokenRecords: tokenFeed.count,
    uniqueObjectIds: seen.objectIds.size,
  };
}

if (fileURLToPath(import.meta.url) === path.resolve(process.argv[1] ?? "")) {
  console.log(JSON.stringify(verifySiteData(), null, 2));
}
