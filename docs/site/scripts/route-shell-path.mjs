// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import path from "node:path";
import {
  CANONICAL_BASE_PATH,
  CANONICAL_SITE_ORIGIN,
} from "./hub-search-feed.mjs";

const canonicalOrigin = new URL(CANONICAL_SITE_ORIGIN).origin;

export function routeShellPath(routeUrl, outputDir) {
  const url = new URL(routeUrl);
  assert.equal(
    url.origin,
    canonicalOrigin,
    `unexpected origin for ${routeUrl}`,
  );
  assert.equal(
    url.search,
    "",
    `search route must not have a query: ${routeUrl}`,
  );
  assert.equal(url.hash, "", `search route must not have a hash: ${routeUrl}`);

  const basePath = `${CANONICAL_BASE_PATH}/`;
  if (url.pathname === CANONICAL_BASE_PATH || url.pathname === basePath) {
    return path.join(outputDir, "index.html");
  }
  assert.ok(
    url.pathname.startsWith(basePath),
    `route is outside ${basePath}: ${routeUrl}`,
  );
  const segments = url.pathname
    .slice(basePath.length)
    .split("/")
    .filter(Boolean)
    .map(decodeURIComponent);
  assert.equal(
    segments.some(
      (segment) => segment === "." || segment === ".." || /[/\\]/.test(segment),
    ),
    false,
    `unsafe route path: ${routeUrl}`,
  );

  const resolvedOutput = path.resolve(outputDir);
  const destination = path.resolve(resolvedOutput, ...segments, "index.html");
  assert.ok(
    destination.startsWith(`${resolvedOutput}${path.sep}`),
    `route escapes the build directory: ${routeUrl}`,
  );
  return destination;
}
