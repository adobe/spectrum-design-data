// Copyright 2026 Adobe. All rights reserved.
// Design-data import and recipe export for the component editor: every
// repository component round-trips unchanged, and an edit changes only the
// recipe entries it owns. An identical recipe draws an identical scene, so
// the WebAssembly renderer is not run here.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import {
  createComponent,
  type ComponentDeclaration,
  type JsonObject,
} from "../src/features/components/model";
import { importComponent } from "../src/features/components/importer";
import {
  projectComponentRecipe,
  recipeField,
} from "../src/features/components/recipeProjection";
import { isComponentEditorData } from "../src/features/components/editorModel";
import { removeLayer } from "../src/features/components/composition";

const data = fileURLToPath(
  new URL("../../../packages/design-data/", import.meta.url),
);
const read = (path: string) =>
  JSON.parse(readFileSync(join(data, path), "utf8"));
let counter = 0;
const newId = () =>
  `00000000-0000-4000-8000-${String(++counter).padStart(12, "0")}`;
const load = (name: string) => {
  const record = createComponent(
    read(`components/${name}.json`) as ComponentDeclaration,
  );
  const recipe = read(`visuals/${name}.json`) as JsonObject;
  return { record, recipe, imported: importComponent(record, recipe, newId) };
};

// Every component with a recipe round-trips to the same file.
let checked = 0;
for (const file of readdirSync(join(data, "visuals"))) {
  const name = file.replace(/\.json$/, "");
  if (!existsSync(join(data, `components/${name}.json`))) continue;
  const { record, recipe, imported } = load(name);
  assert.ok(isComponentEditorData(imported.editor), `${name}: stored shape`);
  const { recipe: projected } = projectComponentRecipe(
    record,
    imported.editor,
    recipe,
  );
  if (JSON.stringify(projected) !== JSON.stringify(recipe)) {
    const before = (recipe.parts ?? {}) as Record<string, JsonObject>;
    const after = (projected.parts ?? {}) as Record<string, JsonObject>;
    const part = Object.keys({ ...before, ...after }).find(
      (key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]),
    );
    assert.fail(
      `${name}: round trip changed ${part ?? "the top level"}\n` +
        `before ${JSON.stringify(part ? before[part] : { ...recipe, parts: null })}\n` +
        `after  ${JSON.stringify(part ? after[part] : { ...projected, parts: null })}`,
    );
  }
  checked++;
}
assert.ok(checked > 50, `only ${checked} components were checked`);

// Action button: layers, properties and differences come from the data.
const { record, recipe, imported } = load("action-button");
const { editor } = imported;
const ids = record.identities.parts;
const container = editor.layers[0];
assert.equal(container.kind, "layout");
assert.equal(container.id, ids.container);
assert.deepEqual(
  container.kind === "layout" && container.children.map((layer) => layer.kind),
  ["workflowIcon", "visual", "text", "uiIcon"],
);
assert.equal(editor.layers[1].id, ids["focus-indicator"]);
assert.ok(
  editor.properties.some(
    (item) => item.name === "hideLabel" && item.kind === "boolean",
  ),
);
assert.ok(!editor.properties.some((item) => item.name === "staticColor"));
assert.ok(imported.issues.some((issue) => issue.includes("staticColor")));
const containerPath = `/${ids.container}`;
const padding = editor.differences.filter(
  (item) =>
    item.layer === containerPath &&
    item.field === recipeField("paddingInlineStart"),
);
assert.deepEqual(
  padding.map((item) => item.target.kind),
  ["all", "option"],
);

const parts = (value: JsonObject) => value.parts as Record<string, JsonObject>;
const props = (value: JsonObject, part: string) =>
  parts(value)[part].props as JsonObject;

// Changing one difference changes only that recipe entry.
const changed = structuredClone(editor);
const first = changed.differences.find((item) => item.id === padding[0].id)!;
first.value = { value: 12 };
const edited = projectComponentRecipe(record, changed, recipe).recipe;
const startBefore = props(recipe, "container")
  .paddingInlineStart as JsonObject[];
const startAfter = props(edited, "container")
  .paddingInlineStart as JsonObject[];
assert.deepEqual(startAfter[0], { value: 12 });
assert.deepEqual(startAfter[1], startBefore[1]);
assert.deepEqual(
  { ...parts(edited), container: null },
  { ...parts(recipe), container: null },
);

// A new option difference is added after the existing entries.
const added = structuredClone(editor);
const quiet = added.properties.find((item) => item.name === "isQuiet")!;
added.differences.push({
  id: newId(),
  target: { kind: "option", propertyId: quiet.id, value: true },
  layer: containerPath,
  field: recipeField("paddingInlineStart"),
  value: { value: 2 },
});
const withAdded = props(
  projectComponentRecipe(record, added, recipe).recipe,
  "container",
).paddingInlineStart as JsonObject[];
assert.deepEqual(withAdded.at(-1), {
  when: { options: { isQuiet: true } },
  value: 2,
});
assert.equal(withAdded.length, startBefore.length + 1);

// State-based entries stay when the editor removes its own entries.
const cleared = structuredClone(editor);
cleared.differences = [];
const labelColor = props(
  projectComponentRecipe(record, cleared, recipe).recipe,
  "label",
).color;
assert.deepEqual(labelColor, props(recipe, "label").color);

// Removing a layer removes its part and its place in the parent.
const removed = projectComponentRecipe(
  record,
  removeLayer(editor, `${containerPath}/${ids["hold-icon"]}`),
  recipe,
).recipe;
assert.ok(!("hold-icon" in parts(removed)));
assert.deepEqual(parts(removed).container.children, [
  "icon",
  "progress",
  "label",
]);

console.log(
  `Component editor recipe round trip passed for ${checked} components.`,
);
