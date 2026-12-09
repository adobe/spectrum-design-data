// Copyright 2026 Adobe. All rights reserved.
// Editor data -> renderer samples: one shared projected recipe, the Design
// view's sample and option rows, the Grid's combinations, blocked cells, and
// an edit that reaches every sample through the recipe.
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
  GRID_LIMIT,
} from "../src/features/components/editorSamples";
import { recipeField } from "../src/features/components/recipeProjection";

const data = fileURLToPath(
  new URL("../../../packages/design-data/", import.meta.url),
);
const read = (path: string) =>
  JSON.parse(readFileSync(join(data, path), "utf8"));
const record = createComponent(
  read("components/action-button.json") as ComponentDeclaration,
);
const recipe = read("visuals/action-button.json") as JsonObject;

// No saved editor data: import it, with stable ids between calls.
const first = componentEditorData(record, recipe);
assert.equal(first.imported, true);
assert.deepEqual(componentEditorData(record, recipe).editor, first.editor);
assert.equal(
  componentEditorData({ ...record, editor: first.editor }).imported,
  false,
);
assert.deepEqual(componentEditorData(record).editor.layers, []);

const { editor } = first;
const size = editor.properties.find((property) => property.name === "size")!;
const quiet = editor.properties.find(
  (property) => property.name === "isQuiet",
)!;
assert.ok(size && size.kind === "variant" && quiet && quiet.kind === "boolean");

// Design view: the main sample, then one row per option value.
const design = componentEditorSamples(record, editor, recipe, {
  view: "design",
  selection: { [quiet.id]: true },
});
assert.equal(design.samples[0].key, "main");
assert.equal(design.samples[0].options.isQuiet, true);
assert.equal(design.samples[0].size, size.defaultOptionId);
const rows = design.samples.slice(1);
assert.equal(
  rows.filter((sample) => sample.column === "size").length,
  size.options.length,
);
const small = rows.find((sample) => sample.key === `${size.id}=s`)!;
assert.equal(small.size, "s");
assert.equal(
  small.options.isQuiet,
  true,
  "rows keep the other previewed choices",
);
// One projection is shared by every sample.
assert.ok(
  design.samples.every((sample) => sample.recipe === design.samples[0].recipe),
);
// An unedited import projects to the repository recipe.
assert.deepEqual(design.samples[0].recipe, recipe);

// An edit for all variations reaches every sample's recipe.
const container = editor.differences.find((item) =>
  item.field.startsWith("prop:"),
)!;
const edited = {
  ...editor,
  differences: [
    ...editor.differences,
    {
      id: "edit-1",
      target: { kind: "all" as const },
      layer: container.layer,
      field: recipeField("opacity"),
      value: { value: 0.5 },
    },
  ],
};
const after = componentEditorSamples(record, edited, recipe, {
  view: "design",
});
assert.notDeepEqual(after.samples[0].recipe, recipe);
assert.ok(
  JSON.stringify(after.samples[3].recipe).includes('"opacity":{"value":0.5}'),
);
// The base recipe is not changed by projection.
assert.ok(!JSON.stringify(recipe).includes('"opacity":{"value":0.5}'));

// Grid: every combination, blocked ones flagged.
const rule = {
  id: "quiet-small",
  when: { [quiet.id]: true },
  require: { [size.id]: ["m"] },
  severity: "error" as const,
  description: "Quiet buttons are medium only.",
};
const grid = componentEditorSamples(
  record,
  { ...editor, notAllowed: [rule] },
  recipe,
  { view: "grid" },
);
const total = editor.properties.reduce(
  (count, property) =>
    count * (property.kind === "boolean" ? 2 : property.options.length),
  1,
);
assert.equal(grid.samples.length, Math.min(total, GRID_LIMIT));
const blocked = grid.samples.find((sample) => sample.blocked)!;
assert.equal(blocked.selection[quiet.id], true);
assert.notEqual(blocked.selection[size.id], "m");
assert.deepEqual(blocked.issues, ["Quiet buttons are medium only."]);
assert.ok(
  grid.samples.some(
    (sample) => !sample.blocked && sample.selection[quiet.id] === true,
  ),
);

// Large Grids are capped with an issue.
const many = {
  ...editor,
  properties: [
    ...editor.properties,
    ...Array.from({ length: 6 }, (_, index) => ({
      id: `extra-${index}`,
      kind: "boolean" as const,
      name: `extra${index}`,
      defaultValue: false,
    })),
  ],
};
const capped = componentEditorSamples(record, many, recipe, { view: "grid" });
assert.equal(capped.samples.length, GRID_LIMIT);
assert.ok(capped.issues.some((issue) => issue.includes(`first ${GRID_LIMIT}`)));

console.log("component-editor-samples passed");
