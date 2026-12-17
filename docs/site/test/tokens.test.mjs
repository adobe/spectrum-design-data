// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  contrastGrade,
  contrastRatio,
  nearestColors,
  parseColor,
  parseColorQuery,
} from "../app/utils/colorMath.ts";
import {
  decodeTokenName,
  explainToken,
  specimenKindOf,
} from "../app/utils/tokenExplain.ts";
import { buildTokenGraph, clampZoom } from "../app/utils/tokenGraphLayout.ts";
import {
  colorGallery,
  compactModeLabel,
  filterTokens,
  rampOf,
  siblingGroup,
  sizeGallery,
  typeGallery,
} from "../app/utils/tokens.ts";

const tokens = [
  ...JSON.parse(readFileSync("generated/tokens.json", "utf8")),
  ...JSON.parse(readFileSync("generated/tokens-deprecated.json", "utf8")),
];
const usage = JSON.parse(readFileSync("generated/usage.json", "utf8"));
const tokenTerms = JSON.parse(
  readFileSync("generated/token-terms.json", "utf8"),
);
const byName = new Map(tokens.map((t) => [t.name, t]));
const names = (filter) =>
  filterTokens(tokens, filter, usage).map((t) => t.name);

test("hex in any spelling and rgb find blue-1000", () => {
  for (const query of [
    "#274dea",
    "274DEA",
    "rgb(39, 77, 234)",
    "rgb(39,77,234)",
    "rgb(39 77 234)",
  ]) {
    assert.ok(names({ query }).includes("blue-1000"), query);
  }
});

test("all-digit hex and 3-digit shorthand find exact colors without -1000 or near-white false positives", () => {
  for (const query of [
    "000",
    "#000",
    "000000",
    "#000000",
    "rgb(0, 0, 0)",
    "rgb(0 0 0)",
  ]) {
    const hits = names({ query });
    assert.ok(
      hits.includes("static-black-text-color"),
      `${query} should match static-black-text-color`,
    );
    assert.ok(hits.includes("gray-1000"), `${query} should match gray-1000`);
    assert.ok(
      !hits.includes("accent-color-1000"),
      `${query} should not match accent-color-1000`,
    );
    assert.ok(
      !hits.includes("size-1000"),
      `${query} should not match size-1000`,
    );
  }

  for (const [query, expected] of [
    ["#111", "background-base-color"],
    ["111", "background-base-color"],
    ["#111111", "background-base-color"],
    ["#292929", "neutral-content-color-default"],
    ["292929", "neutral-content-color-default"],
  ]) {
    assert.ok(
      names({ query }).includes(expected),
      `${query} should match ${expected}`,
    );
  }

  const whiteHexHits = new Set(names({ query: "#ffffff", hidePrivate: true }));
  for (const query of ["fff", "#fff", "ffffff"]) {
    const hits = names({ query, hidePrivate: true });
    assert.deepEqual(
      new Set(hits),
      whiteHexHits,
      `${query} should match the exact same white tokens as #ffffff`,
    );
    assert.ok(
      !hits.includes("yellow-subtle-background-color-default"),
      `${query} should not match #FFF197 yellow`,
    );
  }
});

test("bare numbers match exact values or whole name segments, and explicit px excludes unitless values", () => {
  const hits16 = names({ query: "16", hidePrivate: true });
  assert.ok(hits16.includes("spacing-300"));
  assert.ok(!hits16.includes("accent-color-1600"));

  const hits100 = names({ query: "100", hidePrivate: true });
  assert.ok(hits100.includes("accent-color-100"));
  assert.ok(!hits100.includes("accent-color-1000"));
  assert.ok(!hits100.includes("accent-color-1100"));

  const hits0 = names({ query: "0", hidePrivate: true });
  assert.ok(hits0.includes("corner-radius-0"));
  assert.ok(hits0.includes("opacity-0"));
  assert.ok(!hits0.includes("spacing-100"));

  const hits0px = names({ query: "0px", hidePrivate: true });
  assert.ok(hits0px.includes("corner-radius-0"));
  assert.ok(!hits0px.includes("opacity-0"));
  assert.ok(!hits0px.includes("background-opacity-default"));
});

test("wireframe hex, descriptions, translucent rgba spellings, and closest-color queries work", () => {
  for (const query of ["#3D5EA5", "3d5ea5"]) {
    assert.ok(
      names({ query, hidePrivate: true }).includes(
        "accent-background-color-hover",
      ),
      query,
    );
  }

  for (const query of [
    "rgba(0, 0, 0, 0.2)",
    "rgba(0, 0, 0, .20)",
    "rgb(0 0 0 / 20%)",
    "#00000033",
  ]) {
    const hits = names({ query });
    assert.ok(hits.includes("drop-shadow-color-300"), query);
    assert.ok(hits.includes("transparent-static-black-350"), query);
  }

  assert.ok(
    names({ query: "child", hidePrivate: true }).includes(
      "accessory-gap-2x-large",
    ),
  );

  assert.deepEqual(parseColorQuery("000"), { r: 0, g: 0, b: 0, a: 1 });
  assert.deepEqual(parseColorQuery("ffffff"), { r: 255, g: 255, b: 255, a: 1 });
  assert.deepEqual(parseColorQuery("rgba(0, 0, 0, 0.5)"), {
    r: 0,
    g: 0,
    b: 0,
    a: 0.5,
  });
  assert.deepEqual(parseColorQuery("rgb(0 0 0 / 50%)"), {
    r: 0,
    g: 0,
    b: 0,
    a: 0.5,
  });
  assert.equal(parseColorQuery("100"), null);
  assert.equal(parseColorQuery("bad"), null);
});

test("32px finds base-height-medium", () => {
  assert.ok(names({ query: "32px" }).includes("base-height-medium"));
  assert.ok(names({ query: "32" }).includes("base-height-medium"));
});

test("deprecated names appear only when asked for, with their replacement", () => {
  assert.equal(
    names({ query: "component-height-100" }).includes("component-height-100"),
    false,
  );
  const found = filterTokens(
    tokens,
    { query: "component-height-100", deprecated: true },
    usage,
  ).find((t) => t.name === "component-height-100");
  assert.equal(found.deprecated.renamed, "base-height-medium");
});

test("the component facet keeps only tokens scoped to or used by the component", () => {
  for (const t of filterTokens(tokens, { component: "button" }, usage)) {
    assert.ok(
      t.component === "button" ||
        usage[t.name]?.usedBy.some((u) => u.component === "button"),
      t.name,
    );
  }
});

test("the live list has 1,671 tokens", () =>
  assert.equal(names({}).length, 1671));

test("ramps run in scale order", () => {
  const steps = rampOf(tokens, "blue").map((t) =>
    Number(t.name.split("-").pop()),
  );
  assert.deepEqual(
    steps,
    [...steps].sort((a, b) => a - b),
  );
  assert.ok(steps.length >= 14);
});

test("nearestColors comparator is transitive and order-independent across permutations", () => {
  const mk = (name, r, g, b, isPrivate) => ({
    name,
    kind: "color",
    tier: isPrivate ? "palette" : "alias",
    job: "color",
    private: isPrivate,
    modes: {
      light: { value: `rgb(${r}, ${g}, ${b})`, hex: "#000000", chain: [] },
    },
  });
  const query = { r: 100, g: 100, b: 100, a: 1 };
  const a = mk("a-private-exact", 100, 100, 100, true);
  const b = mk("z-public-mid", 101, 101, 101, false);
  const c = mk("a-public-far", 102, 102, 102, false);
  const perms = [
    [a, b, c],
    [a, c, b],
    [b, a, c],
    [b, c, a],
    [c, a, b],
    [c, b, a],
  ];
  const orders = new Set(
    perms.map((p) =>
      nearestColors(query, p, "light", 3)
        .map((m) => m.token.name)
        .join(","),
    ),
  );
  assert.equal(orders.size, 1);
  assert.equal([...orders][0], "a-private-exact,z-public-mid,a-public-far");
});

test("TP-2: WCAG contrast math and OKLab nearest-color lookup", () => {
  const ratioLight = contrastRatio(
    parseColor("#274DEA"),
    parseColor("#FFFFFF"),
  );
  assert.equal(ratioLight.toFixed(2), "6.30");
  assert.equal(contrastGrade(ratioLight), "AA");
  const ratioDark = contrastRatio(parseColor("#345BF8"), parseColor("#FFFFFF"));
  assert.equal(ratioDark.toFixed(2), "5.25");
  const query = parseColorQuery("#E9F4FF");
  assert.ok(query);
  const near = nearestColors(query, tokens, "light", 5);
  assert.equal(near.length, 5);
  assert.ok(near.some((m) => m.token.name === "accent-color-200"));
  assert.ok(
    nearestColors(query, tokens, "light", 10).some(
      (m) => m.token.name === "blue-200",
    ),
  );
});

test("TP-2: token name decoding, plain-English explanations, and sibling groups", () => {
  const hover = byName.get("accent-background-color-hover");
  const parts = decodeTokenName(hover, tokenTerms);
  assert.deepEqual(
    parts.map((p) => p.text),
    ["accent", "background-color", "hover"],
  );
  assert.ok(parts[0].term?.description);
  assert.match(explainToken(hover, tokenTerms), /#274DEA.*#345BF8/);

  const states = siblingGroup(hover, tokens);
  assert.equal(states?.kind, "state");
  assert.deepEqual(
    states?.items.map((x) => x.label),
    ["Default", "Hover", "Down", "Key focus"],
  );

  const sizes = siblingGroup(byName.get("base-height-medium"), tokens);
  assert.equal(sizes?.kind, "size");
  assert.equal(sizes?.items.length, 7);

  assert.equal(specimenKindOf(byName.get("drop-shadow-elevated")), "shadow");
  assert.equal(
    specimenKindOf(byName.get("background-layer-2-color")),
    "surface-layer",
  );
  assert.equal(specimenKindOf(byName.get("component-m-regular")), "typography");
});

test("TP-3: UI-ready scope hides private tokens and plain-English synonyms match Spectrum terms", () => {
  assert.equal(names({ hidePrivate: true }).length, 1255);
  assert.equal(names({ hidePrivate: false }).length, 1671);
  assert.ok(
    names({ query: "error text", hidePrivate: true }).includes(
      "negative-content-color-default",
    ),
  );
  assert.ok(
    names({ query: "rounded", hidePrivate: true }).includes(
      "corner-radius-medium-default",
    ),
  );
  assert.ok(
    names({ job: "shadow", hidePrivate: true }).includes(
      "drop-shadow-elevated",
    ),
  );
});

test("TP-4: visual galleries cover static ramps, foundation dimensions, and typography", () => {
  const live = tokens.filter((t) => !t.deprecated);
  const colors = colorGallery(live);
  assert.equal(colors.layers.length, 5);
  assert.equal(colors.semanticRamps.length, 5);
  assert.equal(colors.adaptiveRamps.length, 21);
  assert.equal(colors.staticRamps.length, 13);
  assert.ok(colors.staticRamps.some((f) => f.family === "static-blue"));
  const staticSteps = colors.staticRamps.flatMap((f) => f.steps);
  assert.equal(staticSteps.length, 76);
  for (const step of staticSteps) assert.ok(step.modes.any?.value, step.name);

  const sizes = sizeGallery(live);
  const totalSizeTokens =
    sizes.radii.length +
    sizes.strokes.length +
    sizes.icons.length +
    sizes.spacing.length +
    sizes.heights.length +
    sizes.widths.length;
  assert.ok(
    totalSizeTokens >= 270,
    `expected >= 270 foundation dimensions, got ${totalSizeTokens}`,
  );
  assert.ok(sizes.maxWidthPx >= 736);

  const type = typeGallery(live);
  assert.equal(type.scale.length, 18);
  assert.equal(type.composites.length, 15);
  assert.equal(type.roles.length, 5);
  assert.equal(
    compactModeLabel(byName.get("drop-shadow-emphasized").modes.light),
    "3 layers",
  );
  assert.equal(
    compactModeLabel(byName.get("component-m-regular").modes.desktop),
    "14px · regular",
  );
});

test("buildTokenGraph computes ancestors, descendants, component uses, and positive canvas bounds", () => {
  const usage = JSON.parse(readFileSync("generated/usage.json", "utf8"));
  const components = JSON.parse(
    readFileSync("generated/components.json", "utf8"),
  );
  const componentNames = new Map(
    components.map((component) => [component.name, component.displayName]),
  );
  const token = byName.get("accent-background-color-hover");
  const graph = buildTokenGraph(
    token,
    byName,
    usage,
    componentNames,
    "light",
    new Set(),
  );

  assert.ok(graph.ancestors.length >= 1, "hover token resolves through ancestors");
  assert.ok(graph.nodes.some((node) => node.kind === "token" && node.isSelected));
  assert.ok(graph.edges.length >= graph.ancestors.length);
  assert.ok(graph.width > 0 && graph.height > 0);
  assert.equal(clampZoom(0.1), 0.5);
  assert.equal(clampZoom(9), 2);
});
