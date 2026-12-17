// Copyright 2026 Adobe. All rights reserved.
// Shared helpers for static site contract emission and verification.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import {
  CANONICAL_BASE_PATH,
  CANONICAL_SITE_ORIGIN,
  MACHINE_READABLE_LLMS_RESOURCES,
  SITE_BASE_PATH,
  SITE_ORIGIN,
  TOP_LEVEL_LLMS_ROUTES,
  UNLISTED_FALLBACK_SECTIONS,
} from "./site-config.mjs";

const FALLBACK_SECTIONS = new Set(UNLISTED_FALLBACK_SECTIONS);
const SLUG_SEGMENT = /^[a-z0-9][a-z0-9-]*$/;

export function listFiles(directory) {
  assert.ok(
    existsSync(directory),
    `required directory is missing: ${directory}`,
  );
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? listFiles(file) : [file];
  });
}

export function escapeXml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export function schemaOutputPath(id, outputDir, sourceFile = id) {
  assert.equal(
    typeof id,
    "string",
    `schema needs a string $id: ${sourceFile}`,
  );
  const url = new URL(id);
  assert.equal(url.origin, SITE_ORIGIN, `unexpected schema origin: ${id}`);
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
  assert.ok(segments.length > 0, `schema $id has no file path: ${id}`);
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

export function isUnlistedFallbackRoute(
  urlOrPathname,
  basePath = SITE_BASE_PATH,
) {
  const pathname = urlOrPathname.startsWith("/")
    ? urlOrPathname
    : new URL(urlOrPathname).pathname;
  const normalizedBase = basePath.endsWith("/") ? basePath : `${basePath}/`;
  if (!pathname.startsWith(normalizedBase)) return false;
  const segments = pathname
    .slice(normalizedBase.length)
    .split("/")
    .filter(Boolean);
  return (
    FALLBACK_SECTIONS.has(segments[0]) &&
    segments.length >= 2 &&
    segments.every((segment) => SLUG_SEGMENT.test(segment))
  );
}

export function buildLlmsTxt(records = []) {
  const recordUrls = new Set(records.map((record) => record.url));
  const referenceLinks = TOP_LEVEL_LLMS_ROUTES.map(({ label, path: route }) => {
    const url = `${CANONICAL_SITE_ORIGIN}${route}`;
    if (recordUrls.size > 0) {
      assert.ok(
        recordUrls.has(url),
        `llms.txt top-level route missing from search-hub.json: ${url}`,
      );
    }
    return `- [${label}](${url})`;
  });
  const resourceLinks = MACHINE_READABLE_LLMS_RESOURCES.map(
    ({ label, path: route }) => `- [${label}](${CANONICAL_SITE_ORIGIN}${route})`,
  );

  return [
    "<!-- Copyright 2026 Adobe. All rights reserved. -->",
    "",
    "# Spectrum Design Data",
    "",
    "> Spectrum's machine-readable design tokens, component blueprints, shared registry, and Design Data Specification.",
    "",
    "The site is built from the current `adobe/spectrum-design-data` repository. Its provenance page shows the commit used for each build.",
    "",
    "## Reference",
    "",
    ...referenceLinks,
    "",
    "## Machine-readable resources",
    "",
    ...resourceLinks,
    "",
  ].join("\n");
}

function assetUrlToOutputPath(assetUrl, outputDir, basePath = SITE_BASE_PATH) {
  const normalizedBase = basePath.endsWith("/") ? basePath : `${basePath}/`;
  if (!assetUrl.startsWith(normalizedBase)) return null;
  const relative = assetUrl.slice(normalizedBase.length);
  const fullPath = path.resolve(outputDir, relative);
  const resolvedRoot = path.resolve(outputDir);
  if (!fullPath.startsWith(`${resolvedRoot}${path.sep}`)) return null;
  return fullPath;
}

export function measureDefaultRouteJsGzip(
  outputDir,
  basePath = SITE_BASE_PATH,
) {
  const html = readFileSync(path.join(outputDir, "index.html"), "utf8");
  const entryUrls = [
    ...html.matchAll(/<script\b[^>]*\btype="module"[^>]*\bsrc="([^"]+\.js)"/gi),
  ].map((match) => match[1]);
  const preloadUrls = [
    ...html.matchAll(
      /<link\b[^>]*\brel="modulepreload"[^>]*\bhref="([^"]+\.js)"/gi,
    ),
  ].map((match) => match[1]);

  assert.ok(entryUrls.length > 0, "index.html must reference a module entry");

  const entrySet = new Set(entryUrls);
  const uniqueUrls = [...new Set([...entryUrls, ...preloadUrls])];
  const files = uniqueUrls.map((url) => {
    const file = assetUrlToOutputPath(url, outputDir, basePath);
    assert.ok(
      file && existsSync(file),
      `missing eager JS asset referenced by index.html: ${url}`,
    );
    const bytes = gzipSync(readFileSync(file), { level: 9 }).length;
    return {
      url,
      relative: path.relative(outputDir, file),
      isEntry: entrySet.has(url),
      gzipBytes: bytes,
    };
  });

  const entryBytes = files
    .filter((file) => file.isEntry)
    .reduce((sum, file) => sum + file.gzipBytes, 0);
  const eagerTotalBytes = files.reduce((sum, file) => sum + file.gzipBytes, 0);

  return { entryBytes, eagerTotalBytes, files };
}
