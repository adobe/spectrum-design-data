// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import {
  componentVisualTokenId,
  createComponentVisualRenderer,
} from "../src/features/components/visualRuntime";
import { componentRenderedValue } from "../src/features/components/visualProjection";
import { EMPTY_STRUCTURE_PREVIEW } from "../src/features/structures/variants";
import type { ComponentVisualRenderInput } from "../src/features/components/visualRuntime";
import type { JsonObject } from "../src/features/components/model";

let embeddedFreed = 0,
  freed = 0;
const received: {
  tokens: Record<string, unknown>[];
  components?: unknown[];
  relationships?: unknown[];
}[] = [];
const asked: string[] = [];
const calls: { recipe: unknown; request: unknown; kind: string }[] = [];
let malformed = false;
const renderer = createComponentVisualRenderer(async () => ({
  module: {
    Dataset: {
      embedded: () => ({
        query: () => [
          {
            uuid: "same-id",
            raw: { uuid: "same-id", name: { property: "size" }, value: 32 },
          },
        ],
        componentRelationships: (name: string) => {
          asked.push(name);
          return [{ scope: { component: name } }];
        },
        free: () => {
          embeddedFreed++;
        },
      }),
      fromSource: (source) => {
        received.push(source);
        return {
          free: () => {
            freed++;
          },
          renderScene: (recipe, request) => {
            calls.push({ recipe, request, kind: "scene" });
            return JSON.stringify(
              malformed
                ? {}
                : {
                    nodes: [],
                    measurements: [],
                    diagnostics: ["Native diagnostic"],
                  },
            );
          },
          renderSvg: (recipe, request) => {
            calls.push({ recipe, request, kind: "svg" });
            return "<svg/>";
          },
        };
      },
    },
  },
}));
const recipe: JsonObject = { parts: {} };
const input: ComponentVisualRenderInput = {
  samples: [
    {
      key: "default",
      column: "",
      label: "",
      preview: EMPTY_STRUCTURE_PREVIEW,
      recipe,
      options: {},
      states: [],
      size: "m",
      sources: {},
      issues: ["Projection diagnostic"],
      effects: {},
    },
  ],
  references: [
    {
      id: "same-id",
      family: "size",
      sourceId: "scale",
      index: 1,
      nativeId: "same-id",
      name: "Studio size",
      value: 48,
      displayValue: "48px",
      hidden: false,
    },
  ],
  mode: { colorScheme: "dark" },
  label: "Preview",
  states: ["hover"],
  components: [{ name: "action-button" }],
};
const result = await renderer.render(input);
assert.deepEqual(
  received[0].tokens.map((token) => token.value),
  [32],
  "Unbound Studio values never overwrite canonical values, including UUID collisions.",
);
assert.equal(embeddedFreed, 1);
assert.deepEqual(result[0].diagnostics, [
  "Projection diagnostic",
  "Native diagnostic",
]);
assert.deepEqual(
  calls[0].request,
  calls[1].request,
  "Scene specs and SVG use exactly the same request.",
);
assert.deepEqual(calls[0].recipe, calls[1].recipe);
input.samples[0].sources.container = ["same-id"];
await renderer.render(input);
assert.equal(freed, 1, "Replacing a dataset frees its native caches.");
assert.deepEqual(
  received[1].tokens.map((token) => token.uuid),
  ["same-id", componentVisualTokenId("same-id")],
);
assert.deepEqual(
  received[1].tokens.map((token) => token.value),
  [32, 48],
);
await renderer.render({ ...input, label: "Another label", states: [] });
assert.equal(
  received.length,
  2,
  "Text and state previews reuse an unchanged dataset.",
);
await renderer.render({ ...input, icon: "add" });
assert.deepEqual(calls.at(-1)?.request, {
  component: "action-button",
  size: "m",
  options: {},
  mode: input.mode,
  label: input.label,
  states: input.states,
  icon: { set: "workflow", name: "add" },
});
assert.equal(received.length, 2, "Preview icons reuse an unchanged dataset.");
await assert.rejects(
  () => renderer.render({ ...input, icon: "missing-icon" }),
  /preview icon is unavailable/,
);
const unsupportedMode = await renderer.render({
  ...input,
  mode: { colorScheme: "custom" },
});
assert.ok(
  unsupportedMode[0].diagnostics.some((issue) =>
    issue.includes('unbound fields use "light"'),
  ),
);
const measured = {
  ...result[0],
  nodes: [
    {
      part: "label",
      font_size: 16,
      font_family: "Test",
      tokens: [{ prop: "lineHeight", value: "24px" }],
    },
  ],
  measurements: [
    { part: "container", prop: "height", token: { value: "32px" } },
  ],
};
assert.equal(componentRenderedValue(measured, "label", "fontSize"), "16");
assert.equal(componentRenderedValue(measured, "label", "fontFamily"), "Test");
assert.equal(componentRenderedValue(measured, "label", "lineHeight"), "24px");
assert.equal(componentRenderedValue(measured, "container", "height"), "32px");
input.references = [{ ...input.references[0], value: 64 }];
await renderer.render(input);
assert.equal(
  received.length,
  3,
  "Changed bound tokens replace the native dataset.",
);
assert.equal(received[2].tokens[1].value, 64);

// Any component renders: relationships come from the embedded data once per name.
const numberField = { name: "number-field" },
  textField = { name: "text-field" };
await renderer.render({ ...input, components: [numberField, textField] });
assert.equal(
  received.length,
  4,
  "A different component replaces the native dataset.",
);
assert.deepEqual(received[3].components, [numberField, textField]);
assert.deepEqual(received[3].relationships, [
  { scope: { component: "number-field" } },
  { scope: { component: "text-field" } },
]);
assert.equal(
  (calls.at(-1)?.request as { component: string }).component,
  "number-field",
);
await renderer.render({
  ...input,
  components: [numberField, textField],
  states: [],
});
assert.equal(received.length, 4, "An unchanged component reuses its dataset.");
assert.deepEqual(
  asked,
  ["action-button", "number-field", "text-field"],
  "Relationships are read once per component.",
);
await assert.rejects(
  () => renderer.render({ ...input, components: [{}] }),
  /has no name/,
);
await assert.rejects(
  () => renderer.render({ ...input, components: [] }),
  /Choose a component/,
);
malformed = true;
await assert.rejects(() => renderer.render(input), /invalid scene/);
renderer.dispose();
assert.equal(freed, 5);
console.log(
  "Component renderer: baseline isolation, namespaced bindings, input propagation, request/spec agreement, dataset reuse/disposal and visible failures passed.",
);
