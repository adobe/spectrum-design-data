// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseLegacyHash, parseLocation } from "../app/location.ts";
import { formatLocation } from "../app/router.ts";
import { resolveCanonicalPath } from "../scripts/hub-search-feed.mjs";

const locations = [
  { scene: "home" },
  { scene: "component" },
  { scene: "component", component: "button" },
  {
    scene: "component",
    component: "button",
    part: "label",
    draw: {
      size: "l",
      state: "hover",
      scale: "mobile",
      options: { variant: "accent", isPending: true },
    },
  },
  { scene: "component", component: "meter", draw: { options: { value: 60 } } },
  { scene: "component", query: "sli" },
  { scene: "component", archived: true },
  { scene: "component", component: "single-calendar", archived: true },
  { scene: "component", component: "accordion", guideline: 3 },
  { scene: "component", component: "button", section: "drawing" },
  { scene: "component", component: "button", section: "options" },
  { scene: "component", component: "button", section: "accessibility" },
  { scene: "component", component: "button", section: "guidelines" },
  {
    scene: "component",
    component: "button",
    part: "label",
    section: "options",
    draw: { size: "l" },
  },
  { scene: "tokens", token: "blue-1000" },
  {
    scene: "tokens",
    token: "component-height-100",
    view: "scale",
    filter: {
      query: "32px",
      job: "space",
      kind: "dimension",
      tier: "layout",
      component: "button",
      includePrivate: true,
      deprecated: true,
    },
  },
  { scene: "tokens", view: "ramps" },
  { scene: "tokens", view: "type" },
  { scene: "tokens", token: "accent-background-color-default", view: "graph" },
  { scene: "ai", client: "claude-code", install: "plugin" },
  { scene: "ai", client: "cursor", install: "skill" },
  { scene: "ai", install: "skill" },
  { scene: "vocab" },
  { scene: "vocab", file: "sizes" },
  { scene: "vocab", file: "sizes", term: "xl" },
  { scene: "platforms" },
  {
    scene: "platforms",
    view: "releases",
    release: "@adobe/spectrum-tokens@13.0.0",
  },
  { scene: "guides" },
  { scene: "guides", guide: "scenario-b" },
  {
    scene: "guides",
    collection: "articles",
    guide: "using-spectrum-in-a-shadcn-app",
  },
  { scene: "spec" },
  { scene: "spec", chapter: "cascade" },
  { scene: "spec", view: "rules", query: "alias" },
  {
    scene: "spec",
    view: "rules",
    query: "alias",
    severity: "error",
    chapter: "cascade",
  },
  { scene: "spec", view: "rules", rule: "SPEC-014" },
  { scene: "spec", view: "rules", rule: "MANIFEST-008" },
  { scene: "spec", view: "schemas" },
  { scene: "tokens", token: "blue-1000", colorScheme: "dark" },
];

for (const location of locations) {
  test(`round-trips ${JSON.stringify(location)}`, () => {
    const url = new URL(formatLocation(location), "https://example.test");
    assert.deepEqual(
      resolveCanonicalPath(url.pathname, url.hash, url.search),
      location,
    );
  });
}

test("legacy scene hashes become canonical path locations", () => {
  assert.deepEqual(
    parseLegacyHash("#scene=component&d=c%2Fbutton&scheme=dark"),
    { scene: "component", component: "button", colorScheme: "dark" },
  );
  assert.deepEqual(
    parseLocation(
      new URL(
        "https://example.test/spectrum-design-data/#scene=component&d=c%2Fbutton",
      ),
    ),
    { scene: "component", component: "button" },
  );
  assert.equal(parseLegacyHash("#blue-1000"), null);
});

test("legacy token file links prefer a valid token hash over the file slug", () => {
  assert.deepEqual(
    resolveCanonicalPath(
      "/spectrum-design-data/tokens/color-aliases/",
      "#accent-color-900",
    ),
    { scene: "tokens", token: "accent-color-900" },
  );
});

test("malformed and unknown paths fall back without inventing route fields", () => {
  assert.equal(
    resolveCanonicalPath("/spectrum-design-data/not-a-route/"),
    null,
  );
  assert.equal(
    resolveCanonicalPath("/spectrum-design-data/components/Bad%20Slug/"),
    null,
  );
  assert.deepEqual(
    resolveCanonicalPath("/spectrum-design-data/spec/rules/not-a-rule/"),
    { scene: "spec", view: "rules" },
  );
});

test("every Hub feed URL round-trips through the app router", () => {
  for (const file of ["search-hub.json", "search-hub-tokens.json"]) {
    const feed = JSON.parse(readFileSync(`generated/public/${file}`, "utf8"));
    for (const record of feed.records) {
      const url = new URL(record.url);
      const location = resolveCanonicalPath(url.pathname, url.hash, url.search);
      assert.ok(location, `${file} route resolves: ${url.pathname}`);
      assert.equal(
        formatLocation(location),
        `${url.pathname}${url.search}`,
        `${file} route serializes canonically: ${url.pathname}`,
      );
    }
  }

  const searchDocs = JSON.parse(readFileSync("generated/search.json", "utf8"));
  const article = searchDocs.find(
    (doc) =>
      doc.to?.scene === "guides" &&
      doc.to.guide === "using-spectrum-in-a-shadcn-app",
  );
  assert.deepEqual(article?.to, {
    scene: "guides",
    collection: "articles",
    guide: "using-spectrum-in-a-shadcn-app",
  });
  assert.equal(
    formatLocation(article.to),
    "/spectrum-design-data/articles/using-spectrum-in-a-shadcn-app/",
  );
});
