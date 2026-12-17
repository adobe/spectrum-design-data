// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
  createPreviewServer,
  normalizeBasePath,
} from "../scripts/preview-site.mjs";

async function withPreviewServer(files, run) {
  const dir = mkdtempSync(path.join(tmpdir(), "sdd-preview-test-"));
  for (const [relativePath, content] of Object.entries(files)) {
    const fullPath = path.join(dir, relativePath);
    mkdirSync(path.dirname(fullPath), { recursive: true });
    writeFileSync(fullPath, content, "utf8");
  }
  const server = createPreviewServer({ dir });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const origin = `http://127.0.0.1:${port}`;
  try {
    await run({ origin, dir });
  } finally {
    await new Promise((resolve) => server.close(resolve));
    rmSync(dir, { recursive: true, force: true });
  }
}

test("normalizeBasePath guarantees leading and trailing slashes", () => {
  assert.equal(
    normalizeBasePath("spectrum-design-data"),
    "/spectrum-design-data/",
  );
  assert.equal(
    normalizeBasePath("/spectrum-design-data/"),
    "/spectrum-design-data/",
  );
  assert.equal(normalizeBasePath("/"), "/");
});

test("preview server redirects root, serves static routes, and falls back to 404.html", async () => {
  await withPreviewServer(
    {
      "index.html": "<!doctype html><title>Home</title>",
      "404.html": "<!doctype html><title>Fallback 404</title>",
      "tokens/index.html": "<!doctype html><title>Tokens</title>",
      "schemas/alias.json": '{"$id":"https://example.test/alias.json"}',
    },
    async ({ origin }) => {
      const rootRedirect = await fetch(`${origin}/`, { redirect: "manual" });
      assert.equal(rootRedirect.status, 308);
      assert.equal(
        rootRedirect.headers.get("location"),
        "/spectrum-design-data/",
      );

      const baseRedirect = await fetch(`${origin}/spectrum-design-data`, {
        redirect: "manual",
      });
      assert.equal(baseRedirect.status, 308);
      assert.equal(
        baseRedirect.headers.get("location"),
        "/spectrum-design-data/",
      );

      const home = await fetch(`${origin}/spectrum-design-data/`);
      assert.equal(home.status, 200);
      assert.match(home.headers.get("content-type") ?? "", /text\/html/);
      assert.match(await home.text(), /<title>Home<\/title>/);

      const schema = await fetch(
        `${origin}/spectrum-design-data/schemas/alias.json`,
      );
      assert.equal(schema.status, 200);
      assert.match(
        schema.headers.get("content-type") ?? "",
        /application\/json/,
      );

      const unlistedToken = await fetch(
        `${origin}/spectrum-design-data/tokens/blue-1000/`,
      );
      assert.equal(unlistedToken.status, 404);
      assert.match(await unlistedToken.text(), /Fallback 404/);

      const head = await fetch(`${origin}/spectrum-design-data/tokens/`, {
        method: "HEAD",
      });
      assert.equal(head.status, 200);
      assert.equal(await head.text(), "");

      const traversal = await fetch(
        `${origin}/spectrum-design-data/tokens/..%2f..%2fpackage.json`,
      );
      assert.equal(traversal.status, 403);
    },
  );
});
