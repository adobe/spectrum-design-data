// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import { test } from "node:test";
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
    { scene: "home", detail: "s/rules/MANIFEST-008" },
  );
  assert.deepEqual(
    resolveCanonicalPath("/spectrum-design-data/spec/rules/SPEC-014/"),
    { scene: "home", detail: "s/rules/SPEC-014" },
  );
  assert.equal(
    resolveCanonicalPath("/spectrum-design-data/not-a-route/"),
    null,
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
