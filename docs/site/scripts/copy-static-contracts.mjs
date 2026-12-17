// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import {
  CANONICAL_BASE_PATH,
  CANONICAL_SITE_ORIGIN,
} from "./hub-search-feed.mjs";

const { values } = parseArgs({
  options: { dir: { type: "string", default: "dist-app" } },
});
const siteDir = process.cwd();
const outputDir = path.resolve(siteDir, values.dir);
const repoRoot = path.resolve(siteDir, "../..");
const publicDir = path.join(siteDir, "public");
const publicSchemasDir = path.join(publicDir, "schemas");
const specSchemasDir = path.join(repoRoot, "packages/design-data-spec/schemas");
const markdownDir = path.join(repoRoot, "docs/markdown");
const generatedPublicDir = path.join(siteDir, "generated/public");
const canonicalOrigin = new URL(CANONICAL_SITE_ORIGIN).origin;

function listFiles(directory) {
  assert.ok(
    existsSync(directory),
    `required source directory is missing: ${directory}`,
  );
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? listFiles(file) : [file];
  });
}

function copyFile(source, destination) {
  assert.ok(existsSync(source), `required source file is missing: ${source}`);
  mkdirSync(path.dirname(destination), { recursive: true });
  copyFileSync(source, destination);
}

function schemaDestination(schema, sourceFile) {
  assert.equal(
    typeof schema.$id,
    "string",
    `schema needs a string $id: ${sourceFile}`,
  );
  const url = new URL(schema.$id);
  assert.equal(
    url.origin,
    canonicalOrigin,
    `unexpected schema origin: ${schema.$id}`,
  );
  assert.equal(
    url.search,
    "",
    `schema $id must not have a query: ${schema.$id}`,
  );
  assert.equal(url.hash, "", `schema $id must not have a hash: ${schema.$id}`);
  const basePath = `${CANONICAL_BASE_PATH}/schemas/`;
  assert.ok(
    url.pathname.startsWith(basePath),
    `schema $id is outside ${basePath}: ${schema.$id}`,
  );
  const segments = url.pathname
    .slice(basePath.length)
    .split("/")
    .filter(Boolean)
    .map(decodeURIComponent);
  assert.ok(segments.length > 0, `schema $id has no file path: ${schema.$id}`);
  assert.equal(
    segments.some(
      (segment) => segment === "." || segment === ".." || /[/\\]/.test(segment),
    ),
    false,
    `unsafe schema $id path: ${schema.$id}`,
  );
  const destination = path.resolve(outputDir, "schemas", ...segments);
  const schemaOutputDir = path.resolve(outputDir, "schemas");
  assert.ok(
    destination.startsWith(`${schemaOutputDir}${path.sep}`),
    `schema $id escapes the output directory: ${schema.$id}`,
  );
  return destination;
}

function escapeXml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

for (const file of [
  "404.html",
  ".nojekyll",
  "favicon.svg",
  "adobe_logo.svg",
  "llms.txt",
]) {
  copyFile(path.join(publicDir, file), path.join(outputDir, file));
}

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
  const destination = schemaDestination(schema, source);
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
    canonicalOrigin,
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
