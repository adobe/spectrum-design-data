// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import {
  CANONICAL_BASE_PATH,
  CANONICAL_SITE_ORIGIN,
  EAGER_DEFAULT_JS_GZIP_BUDGET_BYTES,
  MAIN_ENTRY_GZIP_BUDGET_BYTES,
  SITE_ORIGIN,
  VARIANT_OUTPUT_DIR,
} from "./site-config.mjs";
import { routeShellPath } from "./route-shell-path.mjs";
import {
  buildLlmsTxt,
  escapeXml,
  listFiles,
  measureDefaultRouteJsGzip,
  schemaOutputPath,
} from "./static-contracts.mjs";
import { VARIANT_FILE_RE } from "./visual-variants-plugin.mjs";

const { values } = parseArgs({
  options: {
    dir: { type: "string" },
    "require-r": { type: "boolean", default: false },
    "require-visualizer": { type: "boolean", default: false },
    "allow-legacy-release-timeline": { type: "boolean", default: false },
  },
});
const siteDir = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const outputDir = values.dir
  ? path.resolve(values.dir)
  : path.resolve(siteDir, "../../site");
const repoRoot = path.resolve(siteDir, "../..");
const publicSchemasDir = path.join(siteDir, "public/schemas");
const specSchemasDir = path.join(repoRoot, "packages/design-data-spec/schemas");
const variantDir = path.join(repoRoot, "sdk/wasm-visual/variants");
const markdownDir = path.join(repoRoot, "docs/markdown");
const generatedPublicDir = path.join(siteDir, "generated/public");

function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

for (const required of [
  "index.html",
  "404.html",
  ".nojekyll",
  "favicon.svg",
  "favicon.ico",
  "adobe_logo.svg",
  "og-default.png",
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
    SITE_ORIGIN,
    `unexpected route origin: ${record.url}`,
  );
  const routeFile = routeShellPath(record.url, outputDir);
  assert.ok(existsSync(routeFile), `missing route shell for ${record.url}`);
  const isLegacyReleaseTimeline =
    url.pathname === `${CANONICAL_BASE_PATH}/release-timeline/`;
  if (!values["allow-legacy-release-timeline"] || !isLegacyReleaseTimeline) {
    const html = readFileSync(routeFile, "utf8");
    const canonicalTag = `<link rel="canonical" href="${escapeXml(record.url)}" />`;
    assert.ok(
      html.includes(canonicalTag),
      `route shell needs the canonical URL ${record.url}`,
    );
    for (const tag of [
      `<meta property="og:url" content="${escapeXml(record.url)}" />`,
      `<meta name="twitter:card" content="summary_large_image" />`,
    ]) {
      assert.ok(
        html.includes(tag),
        `route shell for ${record.url} needs ${tag}`,
      );
    }
    const image = html.match(
      /<meta property="og:image" content="([^"]+)" \/>/,
    )?.[1];
    assert.ok(image, `route shell for ${record.url} needs og:image`);
    assert.ok(
      image.startsWith(`${CANONICAL_SITE_ORIGIN}/`),
      `og:image for ${record.url} must be under ${CANONICAL_SITE_ORIGIN}: ${image}`,
    );
    const imageFile = path.join(
      outputDir,
      image.slice(CANONICAL_SITE_ORIGIN.length + 1),
    );
    assert.ok(
      existsSync(imageFile),
      `og:image for ${record.url} is missing: ${image}`,
    );
    const png = readFileSync(imageFile);
    assert.ok(png.length < 1_000_000, `og:image ${image} must be under 1 MB`);
    assert.equal(
      `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`,
      "1200x630",
      `og:image ${image} must be 1200x630`,
    );
  }
  assert.ok(
    sitemapUrls.has(escapeXml(record.url)),
    `sitemap is missing ${record.url}`,
  );
  routeShellCount++;
}
// A spec chapter with a header drawing shares it with its own social card.
for (const file of readdirSync(path.join(siteDir, "app/drawings/spec")).filter(
  (name) => name.endsWith(".svg"),
)) {
  const slug = file.replace(/\.svg$/, "");
  const html = readFileSync(
    routeShellPath(`${CANONICAL_SITE_ORIGIN}/spec/${slug}/`, outputDir),
    "utf8",
  );
  assert.ok(
    html.includes(
      `<meta property="og:image" content="${CANONICAL_SITE_ORIGIN}/og/spec/${slug}.png" />`,
    ),
    `spec/${slug} route shell must use its own social card`,
  );
}
assert.match(sitemap, /<urlset\b/, "sitemap.xml needs a urlset");
assert.equal(
  sitemapUrls.size,
  new Set(searchFeed.records.map((record) => record.url)).size,
  "sitemap URL count must match curated search routes",
);
assert.equal(
  readFileSync(path.join(outputDir, "llms.txt"), "utf8"),
  buildLlmsTxt(searchFeed.records),
  "llms.txt must match the generated route catalog",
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
  const destination = schemaOutputPath(schema.$id, outputDir, source);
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
    existsSync(path.join(outputDir, VARIANT_OUTPUT_DIR, relative)),
    `missing built visual variant ${VARIANT_OUTPUT_DIR}/${relative}`,
  );
}

const jsBudget = measureDefaultRouteJsGzip(outputDir);
assert.ok(
  jsBudget.entryBytes <= MAIN_ENTRY_GZIP_BUDGET_BYTES,
  `main entry gzip size ${jsBudget.entryBytes} B exceeds budget ${MAIN_ENTRY_GZIP_BUDGET_BYTES} B`,
);
assert.ok(
  jsBudget.eagerTotalBytes <= EAGER_DEFAULT_JS_GZIP_BUDGET_BYTES,
  `eager default-route JS gzip size ${jsBudget.eagerTotalBytes} B exceeds budget ${EAGER_DEFAULT_JS_GZIP_BUDGET_BYTES} B`,
);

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
  `Verified ${routeShellCount} route shells, ${legacySchemas.length} legacy schemas, ${specSchemas.length} specification schemas, ${markdownFiles.length} markdown files, ${compiledVariants.length} visual variants, ${builtHtmlAndJs.length} HTML/JS files, and default-route JS (${jsBudget.entryBytes} B entry / ${jsBudget.eagerTotalBytes} B eager gzip).`,
);
