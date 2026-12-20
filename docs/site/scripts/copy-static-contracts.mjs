// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { SITE_BASE_PATH, SITE_ORIGIN } from "./site-config.mjs";
import {
  buildLlmsTxt,
  escapeXml,
  listFiles,
  schemaOutputPath,
} from "./static-contracts.mjs";

const { values } = parseArgs({
  options: { dir: { type: "string" } },
});
const siteDir = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const outputDir = values.dir
  ? path.resolve(values.dir)
  : path.resolve(siteDir, "../../site");
const repoRoot = path.resolve(siteDir, "../..");
const publicDir = path.join(siteDir, "public");
const publicSchemasDir = path.join(publicDir, "schemas");
const specSchemasDir = path.join(repoRoot, "packages/design-data-spec/schemas");
const markdownDir = path.join(repoRoot, "docs/markdown");
const generatedPublicDir = path.join(siteDir, "generated/public");

function copyFile(source, destination) {
  assert.ok(existsSync(source), `required source file is missing: ${source}`);
  mkdirSync(path.dirname(destination), { recursive: true });
  copyFileSync(source, destination);
}

for (const file of [
  "404.html",
  ".nojekyll",
  "favicon.svg",
  "favicon.ico",
  "adobe_logo.svg",
  "og-default.png",
]) {
  copyFile(path.join(publicDir, file), path.join(outputDir, file));
}

const fallback404 = readFileSync(path.join(outputDir, "404.html"), "utf8");
assert.ok(
  fallback404.includes(`const basePath = "${SITE_BASE_PATH}";`),
  `404.html basePath must match SITE_BASE_PATH (${SITE_BASE_PATH})`,
);

const legacySchemas = listFiles(publicSchemasDir).filter((file) =>
  file.endsWith(".json"),
);
for (const source of legacySchemas) {
  const relative = path.relative(publicSchemasDir, source);
  copyFile(source, path.join(outputDir, "schemas", relative));
}

const specSchemas = listFiles(specSchemasDir).filter((file) =>
  file.endsWith(".json"),
);
for (const source of specSchemas) {
  const schema = JSON.parse(readFileSync(source, "utf8"));
  const destination = schemaOutputPath(schema.$id, outputDir, source);
  const sourceBytes = readFileSync(source);
  if (existsSync(destination)) {
    assert.ok(
      sourceBytes.equals(readFileSync(destination)),
      `conflicting schema at ${path.relative(outputDir, destination)} from ${source}`,
    );
    continue;
  }
  mkdirSync(path.dirname(destination), { recursive: true });
  writeFileSync(destination, sourceBytes);
}

for (const file of ["search-hub.json", "search-hub-tokens.json"]) {
  copyFile(path.join(generatedPublicDir, file), path.join(outputDir, file));
}

const feed = JSON.parse(
  readFileSync(path.join(generatedPublicDir, "search-hub.json"), "utf8"),
);
const sitemapUrls = new Set();
for (const record of feed.records) {
  const url = new URL(record.url);
  assert.equal(
    url.origin,
    SITE_ORIGIN,
    `unexpected sitemap URL: ${record.url}`,
  );
  assert.equal(
    url.search,
    "",
    `sitemap URL must not have a query: ${record.url}`,
  );
  assert.equal(url.hash, "", `sitemap URL must not have a hash: ${record.url}`);
  sitemapUrls.add(url.href);
}
const sitemap = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...[...sitemapUrls]
    .sort()
    .map((url) => `  <url><loc>${escapeXml(url)}</loc></url>`),
  "</urlset>",
  "",
].join("\n");
writeFileSync(path.join(outputDir, "sitemap.xml"), sitemap);
writeFileSync(path.join(outputDir, "llms.txt"), buildLlmsTxt(feed.records));

const markdownFiles = listFiles(markdownDir).filter((file) =>
  file.endsWith(".md"),
);
for (const source of markdownFiles) {
  copyFile(
    source,
    path.join(outputDir, "md", path.relative(markdownDir, source)),
  );
}

console.log(
  `Copied ${legacySchemas.length} legacy schemas, ${specSchemas.length} specification schemas, and ${markdownFiles.length} markdown files; generated ${sitemapUrls.size} sitemap URLs.`,
);
