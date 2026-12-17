// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import {
  buildHubSearchFeeds,
  CANONICAL_BASE_PATH,
  CANONICAL_SITE_ORIGIN,
  resolveCanonicalPath,
} from "../scripts/hub-search-feed.mjs";

const provenance = {
  commit: "abcdef0123456789",
  committedAt: "2026-12-17T00:00:00.000Z",
};

const docs = {
  "guides.json": [
    {
      slug: "using-design-data",
      title: "Using Design Data",
      kind: "Concepts",
      description: "Read the guide.",
      headings: [{ text: "Start here" }],
      html: "<p>Guide content.</p>",
    },
  ],
  "spec.json": {
    version: "1.0.0-draft",
    overview: { headings: [] },
    groups: [
      {
        title: "Platforms",
        chapters: [
          {
            slug: "manifest",
            title: "Manifest",
            summary: "Platform manifest rules.",
            headings: [{ text: "Owned records" }],
            rules: ["MANIFEST-008"],
          },
        ],
      },
    ],
    rules: [
      {
        id: "MANIFEST-008",
        name: "manifest-owned-record-id-is-new",
        severity: "error",
        category: "manifest",
        assert: "A manifest-owned record ID must be new.",
        chapter: "manifest",
      },
    ],
    schemas: [],
  },
  "vocabulary.json": [
    {
      file: "sizes",
      description: "Component sizes.",
      values: [{ id: "m", label: "Medium", aliases: ["medium"] }],
    },
  ],
  "releases.json": { releases: [] },
  "packages.json": [],
};

function buildFeeds() {
  return buildHubSearchFeeds({
    components: [
      {
        name: "button",
        displayName: "Button",
        description: "<p>Button component.</p>",
        category: "actions",
        options: { size: { type: "string", values: [{ value: "m" }] } },
        states: ["disabled"],
        anatomy: [{ name: "container", description: "Button root." }],
      },
      {
        name: "old-button",
        displayName: "Old button",
        description: "Archived component.",
        category: "actions",
        options: {},
        states: [],
        anatomy: [],
        lifecycle: { deprecatedIn: "1.0.0" },
      },
    ],
    liveTokens: [
      {
        name: "accent-background-color-hover",
        tier: "alias",
        kind: "color",
        job: "color",
        modes: { light: { value: "rgba(39, 77, 234, 1)", hex: "#274DEA" } },
      },
      {
        name: "old-color",
        deprecated: { replacedBy: "accent-background-color-hover" },
        tier: "alias",
        kind: "color",
        job: "color",
        modes: {},
      },
    ],
    usage: {
      "accent-background-color-hover": {
        usedBy: [{ component: "button" }],
      },
    },
    docs,
    aiMarkdown: "",
    provenance,
    tokensVersion: "15.9.1",
  });
}

test("search feeds follow the Hub record contract and exclude archived data", () => {
  const feeds = buildFeeds();
  const curated = feeds["search-hub.json"];
  const tokens = feeds["search-hub-tokens.json"];

  assert.equal(curated.schemaVersion, 1);
  assert.equal(curated.siteOrigin, CANONICAL_SITE_ORIGIN);
  assert.deepEqual(curated.snapshot, {
    commit: "abcdef0",
    committedAt: provenance.committedAt,
    tokensVersion: "15.9.1",
  });
  assert.equal(curated.count, curated.records.length);
  assert.equal(tokens.count, tokens.records.length);

  const records = [...curated.records, ...tokens.records];
  const paths = new Set();
  const objectIds = new Set();
  for (const [index, record] of records.entries()) {
    const sitePath = record.url.slice(CANONICAL_SITE_ORIGIN.length);
    assert.ok(record.url.startsWith(`${CANONICAL_SITE_ORIGIN}/`));
    assert.equal(record.objectID, `sdd:${sitePath}`);
    assert.equal(record.path, `${CANONICAL_BASE_PATH}${sitePath}`);
    assert.equal(paths.has(record.path), false);
    assert.equal(objectIds.has(record.objectID), false);
    paths.add(record.path);
    objectIds.add(record.objectID);
    assert.ok(record.title.length > 0 && record.title.length <= 80);
    assert.ok(record.content.length > 0 && record.content.length <= 8000);
    assert.equal(record.content.includes("#studio"), false);
    assert.equal(/<\/?[a-z][^>]*>/i.test(record.content), false);
    assert.ok(Number.isInteger(record.lastModified));
    assert.equal(
      record.lastModified,
      Math.floor(Date.parse(provenance.committedAt) / 1000),
    );
    if (index < curated.count)
      assert.equal(record.level === 2 || record.level === 3, true);
  }

  assert.ok(
    curated.records.some(
      (record) => record.objectID === "sdd:/spec/rules/MANIFEST-008/",
    ),
  );
  assert.equal(
    curated.records.some(
      (record) => record.objectID === "sdd:/components/old-button/",
    ),
    false,
  );
  assert.deepEqual(
    tokens.records.map((record) => record.objectID),
    ["sdd:/tokens/accent-background-color-hover/"],
  );
});

test("canonical rule routes accept SPEC and MANIFEST identifiers", () => {
  assert.deepEqual(
    resolveCanonicalPath("/spectrum-design-data/spec/rules/manifest-008/"),
    { scene: "spec", view: "rules", rule: "MANIFEST-008" },
  );
  assert.deepEqual(
    resolveCanonicalPath("/spectrum-design-data/spec/rules/SPEC-014/"),
    { scene: "spec", view: "rules", rule: "SPEC-014" },
  );
  assert.equal(
    resolveCanonicalPath("/spectrum-design-data/not-a-route/"),
    null,
  );
});

const notFoundHtml = readFileSync(
  new URL("../public/404.html", import.meta.url),
  "utf8",
);
const redirectMatch = /<script>([\s\S]*?)<\/script>/.exec(notFoundHtml);
assert.ok(redirectMatch, "404.html contains its fallback script");
const redirectScript = new vm.Script(redirectMatch[1], {
  filename: "docs/site/public/404.html",
});

function runNotFoundRedirect(pathname, search = "", hash = "") {
  let destination = null;
  const context = vm.createContext({
    URL,
    URLSearchParams,
    encodeURIComponent,
    window: {
      location: {
        pathname,
        search,
        hash,
        origin: "https://example.test",
        replace(value) {
          destination = value;
        },
      },
    },
  });
  redirectScript.runInContext(context);
  return destination;
}

test("404 restores unlisted token and registry routes through the URL", () => {
  const tokenUrl = runNotFoundRedirect(
    "/spectrum-design-data/tokens/blue-1000/",
    "?q=blue",
  );
  assert.ok(tokenUrl);
  const restoredToken = new URL(tokenUrl, "https://example.test");
  assert.equal(restoredToken.pathname, "/spectrum-design-data/");
  assert.equal(
    restoredToken.searchParams.get("__p"),
    "/spectrum-design-data/tokens/blue-1000/?q=blue",
  );

  const registryUrl = runNotFoundRedirect(
    "/spectrum-design-data/registry/sizes/xl/",
  );
  assert.ok(registryUrl);
  assert.equal(
    new URL(registryUrl, "https://example.test").searchParams.get("__p"),
    "/spectrum-design-data/registry/sizes/xl/",
  );
});

test("404 sends moved Eleventy URLs to their new pages", () => {
  const cases = {
    "/spectrum-design-data/tokens/button/":
      "/spectrum-design-data/components/button/",
    "/spectrum-design-data/tokens/color-palette/":
      "/spectrum-design-data/tokens/?tier=palette",
    "/spectrum-design-data/tokens/layout-component/":
      "/spectrum-design-data/tokens/?tier=component&kind=dimension",
    "/spectrum-design-data/articles/": "/spectrum-design-data/guides/",
    "/spectrum-design-data/tools/": "/spectrum-design-data/guides/",
    "/spectrum-design-data/components/single-calendar/":
      "/spectrum-design-data/components/calendar/",
    "/spectrum-design-data/components/tray/":
      "/spectrum-design-data/components/",
  };
  for (const [from, to] of Object.entries(cases)) {
    assert.equal(runNotFoundRedirect(from), to, from);
  }
  assert.equal(
    runNotFoundRedirect("/spectrum-design-data/tokens/button/", "?foo=bar"),
    "/spectrum-design-data/components/button/?foo=bar",
  );
});

test("404 resolves legacy token-file hashes before the file name", () => {
  const redirect = runNotFoundRedirect(
    "/spectrum-design-data/tokens/color-aliases/",
    "",
    "#accent-color-900",
  );
  assert.ok(redirect);
  assert.equal(
    new URL(redirect, "https://example.test").searchParams.get("__p"),
    "/spectrum-design-data/tokens/accent-color-900/",
  );
  assert.equal(
    notFoundHtml.includes('href="/spectrum-design-data/favicon.svg"'),
    true,
  );
  assert.equal(
    notFoundHtml.includes(
      'href="/spectrum-design-data/">Go to Spectrum Design Data',
    ),
    true,
  );
});

test("404 leaves unrelated routes on the not-found page", () => {
  assert.equal(runNotFoundRedirect("/spectrum-design-data/not-a-route/"), null);
  assert.equal(runNotFoundRedirect("/spectrum-design-data/tokens/"), null);
});

test("canonical route resolution preserves query state and article identity", () => {
  assert.deepEqual(
    resolveCanonicalPath(
      "/spectrum-design-data/components/button/",
      "",
      "?q=outline&size=l&o.variant=secondary&scheme=dark",
    ),
    {
      scene: "component",
      component: "button",
      query: "outline",
      draw: { size: "l", options: { variant: "secondary" } },
      colorScheme: "dark",
    },
  );
  assert.deepEqual(
    resolveCanonicalPath("/spectrum-design-data/articles/using-design-data/"),
    {
      scene: "guides",
      collection: "articles",
      guide: "using-design-data",
    },
  );
  assert.deepEqual(
    resolveCanonicalPath("/spectrum-design-data/guides/scenario-a/"),
    { scene: "guides", guide: "scenario-a" },
  );
});

test("legacy token file URLs resolve the hash token before the file slug", () => {
  assert.deepEqual(
    resolveCanonicalPath(
      "/spectrum-design-data/tokens/color-aliases/",
      "#accent-color-900",
    ),
    { scene: "tokens", token: "accent-color-900" },
  );
  assert.deepEqual(
    resolveCanonicalPath("/spectrum-design-data/tokens/ramps/"),
    { scene: "tokens", view: "ramps" },
  );
});

test("feed titles truncate without leaving a trailing separator", () => {
  const longTitle = `${"a".repeat(77)} › trailing`;
  const feeds = buildHubSearchFeeds({
    components: [],
    liveTokens: [],
    usage: {},
    docs: {
      ...docs,
      "guides.json": [
        {
          slug: "long-title",
          title: longTitle,
          kind: "Concepts",
          description: "Long title guide.",
          headings: [],
          html: "<p>Guide body.</p>",
        },
      ],
    },
    aiMarkdown: "",
    provenance,
    tokensVersion: "15.9.1",
  });
  const guide = feeds["search-hub.json"].records.find(
    (record) => record.objectID === "sdd:/articles/long-title/",
  );

  assert.equal(guide.title, "a".repeat(77));
});
