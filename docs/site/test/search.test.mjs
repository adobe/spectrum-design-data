// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { formatLocation } from "../app/router.ts";
import {
  isInModalSearchDoc,
  lookupTokenTerm,
  matchingComponentsForTerm,
  matchingTokensForTerm,
  optionKeyFromTitle,
  searchDetailKind,
  termCategoryLabel,
  tokenLocationForMatch,
} from "../app/search/preview.ts";
import { indexDocs, rank, rankFuzzy } from "../app/search/rank.ts";
import { resolveCanonicalPath } from "../scripts/hub-search-feed.mjs";

const tokens = [
  ...JSON.parse(readFileSync("generated/tokens.json", "utf8")),
  ...JSON.parse(readFileSync("generated/tokens-deprecated.json", "utf8")),
];
const data = JSON.parse(readFileSync("generated/search.json", "utf8"));
const components = JSON.parse(
  readFileSync("generated/components.json", "utf8"),
);
const tokenTerms = JSON.parse(
  readFileSync("generated/token-terms.json", "utf8"),
);
// The AI setup page docs are built in the browser; this stands in for the .mcp.json step.
const page = [
  {
    kind: "page",
    title: "AI setup › Claude Code",
    detail: ".mcp.json in the project root",
    to: { scene: "ai", client: "claude-code" },
  },
  {
    kind: "page",
    title: "Typography",
    detail: "Tokens, typography gallery",
    keys: "font size heading body type scale",
    to: { scene: "tokens", view: "type" },
  },
  {
    kind: "page",
    title: "packages/tokens",
    detail: "Spectrum design tokens",
    keys: "package",
    packagePath: "packages/tokens",
    to: { scene: "ai" },
  },
];
const docs = indexDocs([...page, ...data], tokens);
const top = (query) => rank(query, docs)[0];

test("every spelling of a color puts the palette token first", () => {
  for (const query of ["#274DEA", "274dea", "rgb(39, 77, 234)"])
    assert.equal(top(query).title, "blue-1000", query);
});

test("a component name puts the component first", () =>
  assert.deepEqual(
    [top("slider").kind, top("slider").title],
    ["component", "Slider"],
  ));

test("words find a relationship context", () => {
  assert.ok(
    rank("spacing icon label", docs).some(
      (d) =>
        d.kind === "context" && d.title === "Button › Spacing (icon to label)",
    ),
  );
});

test("a setup file name finds its step", () =>
  assert.equal(top("mcp.json").to.scene, "ai"));

test("private token search docs carry includePrivate so the Tokens index shows them", () => {
  const blue800 = docs.find(
    (d) => d.kind === "token" && d.title === "blue-800",
  );
  assert.deepEqual(blue800?.to, {
    scene: "tokens",
    token: "blue-800",
    filter: { includePrivate: true },
  });
});

test("rankFuzzy recovers single-character typos when exact ranking returns zero hits", () => {
  assert.equal(rank("slidr", docs).length, 0);
  const fuzzy = rankFuzzy("slidr", docs);
  assert.ok(fuzzy.some((d) => d.kind === "component" && d.title === "Slider"));

  assert.equal(rank("buton", docs).length, 0);
  assert.ok(
    rankFuzzy("buton", docs).some(
      (d) => d.kind === "component" && d.title === "Button",
    ),
  );
});

test("every search result opens a location that survives the canonical URL", () => {
  for (const doc of docs) {
    const url = new URL(formatLocation(doc.to), "https://example.test");
    assert.deepEqual(
      resolveCanonicalPath(url.pathname, url.hash, url.search),
      doc.to,
      doc.title,
    );
  }
});

test("ranking over every doc stays responsive", () => {
  // Warm up JIT before timing so a single cold compile or GC pause does not skew the sample.
  rank("button", docs);
  const queries = ["b", "bu", "but", "butt", "butto", "button"];
  const samples = queries.map((query) => {
    const started = performance.now();
    rank(query, docs);
    return performance.now() - started;
  });
  samples.sort((a, b) => a - b);
  const medianMs = samples[Math.floor(samples.length / 2)];
  const budgetMs = process.env.CI ? 50 : 16;
  assert.ok(
    medianMs < budgetMs,
    `median rank time ${medianMs.toFixed(1)} ms exceeded ${budgetMs} ms budget`,
  );
});

test("TP-5: fixed token kinds, synonyms, and typography page rank cleanly in global search", () => {
  assert.equal(top("font-size-100").detail, "typography · typography");
  assert.equal(top("drop-shadow-elevated").detail, "alias · shadow");
  assert.deepEqual(top("typography").to, { scene: "tokens", view: "type" });
  assert.ok(
    rank("error text", docs).some(
      (d) => d.title === "negative-content-color-default",
    ),
  );
});

test("O-04/O-11: isInModalSearchDoc classifies term, guideline, option, and package hits only", () => {
  const byKind = (kind) => docs.find((d) => d.kind === kind);
  const pkgDoc = docs.find((d) => d.packagePath === "packages/tokens");
  const sheetPageDoc = docs.find((d) => d.kind === "page" && !d.packagePath);

  assert.equal(isInModalSearchDoc(byKind("term")), true);
  assert.equal(searchDetailKind(byKind("term")), "term");
  assert.equal(isInModalSearchDoc(byKind("guideline")), true);
  assert.equal(searchDetailKind(byKind("guideline")), "guideline");
  assert.equal(isInModalSearchDoc(byKind("option")), true);
  assert.equal(searchDetailKind(byKind("option")), "option");
  assert.equal(isInModalSearchDoc(pkgDoc), true);
  assert.equal(searchDetailKind(pkgDoc), "package");

  for (const directKind of ["component", "token", "part", "context"]) {
    assert.equal(isInModalSearchDoc(byKind(directKind)), false, directKind);
    assert.equal(searchDetailKind(byKind(directKind)), null, directKind);
  }
  assert.equal(isInModalSearchDoc(sheetPageDoc), false);
  assert.equal(searchDetailKind(sheetPageDoc), null);
});

test("O-04: matchingComponentsForTerm matches live components and returns 0 for pill", () => {
  assert.deepEqual(matchingComponentsForTerm("pill", components), []);
  assert.deepEqual(matchingComponentsForTerm("   ", components), []);

  const sliderMatches = matchingComponentsForTerm("slider", components);
  assert.ok(sliderMatches.some((c) => c.name === "slider"));
  assert.ok(sliderMatches.some((c) => c.name === "color-slider"));
  assert.ok(sliderMatches.every((c) => !c.lifecycle?.deprecatedIn));

  const startMatches = matchingComponentsForTerm("start", components);
  assert.ok(startMatches.length > 0);
  assert.ok(startMatches.every((c) => !c.lifecycle?.deprecatedIn));
});

test("O-04: matchingTokensForTerm finds live tokens by term slug and puts prefix matches first", () => {
  const accentTokens = matchingTokensForTerm("accent", tokens);
  assert.ok(accentTokens.length > 10);
  assert.ok(accentTokens.every((t) => !t.deprecated));
  assert.ok(
    accentTokens.some((t) => t.name === "accent-background-color-default"),
  );

  const spacingTokens = matchingTokensForTerm("spacing", tokens);
  assert.ok(spacingTokens.length > 10);
  assert.ok(spacingTokens[0].name.startsWith("spacing-"));

  const iconTokens = matchingTokensForTerm("Workflow Icon", tokens);
  assert.ok(iconTokens.length > 0);
  assert.ok(iconTokens.every((t) => t.name.includes("workflow-icon")));

  assert.deepEqual(matchingTokensForTerm("pill", tokens), []);
});

test("O-04/O-11: glossary lookup, option key extraction, and private token locations", () => {
  const accentDoc = data.find((d) => d.kind === "term" && d.title === "Accent");
  const accentTerm = lookupTokenTerm(accentDoc, tokenTerms);
  assert.equal(accentTerm?.source, "registry/color-roles.json");
  assert.equal(termCategoryLabel(accentDoc, accentTerm), "Role");

  const bodyAnatomyDoc = data.find(
    (d) =>
      d.kind === "term" &&
      d.title === "Body" &&
      d.keys?.includes("anatomy-terms"),
  );
  const bodyTerm = lookupTokenTerm(bodyAnatomyDoc, tokenTerms);
  assert.equal(bodyTerm, null);
  assert.equal(termCategoryLabel(bodyAnatomyDoc, bodyTerm), "Anatomy terms");

  assert.equal(optionKeyFromTitle("Accordion › isQuiet"), "isQuiet");
  assert.deepEqual(
    tokenLocationForMatch({ name: "blue-1000", private: true }),
    {
      scene: "tokens",
      token: "blue-1000",
      filter: { includePrivate: true },
    },
  );
  assert.deepEqual(
    tokenLocationForMatch({
      name: "accent-background-color-default",
      private: false,
    }),
    {
      scene: "tokens",
      token: "accent-background-color-default",
    },
  );
});
