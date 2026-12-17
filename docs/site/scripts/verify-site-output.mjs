// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import {
  CANONICAL_BASE_PATH,
  CANONICAL_SITE_ORIGIN,
} from "./hub-search-feed.mjs";
import { routeShellPath } from "./route-shell-path.mjs";
import { VARIANT_FILE_RE } from "./visual-variants-plugin.mjs";

const { values } = parseArgs({
  options: {
    dir: { type: "string", default: "dist-app" },
    "require-r": { type: "boolean", default: false },
    "require-visualizer": { type: "boolean", default: false },
    "allow-legacy-release-timeline": { type: "boolean", default: false },
  },
});
const siteDir = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const outputDir = path.resolve(values.dir);
const repoRoot = path.resolve(siteDir, "../..");
const canonicalOrigin = new URL(CANONICAL_SITE_ORIGIN).origin;
const publicSchemasDir = path.join(siteDir, "public/schemas");
const specSchemasDir = path.join(repoRoot, "packages/design-data-spec/schemas");
const variantDir = path.join(repoRoot, "sdk/wasm-visual/variants");
const markdownDir = path.join(repoRoot, "docs/markdown");
const generatedPublicDir = path.join(siteDir, "generated/public");

function listFiles(directory) {
  assert.ok(
    existsSync(directory),
    `required directory is missing: ${directory}`,
  );
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? listFiles(file) : [file];
  });
}

function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

function xmlEscape(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function schemaOutputPath(id) {
  const url = new URL(id);
  assert.equal(url.origin, canonicalOrigin, `unexpected schema origin: ${id}`);
  assert.equal(url.search, "", `schema $id must not have a query: ${id}`);
  assert.equal(url.hash, "", `schema $id must not have a hash: ${id}`);
  const basePath = `${CANONICAL_BASE_PATH}/schemas/`;
  assert.ok(
    url.pathname.startsWith(basePath),
    `schema $id is outside ${basePath}: ${id}`,
  );
  const segments = url.pathname
    .slice(basePath.length)
    .split("/")
    .filter(Boolean)
    .map(decodeURIComponent);
  assert.ok(segments.length > 0, `schema $id has no path: ${id}`);
  assert.equal(
    segments.some(
      (segment) => segment === "." || segment === ".." || /[/\\]/.test(segment),
    ),
    false,
    `unsafe schema $id path: ${id}`,
  );
  const schemasDir = path.resolve(outputDir, "schemas");
  const destination = path.resolve(schemasDir, ...segments);
  assert.ok(
    destination.startsWith(`${schemasDir}${path.sep}`),
    `schema $id escapes the output directory: ${id}`,
  );
  return destination;
}

for (const required of [
  "index.html",
  "404.html",
  ".nojekyll",
  "favicon.svg",
  "adobe_logo.svg",
  "llms.txt",
  "search-hub.json",
  "search-hub-tokens.json",
  "sitemap.xml",
]) {
  assert.ok(
    existsSync(path.join(outputDir, required)),
    `required site output is missing: ${required}`,
  );
}

if (values["require-r"]) {
  assert.ok(
    existsSync(path.join(outputDir, "r/registry.json")),
    "required shadcn registry is missing: r/registry.json",
  );
}
if (values["require-visualizer"]) {
  assert.ok(
    existsSync(path.join(outputDir, "visualizer/index.html")),
    "required Spectrum 1 visualizer is missing: visualizer/index.html",
  );
}

const searchFeed = readJson(path.join(generatedPublicDir, "search-hub.json"));
const tokenFeed = readJson(
  path.join(generatedPublicDir, "search-hub-tokens.json"),
);
const builtSearchFeed = readJson(path.join(outputDir, "search-hub.json"));
const builtTokenFeed = readJson(path.join(outputDir, "search-hub-tokens.json"));
assert.ok(Array.isArray(searchFeed.records), "search-hub.json needs records");
assert.ok(
  Array.isArray(tokenFeed.records),
  "search-hub-tokens.json needs records",
);
assert.ok(
  Array.isArray(builtSearchFeed.records),
  "built search-hub.json needs records",
);
assert.ok(
  Array.isArray(builtTokenFeed.records),
  "built search-hub-tokens.json needs records",
);

let routeShellCount = 0;
const sitemap = readFileSync(path.join(outputDir, "sitemap.xml"), "utf8");
const sitemapUrls = new Set(
  [...sitemap.matchAll(/<loc>([\s\S]*?)<\/loc>/g)].map((match) => match[1]),
);
for (const record of searchFeed.records) {
  const url = new URL(record.url);
  assert.equal(
    url.origin,
    canonicalOrigin,
    `unexpected route origin: ${record.url}`,
  );
  const routeFile = routeShellPath(record.url, outputDir);
  assert.ok(existsSync(routeFile), `missing route shell for ${record.url}`);
  const isLegacyReleaseTimeline =
    url.pathname === `${CANONICAL_BASE_PATH}/release-timeline/`;
  if (!values["allow-legacy-release-timeline"] || !isLegacyReleaseTimeline) {
    const html = readFileSync(routeFile, "utf8");
    const canonicalTag = `<link rel="canonical" href="${xmlEscape(record.url)}" />`;
    assert.ok(
      html.includes(canonicalTag),
      `route shell needs the canonical URL ${record.url}`,
    );
  }
  assert.ok(
    sitemapUrls.has(xmlEscape(record.url)),
    `sitemap is missing ${record.url}`,
  );
  routeShellCount++;
}
assert.match(sitemap, /<urlset\b/, "sitemap.xml needs a urlset");
assert.equal(
  sitemapUrls.size,
  new Set(searchFeed.records.map((record) => record.url)).size,
  "sitemap URL count must match curated search routes",
);

const legacySchemas = listFiles(publicSchemasDir).filter((file) =>
  file.endsWith(".json"),
);
assert.ok(
  legacySchemas.length >= 104,
  `expected at least 104 legacy schemas, found ${legacySchemas.length}`,
);
for (const source of legacySchemas) {
  const relative = path.relative(publicSchemasDir, source);
  assert.ok(
    existsSync(path.join(outputDir, "schemas", relative)),
    `missing legacy schema schemas/${relative}`,
  );
}

const specSchemas = listFiles(specSchemasDir).filter((file) =>
  file.endsWith(".json"),
);
for (const source of specSchemas) {
  const schema = readJson(source);
  const destination = schemaOutputPath(schema.$id);
  assert.ok(existsSync(destination), `missing schema $id output for ${source}`);
}
const v0Schemas = listFiles(path.join(outputDir, "schemas/v0")).filter((file) =>
  file.endsWith(".json"),
);
assert.ok(
  v0Schemas.length >= 27,
  `expected at least 27 v0 schemas, found ${v0Schemas.length}`,
);

const markdownFiles = listFiles(markdownDir).filter((file) =>
  file.endsWith(".md"),
);
assert.ok(
  markdownFiles.length >= 105,
  `expected at least 105 markdown files, found ${markdownFiles.length}`,
);
for (const source of markdownFiles) {
  const relative = path.relative(markdownDir, source);
  assert.ok(
    existsSync(path.join(outputDir, "md", relative)),
    `missing Markdown twin md/${relative}`,
  );
}

const catalog = readJson(path.join(repoRoot, "sdk/wasm-visual/catalog.json"));
const visualComponents = catalog.components.filter(
  (component) => component.hasVisual,
);
const compiledVariants = listFiles(variantDir).filter((file) =>
  VARIANT_FILE_RE.test(
    path.relative(variantDir, file).split(path.sep).join("/"),
  ),
);
assert.ok(compiledVariants.length > 0, "no compiled visual variants found");
for (const component of visualComponents) {
  const hasVariant = compiledVariants.some(
    (file) =>
      path.relative(variantDir, file).split(path.sep)[0] === component.name,
  );
  assert.ok(hasVariant, `no compiled visual variant for ${component.name}`);
}
for (const source of compiledVariants) {
  const relative = path.relative(variantDir, source);
  assert.ok(
    existsSync(path.join(outputDir, "qb-variants", relative)),
    `missing built visual variant qb-variants/${relative}`,
  );
}

const forbidden = [
  ["adt-dock", /adt-dock/i],
  ["protopack", /protopack/i],
  ["#studio", /#studio/i],
  ["85fd249", /85fd249/i],
];
const builtHtmlAndJs = listFiles(outputDir).filter((file) =>
  [".html", ".js"].includes(path.extname(file)),
);
for (const file of builtHtmlAndJs) {
  const content = readFileSync(file, "utf8");
  for (const [label, pattern] of forbidden) {
    assert.doesNotMatch(
      content,
      pattern,
      `built file ${path.relative(outputDir, file)} contains ${label}`,
    );
  }
}

console.log(
  `Verified ${routeShellCount} route shells, ${legacySchemas.length} legacy schemas, ${specSchemas.length} specification schemas, ${markdownFiles.length} markdown files, ${compiledVariants.length} visual variants, and ${builtHtmlAndJs.length} HTML/JS files.`,
);
