// Copyright 2026 Adobe. All rights reserved.
// The component editor's preview input: imported editor data, the component's
// own design-data recipe and declaration, and no old visual-data sources.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import type { JsonObject } from "../src/features/components/model";
import { createDefaultSnapshot } from "../src/features/edit-session/state";
import { computeEditorPreview } from "../src/features/edit-session/editorPreviewWork";

const data = fileURLToPath(
  new URL("../../../packages/design-data/", import.meta.url),
);
const recipe = JSON.parse(
  readFileSync(join(data, "visuals/action-button.json"), "utf8"),
) as JsonObject;
const shippedSource = createDefaultSnapshot();
// The shipped action button saves an editor; the recipe-only case uses a copy without it.
const source = structuredClone(shippedSource);
const shipped = source.components!.components.find(
  (entry) => entry.declaration.name === "action-button",
)!;
delete shipped.editor;
const preview = (view: "design" | "grid", snapshot = source) =>
  computeEditorPreview(
    {
      kind: "components",
      source: snapshot,
      selectedId: shipped.id,
      selection: {},
      overrides: {},
      componentEditor: { view, selection: {} },
    },
    undefined,
    { componentRecipe: recipe },
  );

const design = preview("design");
assert.equal(design.kind, "components");
if (design.kind === "components") {
  assert.equal(design.samples[0].key, "main");
  assert.deepEqual(design.samples[0].recipe, recipe);
  assert.equal(design.components?.[0].name, "action-button");
  assert.equal(design.label, "Action button");
  assert.ok(
    design.samples.every((sample) => !Object.keys(sample.sources).length),
  );
  assert.ok(
    design.mode.colorScheme,
    "the selected color mode reaches the renderer",
  );
}
const grid = preview("grid");
if (grid.kind === "components")
  assert.ok(grid.samples.length > design.samples.length);
// On the Base Structure, the progress layer sits beside the Structure and
// keeps its place in the container, so the pending state still draws it.
const onBase = preview("design", shippedSource);
if (onBase.kind === "components") {
  const parts = onBase.samples[0].recipe.parts as Record<
    string,
    { children?: string[] }
  >;
  assert.deepEqual(parts.container.children, [
    "icon",
    "progress",
    "label",
    "hold-icon",
  ]);
}
// The old visual path is gone: a component preview needs an editor view.
assert.throws(
  () =>
    computeEditorPreview({
      kind: "components",
      source,
      selectedId: shipped.id,
      selection: {},
      overrides: {},
    }),
  /needs an editor view/,
);

console.log("component-editor-preview passed");
