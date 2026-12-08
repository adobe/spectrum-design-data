// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import assert from "node:assert/strict";
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  expectedAttribute,
  hasStructure,
  canonUnordered,
  identityCollisions,
  identityKey,
  newCollisions,
  plannedRecords,
  plan,
  planFile,
  ATTRIBUTE_OVERRIDES,
  recipeBindings,
  recipeRoles,
} from "./decompose-fused-properties.mjs";

const component = {
  name: "field",
  anatomy: [{ name: "container" }, { name: "field" }, { name: "value" }],
  options: {
    size: { type: "string", values: [{ value: "s" }, { value: "m" }] },
    labelPosition: {
      type: "string",
      values: [{ value: "top" }, { value: "side" }],
    },
  },
};
const terms = new Set([
  "height",
  "space-between",
  "minimum-width",
  "size",
  "color",
  "padding-vertical",
]);
const tokens = new Map([
  ["t-m", { name: { property: "height", size: "m" } }],
  ["t-xl", { name: { property: "height", size: "xl" } }],
]);
const ctx = {
  component,
  tokens,
  terms,
  attributes: new Set(["background", "border", "content", "shadow", "overlay"]),
  file: "field.json",
  used: new Set(),
};
const rec = (scope, over = {}) => ({
  scope: { component: "field", part: "field", ...scope },
  context: "Height",
  contextRole: ["height"],
  $ref: "t-m",
  uuid: "u1",
  ...over,
});

test("hasStructure matches the status check", () => {
  assert.ok(hasStructure("component-edge-to-text-100"));
  assert.ok(hasStructure("line-height-100"));
  assert.ok(hasStructure("field-height", ["field"]));
  assert.ok(!hasStructure("space-between"));
});

test("size suffix becomes a pin and the name base the property", () => {
  const r = plan(rec({ property: "component-height-100" }), ctx);
  assert.equal(r.status, "mechanical");
  assert.equal(r.next[0].scope.property, "height");
  assert.deepEqual(r.next[0].scope.options, { size: "m" });
  assert.equal(r.next[0].uuid, "u1");
});

test("a token size that disagrees is judgement", () => {
  const r = plan(
    rec({ property: "component-height-100" }, { $ref: "t-xl" }),
    ctx,
  );
  assert.equal(r.status, "judgement");
});

test("a script-specific token is judgement, never pinned by size", () => {
  const withScript = new Map([
    [
      "cjk",
      {
        name: {
          script: "cjk",
          property: "line-height-100",
          legacyKey: "cjk-line-height-100",
        },
      },
    ],
  ]);
  const r = plan(rec({ property: "line-height-100" }, { $ref: "cjk" }), {
    ...ctx,
    tokens: withScript,
  });
  assert.equal(r.status, "judgement");
  assert.equal(r.rule, "script token");
  assert.match(r.notes[0], /^cjk-line-height-100:/);
});

test("a cjk legacyKey without a script field is still a script token", () => {
  const legacy = new Map([
    ["cjk", { name: { property: "line-height-100", legacyKey: "cjk-x" } }],
  ]);
  const r = plan(rec({ property: "line-height-100" }, { $ref: "cjk" }), {
    ...ctx,
    tokens: legacy,
  });
  assert.equal(r.rule, "script token");
});

test("an undeclared size is dropped, except -50 which is judgement", () => {
  const r200 = plan(
    rec({ property: "component-height-200" }, { $ref: "x" }),
    ctx,
  );
  assert.equal(r200.status, "mechanical");
  assert.equal(r200.next[0].scope.options, undefined);
  assert.equal(
    plan(rec({ property: "component-height-50" }, { $ref: "x" }), ctx).status,
    "judgement",
  );
});

test("a generic edge splits into two axis records with distinct uuids", () => {
  const r = plan(
    rec(
      {
        property: "component-edge-to-text-100",
        between: { from: "edge", to: "value" },
      },
      {
        context: "Spacing (start/end edge to value)",
        contextRole: ["spacing"],
      },
    ),
    ctx,
  );
  assert.equal(r.status, "mechanical");
  assert.deepEqual(
    r.next.map((n) => n.scope.between),
    [
      { from: "start-edge", to: "value" },
      { from: "value", to: "end-edge" },
    ],
  );
  assert.ok(r.next.every((n) => n.scope.property === "space-between"));
  assert.equal(r.next[0].uuid, "u1");
  assert.notEqual(r.next[1].uuid, "u1");
});

test("an edge without an axis in the context is judgement", () => {
  const r = plan(
    rec(
      { property: "space-between", between: { from: "edge", to: "value" } },
      { context: "Spacing" },
    ),
    ctx,
  );
  assert.equal(r.status, "judgement");
});

test("a name modifier needs the option on the component", () => {
  const between = { from: "field", to: "value" };
  const ok = plan(
    rec(
      { property: "side-gap-to-value", between },
      { contextRole: ["spacing"] },
    ),
    ctx,
  );
  assert.equal(ok.next[0].scope.options.labelPosition, "side");
  const refused = plan(
    rec(
      { property: "quiet-gap-to-value", between },
      { contextRole: ["spacing"] },
    ),
    ctx,
  );
  assert.equal(refused.status, "judgement");
});

test("the context keyword picks the constraint", () => {
  const r = plan(
    rec(
      { property: "workflow-icon-size-100", part: "value" },
      { context: "Prefix min-width", contextRole: ["value"] },
    ),
    ctx,
  );
  assert.equal(r.next[0].scope.property, "minimum-width");
});

test("color gets an attribute; background and border is reported; held names are untouched", () => {
  const color = (context, scope = {}) =>
    rec({ property: "color", ...scope }, { context, contextRole: undefined });
  assert.equal(
    plan(color("Background"), ctx).next[0].scope.attribute,
    "background",
  );
  assert.equal(plan(color("Border"), ctx).next[0].scope.attribute, "border");
  const split = plan(color("Background and border"), ctx);
  assert.equal(split.status, "mechanical");
  assert.deepEqual(
    split.next.map((n) => n.scope.attribute),
    ["background", "border"],
  );
  assert.equal(split.next[0].uuid, "u1");
  assert.notEqual(split.next[1].uuid, "u1");
  assert.equal(split.next[1].$ref, split.next[0].$ref);
  assert.equal(
    plan(color("Alert icon"), ctx).next[0].scope.attribute,
    "content",
  );
  assert.equal(plan(color("Overlay"), ctx).next[0].scope.attribute, "overlay");
  assert.equal(plan(color("Value"), ctx).rule, "color no signal");
  assert.equal(plan(color("Border and shadow"), ctx).rule, "color ambiguous");
  assert.equal(
    plan(color("Border", { attribute: "border" }), ctx).status,
    "ok",
  );
  const bc = plan(rec({ property: "border-color" }), ctx);
  assert.equal(bc.status, "mechanical");
  assert.equal(bc.next[0].scope.property, "color");
  assert.equal(bc.next[0].scope.attribute, "border");
  assert.equal(
    plan(rec({ property: "background-color" }, { legacyKey: "k" }), ctx).status,
    "skipped",
  );
});

test("deprecated, legacyKey and own-value records are skipped", () => {
  const records = [
    rec(
      { property: "component-height-100" },
      { lifecycle: { deprecatedIn: "1" } },
    ),
    rec({ property: "component-height-100" }, { legacyKey: "k" }),
    rec({ property: "component-height-100" }, { $ref: undefined, value: 1 }),
  ];
  const res = planFile(records, "field", {
    components: new Map([["field", component]]),
    tokens,
    terms,
    attributes: ctx.attributes,
  });
  assert.deepEqual(
    res.map((r) => r.status),
    ["deprecated", "skipped", "skipped"],
  );
});

test("records that become duplicates are noted", () => {
  const a = rec({ property: "component-height-100" }, { uuid: "a" });
  const b = rec({ property: "component-height-100" }, { uuid: "b" });
  const res = planFile([a, b], "field", {
    components: new Map([["field", component]]),
    tokens,
    terms,
    attributes: ctx.attributes,
  });
  assert.ok(res[1].notes.some((n) => n.startsWith("duplicate")));
});

test("records that tie on identity get a size pin from the token, one per size", () => {
  const sizes = new Map([
    ["a", { name: { size: "s" } }],
    ["b", { name: { size: "m" } }],
    ["c", { name: { size: "m", script: "cjk" } }],
  ]);
  const between = { from: "top-edge", to: "value" };
  const base = {
    components: new Map([["field", component]]),
    tokens: sizes,
    terms,
    attributes: ctx.attributes,
  };
  const mk = (uuid, $ref) =>
    rec({ property: "space-between", between }, { uuid, $ref });
  const res = planFile([mk("1", "a"), mk("2", "b")], "field", base);
  assert.deepEqual(
    res.map((r) => r.next[0].scope.options),
    [{ size: "s" }, { size: "m" }],
  );
  assert.equal(res[0].rule, "size from token");
  // a script token, or two records of one size (a desktop/mobile pair), stays unpinned
  assert.equal(
    planFile([mk("1", "a"), mk("2", "c")], "field", base)[0].status,
    "ok",
  );
  assert.equal(
    planFile([mk("1", "b"), mk("2", "b")], "field", base)[0].status,
    "ok",
  );
  // no between and nothing decomposed: left alone
  const plain = (u, r) => rec({ property: "width" }, { uuid: u, $ref: r });
  assert.equal(
    planFile([plain("1", "a"), plain("2", "b")], "field", base)[0].status,
    "ok",
  );
});

test("an edge without axis words takes its axis from the token's padding property", () => {
  const padding = new Map([
    ["h", { name: { property: "padding-horizontal" } }],
    ["x", { name: { property: "height" } }],
  ]);
  const edge = (context, $ref) =>
    plan(
      rec(
        { property: "space-between", between: { from: "edge", to: "value" } },
        { context, $ref },
      ),
      { ...ctx, tokens: padding },
    );
  assert.deepEqual(
    edge("Spacing (edge to tag group)", "h").next.map((n) => n.scope.between),
    [
      { from: "start-edge", to: "value" },
      { from: "value", to: "end-edge" },
    ],
  );
  assert.equal(
    edge("Spacing (top edge to icon)", "x").next[0].scope.between.from,
    "top-edge",
  );
  assert.equal(edge("Spacing (edge to tag group)", "x").status, "judgement");
});

test("an icon role agrees with the size property", () => {
  const sizeToken = new Map([["i", { name: { property: "size", size: "m" } }]]);
  const r = plan(
    rec(
      { property: "workflow-icon-size-100", part: "value" },
      { context: "Icon", contextRole: ["icon"], $ref: "i" },
    ),
    { ...ctx, tokens: sizeToken },
  );
  assert.equal(r.next[0].scope.property, "size");
});

test("a size word suffix is a size, extra-large included", () => {
  const sized = {
    ...component,
    options: {
      size: {
        type: "string",
        values: ["s", "m", "l", "xl"].map((value) => ({ value })),
      },
    },
  };
  const between = { from: "field-label", to: "field" };
  const r = (property) =>
    plan(rec({ property, between }, { contextRole: ["spacing"], $ref: "x" }), {
      ...ctx,
      component: sized,
    });
  assert.deepEqual(r("to-component-small").next[0].scope.options, {
    size: "s",
  });
  assert.deepEqual(r("to-component-extra-large").next[0].scope.options, {
    size: "xl",
  });
});

test("a $ref to a typography composite makes the property type-style", () => {
  const composite = {
    $schema:
      "https://opensource.adobe.com/spectrum-design-data/schemas/token-types/typography.json",
    name: { property: "typography", size: "m" },
  };
  const c = { ...ctx, tokens: new Map([...tokens, ["c-m", composite]]) };
  const r = plan(
    rec({ property: "typography" }, { $ref: "c-m", contextRole: undefined }),
    c,
  );
  assert.equal(r.status, "mechanical");
  assert.equal(r.next[0].scope.property, "type-style");
  assert.equal(r.next[0].uuid, "u1");
  assert.equal(r.next[0].$ref, "c-m");
  assert.equal(
    plan(rec({ property: "type-style" }, { $ref: "c-m" }), c).status,
    "ok",
  );
  assert.equal(
    plan(rec({ property: "typography" }, { $ref: "c-m", legacyKey: "k" }), c)
      .status,
    "ok",
  );
  // A token that is not a composite keeps the old rules.
  assert.equal(plan(rec({ property: "height" }), c).status, "ok");
});

const visual = {
  parts: {
    box: {
      kind: "box",
      props: {
        fill: [{ relationship: { property: "color", part: "box" } }],
        stroke: { relationship: { property: "color", part: "ring" } },
      },
    },
    label: {
      kind: "text",
      props: { color: { relationship: { property: "color", part: "label" } } },
    },
    both: {
      kind: "box",
      props: {
        fill: { relationship: { property: "color", part: "both" } },
        stroke: { relationship: { property: "color", part: "both" } },
        shadow: { relationship: { property: "color", part: "shade" } },
      },
    },
  },
};
const withRecipe = {
  ...ctx,
  recipes: new Map([["field", recipeBindings(visual)]]),
};
const colorAt = (part, context = "Value", scope = {}) =>
  rec(
    { property: "color", part, ...scope },
    { context, contextRole: undefined },
  );

test("expectedAttribute mirrors color_util.rs", () => {
  assert.equal(expectedAttribute("box", "fill"), "background");
  assert.equal(expectedAttribute("box", "trackColor"), "background");
  assert.equal(expectedAttribute("ring", "stroke"), "border");
  assert.equal(expectedAttribute("text", "color"), "content");
  assert.equal(expectedAttribute("progress", "fill"), "content");
  assert.equal(expectedAttribute("box", "shadow"), "shadow");
  assert.equal(expectedAttribute("box", "gap"), null);
});

test("the recipe prop binding a record gives the attribute, ahead of the context", () => {
  const r = plan(colorAt("box", "Border"), withRecipe);
  assert.equal(r.next[0].scope.attribute, "background");
  assert.equal(
    plan(colorAt("ring"), withRecipe).next[0].scope.attribute,
    "border",
  );
  assert.equal(
    plan(colorAt("label"), withRecipe).next[0].scope.attribute,
    "content",
  );
  assert.equal(
    plan(colorAt("shade"), withRecipe).next[0].scope.attribute,
    "shadow",
  );
});

test("a record bound by fill and stroke splits into two sharing the $ref", () => {
  const r = plan(colorAt("both"), withRecipe);
  assert.equal(r.rule, "color split");
  assert.deepEqual(
    r.next.map((n) => n.scope.attribute),
    ["background", "border"],
  );
  assert.equal(r.next[0].uuid, "u1");
  assert.notEqual(r.next[1].uuid, "u1");
  assert.equal(r.next[1].$ref, r.next[0].$ref);
});

test("a selector that names another attribute or part does not bind the record", () => {
  const recipes = new Map([
    [
      "field",
      [
        {
          selector: { property: "color", attribute: "border", part: "x" },
          attribute: "border",
        },
      ],
    ],
  ]);
  assert.equal(plan(colorAt("x"), { ...ctx, recipes }).rule, "color no signal");
});

test("a text part with no recipe binding or context is content", () => {
  const partKinds = new Map([["field", { value: "text" }]]);
  assert.equal(
    plan(colorAt("value"), { ...ctx, partKinds }).next[0].scope.attribute,
    "content",
  );
});

test("an attributed record that disagrees with its recipe is reported, and the codemod is idempotent", () => {
  const bad = plan(colorAt("box", "Fill", { attribute: "border" }), withRecipe);
  assert.equal(bad.rule, "color role");
  const [done] = plan(colorAt("box"), withRecipe).next;
  assert.equal(plan(done, withRecipe).status, "ok");
});

const renamed = (property, part, over = {}) =>
  plan(
    rec(
      { property, part },
      { context: "Fill", contextRole: undefined, ...over },
    ),
    withRecipe,
  );

test("background-color and border-color follow the recipe roles instead of writing the name's attribute", () => {
  assert.equal(
    renamed("background-color", "label").next[0].scope.attribute,
    "content",
  );
  assert.equal(
    renamed("border-color", "box").next[0].scope.attribute,
    "background",
  );
  assert.equal(
    renamed("background-color", "box").next[0].scope.attribute,
    "background",
  );
  assert.equal(
    renamed("border-color", "ring").next[0].scope.attribute,
    "border",
  );
  assert.equal(
    renamed("border-color", "nowhere").next[0].scope.attribute,
    "border",
  );
});

test("a background-color record bound by fill and content splits", () => {
  const recipes = new Map([
    [
      "field",
      [
        { selector: { property: "color", part: "m" }, attribute: "background" },
        { selector: { property: "color", part: "m" }, attribute: "content" },
      ],
    ],
  ]);
  const r = plan(rec({ property: "background-color", part: "m" }), {
    ...ctx,
    recipes,
    split: true,
  });
  assert.deepEqual(
    r.next.map((n) => n.scope.attribute),
    ["background", "content"],
  );
  assert.notEqual(r.next[1].uuid, r.next[0].uuid);
  const held = plan(rec({ property: "background-color", part: "m" }), {
    ...ctx,
    recipes,
    split: true,
    holdColorSplit: true,
  });
  assert.equal(held.status, "judgement");
});

test("roles come out in the fixed order, whatever the recipe order", () => {
  const recipes = new Map([
    [
      "field",
      [
        { selector: { property: "color", part: "m" }, attribute: "shadow" },
        { selector: { property: "color", part: "m" }, attribute: "content" },
        { selector: { property: "color", part: "m" }, attribute: "border" },
        { selector: { property: "color", part: "m" }, attribute: "background" },
      ],
    ],
  ]);
  assert.deepEqual(
    plan(colorAt("m"), { ...ctx, recipes }).next.map((n) => n.scope.attribute),
    ["background", "border", "content", "shadow"],
  );
});

test("a held split on a recipe-bound record is reported, not written", () => {
  const r = plan(colorAt("both"), { ...withRecipe, holdColorSplit: true });
  assert.equal(r.status, "judgement");
  assert.equal(r.rule, "color split");
});

test("an inner or outer border position decides which stroke selector binds the record", () => {
  const recipes = new Map([
    [
      "field",
      [
        {
          selector: {
            property: "color",
            attribute: "border",
            part: "x",
            position: "inner",
          },
          attribute: "border",
        },
      ],
    ],
  ]);
  const at = (position) =>
    plan(colorAt("x", "Fill", { attribute: "border", options: { position } }), {
      ...ctx,
      recipes,
    });
  assert.equal(at("inner").status, "ok");
  assert.equal(at("outer").status, "ok");
  const roles = (position) =>
    recipeRoles(
      colorAt("x", "Fill", { attribute: "border", options: { position } }),
      { recipes },
    );
  assert.deepEqual(roles("inner"), ["border"]);
  assert.deepEqual(roles("outer"), []);
});

test("context that disagrees with the part kind is ambiguous", () => {
  const partKinds = new Map([["field", { value: "text" }]]);
  const r = plan(colorAt("value", "Border"), { ...ctx, partKinds });
  assert.equal(r.rule, "color ambiguous");
});

test("the token object is the last signal, and only an attribute term counts", () => {
  const withTokens = (object) => ({
    ...ctx,
    tokens: new Map([["t-o", { name: { object } }]]),
  });
  const at = (object, over = {}) =>
    plan(
      rec(
        { property: "color", part: "field" },
        { context: "Disabled", contextRole: undefined, $ref: "t-o", ...over },
      ),
      withTokens(object),
    );
  assert.equal(at("border").next[0].scope.attribute, "border");
  assert.equal(at("background").next[0].scope.attribute, "background");
  assert.equal(at("focus-indicator").rule, "color no signal");
  assert.equal(
    at("background", { context: "Border" }).next[0].scope.attribute,
    "border",
  );
});

test("an override applies by uuid only when no other signal settles the record", () => {
  const [uuid, attribute] = Object.entries(ATTRIBUTE_OVERRIDES)[0];
  const r = plan(
    rec(
      { property: "color", part: "field" },
      { uuid, context: "Value", contextRole: undefined },
    ),
    ctx,
  );
  assert.equal(r.next[0].scope.attribute, attribute);
  assert.equal(r.notes[0], "from override");
  const bound = plan(
    rec(
      { property: "color", part: "box" },
      { uuid, context: "Value", contextRole: undefined },
    ),
    withRecipe,
  );
  assert.equal(bound.notes[0], "from recipe");
  assert.equal(plan(colorAt("field"), ctx).rule, "color no signal");
});

test("content-color becomes color + content when the recipe agrees or says nothing", () => {
  const r = renamed("content-color", "label");
  assert.equal(r.status, "mechanical");
  assert.deepEqual(
    r.next.map((n) => [n.scope.property, n.scope.attribute]),
    [["color", "content"]],
  );
  assert.equal(
    renamed("content-color", "nowhere").next[0].scope.attribute,
    "content",
  );
  const [done] = r.next;
  assert.equal(plan(done, withRecipe).status, "ok");
});

test("content-color bound by one fill or stroke prop takes the recipe attribute and says so", () => {
  const box = renamed("content-color", "box");
  assert.equal(box.next[0].scope.attribute, "background");
  assert.ok(box.notes.some((n) => n.startsWith("recipe changed attribute")));
  assert.equal(
    renamed("content-color", "ring").next[0].scope.attribute,
    "border",
  );
  assert.ok(
    !renamed("content-color", "label").notes.some((n) =>
      n.startsWith("recipe changed"),
    ),
  );
});

test("the recipe's attribute is not written when the context names another", () => {
  const r = renamed("content-color", "box", { context: "Border" });
  assert.equal(r.rule, "color role");
  assert.equal(r.status, "judgement");
});

test("a recipe selector that still names content-color binds only a content-color record", () => {
  const recipes = new Map([
    [
      "field",
      [
        {
          selector: { property: "content-color", part: "m" },
          attribute: "background",
        },
      ],
    ],
  ]);
  const c = { ...ctx, recipes };
  assert.equal(
    plan(rec({ property: "content-color", part: "m" }), c).next[0].scope
      .attribute,
    "background",
  );
  assert.equal(
    plan(rec({ property: "border-color", part: "m" }), c).next[0].scope
      .attribute,
    "border",
    "a border-color record is not bound by a content-color selector",
  );
  assert.equal(
    plan(colorAt("m"), c).rule,
    "color no signal",
    "a color record is not bound by a legacy selector",
  );
});

test("without a recipe the attribute is inferred, flagged no recipe, and a contradicting contextRole is reported", () => {
  const r = plan(rec({ property: "content-color", part: "p" }), {
    ...ctx,
    recipes: new Map(),
  });
  assert.equal(r.next[0].scope.attribute, "content");
  assert.ok(r.notes.includes("no recipe"));
  assert.ok(!renamed("content-color", "nowhere").notes.includes("no recipe"));
  const bad = plan(
    rec(
      { property: "content-color", part: "p" },
      { contextRole: ["background"] },
    ),
    { ...ctx, recipes: new Map() },
  );
  assert.equal(bad.rule, "color cross-check");
  assert.equal(bad.status, "judgement");
});

test("content-color bound by several roles is reported as multi-role with the proposed split, and split with --split", () => {
  const recipes = new Map([
    [
      "field",
      [
        { selector: { property: "color", part: "m" }, attribute: "background" },
        { selector: { property: "color", part: "m" }, attribute: "content" },
      ],
    ],
  ]);
  const r = plan(rec({ property: "content-color", part: "m" }), {
    ...ctx,
    recipes,
  });
  assert.equal(r.status, "judgement");
  assert.equal(r.rule, "multi-role");
  assert.match(r.notes[0], /background.*content/);
  const split = plan(rec({ property: "content-color", part: "m" }), {
    ...ctx,
    recipes,
    split: true,
  });
  assert.deepEqual(
    split.next.map((n) => n.scope.attribute),
    ["background", "content"],
  );
  assert.equal(split.next[1].$ref, split.next[0].$ref);
});

test("content-color with another attribute already set is reported", () => {
  const r = renamed("content-color", "nowhere", {});
  const bad = plan(
    {
      ...rec({
        property: "content-color",
        part: "nowhere",
        attribute: "border",
      }),
    },
    withRecipe,
  );
  assert.equal(r.status, "mechanical");
  assert.equal(bad.rule, "color role");
  const same = plan(
    rec({ property: "content-color", part: "nowhere", attribute: "content" }),
    withRecipe,
  );
  assert.equal(same.next[0].scope.attribute, "content");
});

test("content-color legacyKey records are skipped", () => {
  assert.equal(
    plan(
      rec({ property: "content-color", part: "label" }, { legacyKey: "k" }),
      withRecipe,
    ).rule,
    "legacyKey",
  );
});

test("identityCollisions mirrors status.rs: contexts on one key, options separate", () => {
  const mk = (uuid, context, extra = {}, over = {}) =>
    rec(
      { property: "color", attribute: "border", ...extra },
      { uuid, context, ...over },
    );
  // same key and context, different $ref: not a collision
  assert.deepEqual(
    identityCollisions([
      mk("1", "Border"),
      mk("2", "Border", {}, { $ref: "t-x" }),
    ]),
    [],
  );
  // different options separate two contexts; the same options (any order) do not
  assert.deepEqual(
    identityCollisions([
      mk("1", "Border"),
      mk("2", "Disabled", { options: { isDisabled: true } }),
    ]),
    [],
  );
  const hit = identityCollisions([
    mk("1", "Border", { options: { state: ["a", "b"] } }),
    mk("2", "Disabled", { options: { state: ["b", "a", "a"] } }),
  ]);
  assert.equal(hit.length, 1);
  assert.deepEqual(hit[0].contexts, ["Border", "Disabled"]);
  // another attribute, a deprecated record, and a value-only record never collide
  assert.deepEqual(
    identityCollisions([
      mk("1", "Border"),
      mk("2", "Disabled", { attribute: "background" }),
      mk("3", "Other", {}, { lifecycle: { deprecatedIn: "1.0.0" } }),
      mk("4", "Other", {}, { $ref: undefined, value: 1 }),
    ]),
    [],
  );
});

test("a fused pair that merges onto one key with two contexts is projected as a collision", () => {
  const fused = (uuid, context, property) =>
    rec(
      {
        property,
        part: "value",
        ...(property === "color" ? { attribute: "content" } : {}),
      },
      { uuid, context },
    );
  const records = [
    fused("1", "Value", "content-color"),
    fused("2", "Label", "color"),
  ];
  assert.deepEqual(identityCollisions(records), []);
  const rows = planFile(records, "field", {
    components: new Map([["field", component]]),
    tokens: new Map(),
    terms: new Set([...terms, "color"]),
    attributes: new Set([...ctx.attributes, "content"]),
  }).map((res, i) => ({ record: records[i], ...res }));
  assert.equal(identityCollisions(plannedRecords(rows)).length, 1);
});

test("identityKey is the single key: options are canonical, from/to fall back to between", () => {
  const base = { property: "color", attribute: "border", part: "field" };
  assert.notEqual(
    identityKey({ ...base, options: { state: ["hover"] } }),
    identityKey(base),
  );
  // key order, array order and repeats do not matter
  assert.equal(
    identityKey({ ...base, options: { b: ["y", "x", "x"], a: 1 } }),
    identityKey({ ...base, options: { a: 1, b: ["x", "y"] } }),
  );
  assert.notEqual(
    identityKey({ ...base, options: { state: ["hover"] } }),
    identityKey({ ...base, options: { state: ["focus"] } }),
  );
  // from and to are the between endpoints, not options
  assert.equal(
    identityKey({
      ...base,
      between: "a->b",
      options: { state: ["hover"], from: "a", to: "b" },
    }),
    identityKey({ ...base, between: "a->b", options: { state: ["hover"] } }),
  );
  assert.notEqual(
    identityKey({ ...base, options: { from: "a", to: "b" } }),
    identityKey(base),
  );
});

test("newCollisions compares key and context set, not the count", () => {
  const g = (key, ...contexts) => ({ key, contexts, uuids: [] });
  assert.equal(
    newCollisions([g("k1", "a", "b")], [g("k1", "b", "a")]).length,
    0,
  );
  // one resolved and another added: the count stays 1, the new one is caught
  assert.deepEqual(
    newCollisions([g("k1", "a", "b")], [g("k2", "a", "b")]).map((x) => x.key),
    ["k2"],
  );
  // the same key with a different context set is new too
  assert.equal(
    newCollisions([g("k1", "a", "b")], [g("k1", "a", "c")]).length,
    1,
  );
});

const SCRIPT = new URL("./decompose-fused-properties.mjs", import.meta.url)
  .pathname;

function fixture(records) {
  const dir = mkdtempSync(join(tmpdir(), "decompose-"));
  const w = (f, v) => {
    mkdirSync(join(dir, f.split("/")[0]), { recursive: true });
    writeFileSync(join(dir, f), JSON.stringify(v, null, 2));
  };
  w("components/field.json", { name: "field" });
  w("tokens/t.json", []);
  w("registry/property-terms.json", { values: [{ id: "color" }] });
  w("registry/attributes.json", {
    values: [{ id: "content" }, { id: "border" }],
  });
  w("relationships/field.json", records);
  return dir;
}

const fusedRec = (uuid, context, extra) => ({
  scope: { component: "field", part: "value", ...extra },
  context,
  $ref: `t-${uuid}`,
  uuid,
});

const run = (dir, ...flags) =>
  spawnSync(process.execPath, [SCRIPT, ...flags, dir], { encoding: "utf8" });

test("--write refuses a family that gains a collision and leaves the file untouched; --check fails with the report", () => {
  const colliding = [
    fusedRec("1", "Value", { property: "content-color" }),
    fusedRec("2", "Label", { property: "color", attribute: "content" }),
  ];
  const dir = fixture(colliding);
  try {
    const file = join(dir, "relationships/field.json");
    const before = readFileSync(file, "utf8");
    const w = run(dir, "--write");
    assert.equal(w.status, 1);
    assert.match(w.stderr, /refused field/);
    assert.equal(readFileSync(file, "utf8"), before);
    const c = run(dir, "--check");
    assert.equal(c.status, 1);
    assert.match(c.stderr, /Colliding identities/);
    assert.match(c.stderr, /field: 0 -> 1/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("--write converts a family whose records do not collide", () => {
  const dir = fixture([
    fusedRec("1", "Value", { property: "content-color" }),
    fusedRec("2", "Value", { property: "color", attribute: "content" }),
  ]);
  try {
    const w = run(dir, "--write");
    assert.equal(w.status, 0);
    const out = JSON.parse(
      readFileSync(join(dir, "relationships/field.json"), "utf8"),
    );
    assert.deepEqual(
      out.map((r) => [r.scope.property, r.scope.attribute]),
      [
        ["color", "content"],
        ["color", "content"],
      ],
    );
    assert.equal(run(dir, "--check").status, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("--write refuses a run that moves a collision to another key (1 -> 1)", () => {
  const dir = fixture([
    fusedRec("1", "Icon A", { property: "color" }),
    fusedRec("2", "Icon B", { property: "color" }),
  ]);
  try {
    const file = join(dir, "relationships/field.json");
    const before = readFileSync(file, "utf8");
    const w = run(dir, "--write");
    assert.equal(w.status, 1);
    assert.match(w.stderr, /refused field: 1 new/);
    assert.equal(readFileSync(file, "utf8"), before);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("recipeBindings reads selectors that still name a legacy color property", () => {
  const b = recipeBindings({
    parts: {
      day: {
        kind: "box",
        props: {
          fill: { relationship: { property: "content-color", part: "day" } },
        },
      },
    },
  });
  assert.deepEqual(
    b.map((x) => x.attribute),
    ["background"],
  );
});

test("the recipe agreeing with the name does not hide a contradicting context", () => {
  const r = renamed("content-color", "label", {
    context: "Background and border",
  });
  assert.equal(r.status, "judgement");
  assert.equal(r.rule, "color cross-check");
});

test("--report --split plans a multi-role split; --split --write is refused and leaves the file untouched", () => {
  const dir = fixture([
    fusedRec("1", "Value", { property: "content-color", part: "m" }),
  ]);
  try {
    writeFileSync(
      join(dir, "registry/attributes.json"),
      JSON.stringify({
        values: [{ id: "content" }, { id: "border" }, { id: "background" }],
      }),
    );
    mkdirSync(join(dir, "visuals"));
    const sel = { relationship: { property: "content-color", part: "m" } };
    writeFileSync(
      join(dir, "visuals/field.json"),
      JSON.stringify({
        component: "field",
        parts: { m: { kind: "box", props: { fill: sel, stroke: sel } } },
      }),
    );
    const file = join(dir, "relationships/field.json");
    const before = readFileSync(file, "utf8");
    const plain = run(dir, "--report");
    assert.equal(plain.status, 0);
    assert.match(plain.stdout, /multi-role/);
    const planned = run(dir, "--report", "--split");
    assert.equal(planned.status, 0);
    assert.match(planned.stdout, /background \+ border/);
    const w = run(dir, "--write", "--split");
    assert.equal(w.status, 2);
    assert.match(w.stderr, /--split is a plan only/);
    assert.equal(readFileSync(file, "utf8"), before);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
