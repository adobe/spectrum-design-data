// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { routeShellPath } from "../scripts/route-shell-path.mjs";

const outputDir = path.resolve("dist-app");

test("maps the canonical base URL to the build index", () => {
  assert.equal(
    routeShellPath(
      "https://opensource.adobe.com/spectrum-design-data/",
      outputDir,
    ),
    path.join(outputDir, "index.html"),
  );
});

test("maps a canonical route to its static index shell", () => {
  assert.equal(
    routeShellPath(
      "https://opensource.adobe.com/spectrum-design-data/components/button/",
      outputDir,
    ),
    path.join(outputDir, "components", "button", "index.html"),
  );
});

test("rejects noncanonical origins, query state, and encoded separators", () => {
  assert.throws(
    () =>
      routeShellPath("https://example.com/spectrum-design-data/", outputDir),
    /unexpected origin/,
  );
  assert.throws(
    () =>
      routeShellPath(
        "https://opensource.adobe.com/spectrum-design-data/components/button/?size=m",
        outputDir,
      ),
    /must not have a query/,
  );
  assert.throws(
    () =>
      routeShellPath(
        "https://opensource.adobe.com/spectrum-design-data/components/button%2Fother/",
        outputDir,
      ),
    /unsafe route path/,
  );
});
