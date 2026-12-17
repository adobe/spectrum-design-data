// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
  CANONICAL_SITE_ORIGIN,
  TOP_LEVEL_LLMS_ROUTES,
} from "../scripts/site-config.mjs";
import {
  buildLlmsTxt,
  isUnlistedFallbackRoute,
  measureDefaultRouteJsGzip,
  schemaOutputPath,
} from "../scripts/static-contracts.mjs";

test("isUnlistedFallbackRoute matches only unlisted token and registry slug routes", () => {
  assert.equal(
    isUnlistedFallbackRoute("/spectrum-design-data/tokens/blue-1000/"),
    true,
  );
  assert.equal(
    isUnlistedFallbackRoute("/spectrum-design-data/registry/sizes/xl/"),
    true,
  );
  assert.equal(isUnlistedFallbackRoute("/spectrum-design-data/tokens/"), false);
  assert.equal(
    isUnlistedFallbackRoute("/spectrum-design-data/components/not-a-page/"),
    false,
  );
  assert.equal(
    isUnlistedFallbackRoute(
      "https://opensource.adobe.com/spectrum-design-data/tokens/blue-1000/",
    ),
    true,
  );
});

test("schemaOutputPath resolves valid $id URLs and rejects traversal", () => {
  const outputDir = path.resolve("/tmp/sdd-schema-test");
  assert.equal(
    schemaOutputPath(
      `${CANONICAL_SITE_ORIGIN}/schemas/v0/manifest.schema.json`,
      outputDir,
    ),
    path.join(outputDir, "schemas", "v0", "manifest.schema.json"),
  );
  assert.throws(
    () =>
      schemaOutputPath(
        `${CANONICAL_SITE_ORIGIN}/schemas/%2e%2e/index.html`,
        outputDir,
      ),
    /outside/,
  );
  assert.throws(
    () =>
      schemaOutputPath(
        `${CANONICAL_SITE_ORIGIN}/schemas/v0/..%2f..%2findex.html`,
        outputDir,
      ),
    /unsafe schema \$id path/,
  );
});

test("buildLlmsTxt includes every top-level route and fails if a route is missing from feed records", () => {
  const records = TOP_LEVEL_LLMS_ROUTES.map(({ path: route }) => ({
    url: `${CANONICAL_SITE_ORIGIN}${route}`,
  }));
  const text = buildLlmsTxt(records);
  assert.match(text, /# Spectrum Design Data/);
  for (const { label, path: route } of TOP_LEVEL_LLMS_ROUTES) {
    assert.ok(text.includes(`- [${label}](${CANONICAL_SITE_ORIGIN}${route})`));
  }

  assert.throws(
    () => buildLlmsTxt(records.slice(1)),
    /top-level route missing from search-hub\.json/,
  );
});

test("measureDefaultRouteJsGzip sums module entry and modulepreload gzip sizes", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "sdd-budget-test-"));
  try {
    mkdirSync(path.join(dir, "assets"), { recursive: true });
    writeFileSync(
      path.join(dir, "assets/index.js"),
      "export const entry = 'hello world';\n",
    );
    writeFileSync(
      path.join(dir, "assets/vendor.js"),
      "export const vendor = 'shared runtime';\n",
    );
    writeFileSync(
      path.join(dir, "index.html"),
      [
        "<!doctype html>",
        '<link rel="modulepreload" href="/spectrum-design-data/assets/vendor.js" />',
        '<script type="module" src="/spectrum-design-data/assets/index.js"></script>',
      ].join("\n"),
    );
    const measured = measureDefaultRouteJsGzip(dir);
    assert.equal(measured.files.length, 2);
    assert.ok(measured.entryBytes > 0);
    assert.ok(measured.eagerTotalBytes > measured.entryBytes);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
