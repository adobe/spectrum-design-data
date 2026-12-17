// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  buildPreviewDraw,
  formatCount,
  tokenBindingsForComponent,
  tokenOpenLocation,
  tokenUsageCounts,
} from "../app/overlays/helpers.ts";

const components = JSON.parse(
  readFileSync("generated/components.json", "utf8"),
);
const tokens = [
  ...JSON.parse(readFileSync("generated/tokens.json", "utf8")),
  ...JSON.parse(readFileSync("generated/tokens-deprecated.json", "utf8")),
];
const usage = JSON.parse(readFileSync("generated/usage.json", "utf8"));
const componentsByName = new Map(components.map((c) => [c.name, c]));
const tokensByName = new Map(tokens.map((t) => [t.name, t]));

test("buildPreviewDraw merges drawOptions and repairs conflicting constraints", () => {
  const button = componentsByName.get("button");
  const valid = buildPreviewDraw(button, {
    size: "l",
    variant: "secondary",
    style: "outline",
    isDisabled: true,
  });
  assert.equal(valid.size, "l");
  assert.equal(valid.state, "disabled");
  assert.equal(valid.options.variant, "secondary");
  assert.equal(valid.options.style, "outline");

  // Accent variant does not allow outline style; repair drops the stranded option.
  const repaired = buildPreviewDraw(button, {
    variant: "accent",
    style: "outline",
  });
  assert.equal(repaired.options.variant, "accent");
  assert.equal("style" in repaired.options, false);
});

test("tokenBindingsForComponent returns matching rows with theme-resolved values", () => {
  const lightRows = tokenBindingsForComponent(
    usage,
    tokens,
    "accent-background-color-hover",
    "button",
    "light",
  );
  const darkRows = tokenBindingsForComponent(
    usage,
    tokens,
    "accent-background-color-hover",
    "button",
    "dark",
  );
  assert.ok(lightRows.length > 0);
  assert.equal(lightRows.length, darkRows.length);
  assert.ok(lightRows[0].value.startsWith("#"));
  assert.ok(lightRows[0].swatch);
});

test("tokenBindingsForComponent includes indirect bindings reached through aliases", () => {
  const rows = tokenBindingsForComponent(
    usage,
    tokens,
    "blue-1000",
    "button",
    "light",
  );
  assert.ok(rows.length > 0);
  assert.ok(rows.some((r) => Boolean(r.via)));
  assert.ok(rows.every((r) => Boolean(r.tokenName)));
});

test("tokenUsageCounts counts unique components and referencing tokens", () => {
  const counts = tokenUsageCounts(usage, "accent-background-color-hover");
  assert.ok(counts.components > 0);
  assert.equal(formatCount(1, "component"), "1 component");
  assert.equal(
    formatCount(counts.components, "component"),
    `${counts.components} ${counts.components === 1 ? "component" : "components"}`,
  );
  assert.deepEqual(tokenUsageCounts(usage, "nonexistent-token"), {
    components: 0,
    tokens: 0,
  });
});

test("tokenOpenLocation sets filter flags only for deprecated or private tokens", () => {
  const publicToken = tokensByName.get("accent-background-color-hover");
  assert.deepEqual(tokenOpenLocation(publicToken), {
    scene: "tokens",
    token: "accent-background-color-hover",
  });

  const privateToken = tokens.find((t) => t.private && !t.deprecated);
  assert.deepEqual(tokenOpenLocation(privateToken), {
    scene: "tokens",
    token: privateToken.name,
    filter: { includePrivate: true },
  });

  const deprecatedToken = tokens.find((t) => t.deprecated && !t.private);
  assert.deepEqual(tokenOpenLocation(deprecatedToken), {
    scene: "tokens",
    token: deprecatedToken.name,
    filter: { deprecated: true },
  });
});
