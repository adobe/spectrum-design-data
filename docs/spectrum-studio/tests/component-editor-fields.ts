// Copyright 2026 Adobe. All rights reserved.
// Settings panel rows: where each value comes from, and that edits and
// resets touch only the chosen target's change.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import {
  createComponent,
  type ComponentDeclaration,
  type JsonObject,
} from "../src/features/components/model";
import {
  componentEditorData,
  componentEditorSamples,
} from "../src/features/components/editorSamples";
import {
  editorTargets,
  fieldLabel,
  layerFieldRows,
  resetField,
  setFieldValue,
  targetLabel,
  withStoredIds,
} from "../src/features/components/editorFields";
import { recipeField } from "../src/features/components/recipeProjection";
import {
  isComponentEditorData,
  type DifferenceTarget,
} from "../src/features/components/editorModel";

const data = fileURLToPath(
  new URL("../../../packages/design-data/", import.meta.url),
);
const read = (path: string) =>
  JSON.parse(readFileSync(join(data, path), "utf8"));
const record = createComponent(
  read("components/action-button.json") as ComponentDeclaration,
);
const recipe = read("visuals/action-button.json") as JsonObject;
const { editor } = componentEditorData(record, recipe);
const size = editor.properties.find((property) => property.name === "size")!;
assert.ok(size.kind === "variant");
const layer = editor.differences.find((item) =>
  item.field.startsWith("prop:"),
)!.layer;
const all: DifferenceTarget = { kind: "all" };
const small: DifferenceTarget = {
  kind: "option",
  propertyId: size.id,
  value: "s",
};

assert.equal(fieldLabel("prop:paddingInlineStart"), "Padding inline start");
assert.equal(targetLabel(editor, all), "All variations");
assert.equal(targetLabel(editor, small), "size: s");
assert.equal(editorTargets(editor.properties, editor)[0].kind, "all");
assert.ok(
  editorTargets(editor.properties, editor).length > editor.properties.length,
);

// Imported rows come from the recipe; none is the target's own until edited.
const rows = layerFieldRows(editor, layer, small, {});
assert.ok(rows.length > 0);
assert.ok(rows.some((row) => row.group === "layout"));

// Setting a value for one option shows on that option only.
const field = recipeField("opacity");
const edited = setFieldValue(
  editor,
  { layer, field, target: small, value: { value: 0.5 } },
  () => "new-1",
);
const own = layerFieldRows(edited, layer, small, { [size.id]: "s" }).find(
  (row) => row.field === field,
)!;
assert.equal(own.own, true);
assert.equal(own.text, "0.5");
assert.equal(own.editable, 0.5);
assert.equal(own.source, "size: s");
const medium = layerFieldRows(edited, layer, all, { [size.id]: "m" }).find(
  (row) => row.field === field,
)!;
assert.equal(medium.own, false);
assert.equal(medium.text, "Not set");

// Setting again replaces the same change instead of adding another.
const again = setFieldValue(
  edited,
  { layer, field, target: small, value: { value: 0.25 } },
  () => "new-2",
);
assert.equal(again.differences.length, edited.differences.length);
assert.deepEqual(again.differences.find((item) => item.id === "new-1")!.value, {
  value: 0.25,
});

// An all-variations value is inherited by the option until the option sets its own.
const both = setFieldValue(
  again,
  { layer, field, target: all, value: { value: 0.75 } },
  () => "new-3",
);
const inherited = layerFieldRows(both, layer, all, { [size.id]: "m" }).find(
  (row) => row.field === field,
)!;
assert.equal(inherited.text, "0.75");
assert.equal(inherited.source, "All variations");
assert.equal(
  layerFieldRows(both, layer, small, { [size.id]: "s" }).find(
    (row) => row.field === field,
  )!.text,
  "0.25",
);
assert.equal(
  layerFieldRows(both, layer, all, { [size.id]: "s" }).find(
    (row) => row.field === field,
  )!.text,
  "0.75",
  "the chosen target shows its own value",
);

// Reset removes only that target's change; the inherited value shows again.
const reset = resetField(both, { layer, field, target: small });
const after = layerFieldRows(reset, layer, small, { [size.id]: "s" }).find(
  (row) => row.field === field,
)!;
assert.equal(after.own, false);
assert.equal(after.text, "0.75");
assert.equal(reset.differences.length, both.differences.length - 1);

// The edit reaches the rendered recipe.
const samples = componentEditorSamples(record, reset, recipe, {
  view: "design",
});
assert.ok(JSON.stringify(samples.samples[0].recipe).includes('"opacity"'));

// The first save swaps preview ids for real ones; exception targets follow.
let counter = 0;
const uuid = () =>
  `00000000-0000-4000-8000-${String(++counter).padStart(12, "0")}`;
const stored = withStoredIds(editor, uuid);
assert.ok(
  isComponentEditorData(stored.editor),
  "saved data passes the stored-shape check",
);
assert.equal(
  isComponentEditorData(editor),
  false,
  "preview ids are not stored ids",
);
const exceptionTarget = stored.editor.differences.find(
  (item) => item.target.kind === "exception",
);
if (exceptionTarget && exceptionTarget.target.kind === "exception") {
  const exceptionId = exceptionTarget.target.exceptionId;
  assert.ok(stored.editor.exceptions.some((item) => item.id === exceptionId));
}
assert.deepEqual(
  withStoredIds(stored.editor, uuid).ids.size,
  0,
  "real ids are kept",
);
console.log("component-editor-fields: ok");
