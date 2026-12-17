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
import { placeOnStructure } from "../src/features/components/structurePlacement";
import { structureElementEntries } from "../src/features/components/structureParts";
import type { Structure } from "../src/features/structures/model";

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

// Action button on the shipped Base Structure: Base's icon, text label and
// hold icon carry the component's parts, and every authored entry is kept.
// Base has no progress element, so the progress layer sits beside the
// Structure and keeps its place in the container's recipe.
const structures = JSON.parse(
  readFileSync(
    fileURLToPath(
      new URL("../data/studio/structures/structures.json", import.meta.url),
    ),
    "utf8",
  ),
) as Structure[];
const lookupStructure = (id: string) =>
  structures.find((item) => item.conceptId === id);
const BASE = "308a6950-fb02-4e75-bf54-046a7c5f2fa6";
const baseParts = {
  "3698b347-b9ce-4169-971f-65be14613b8d": ids.icon,
  "c664f132-52a1-4f10-8017-7a6a07e3149a/74d52e1c-4358-4f80-811c-77f5dc57b84e":
    ids.label,
  "79fadbc7-c74e-4852-ac7c-dae958ed8419": ids["hold-icon"],
};
assert.ok(lookupStructure(BASE), "Base is shipped");
// The part pickers list every element Base draws, nested ones by their path.
const entryKeys = structureElementEntries(
  lookupStructure(BASE)!,
  lookupStructure,
).map((entry) => entry.key);
for (const key of Object.keys(baseParts))
  assert.ok(entryKeys.includes(key), `Base lists element ${key}`);
const onBase = placeOnStructure(editor, ids.container, BASE, baseParts);
assert.deepEqual(
  onBase.layers.map((layer) => layer.id),
  [ids.container, ids.progress, ids["focus-indicator"]],
  "Progress, which Base does not draw, moves out beside the Structure.",
);
assert.equal(onBase.differences.length, editor.differences.length);
assert.ok(isComponentEditorData(onBase), "Base layer: stored shape");
const based = projectComponentRecipe(record, onBase, recipe, lookupStructure);
assert.deepEqual(parts(based.recipe).container.children, [
  "icon",
  "progress",
  "label",
  "hold-icon",
]);
assert.deepEqual(
  {
    ...based.recipe,
    parts: { ...parts(based.recipe), container: null },
  },
  { ...recipe, parts: { ...parts(recipe), container: null } },
);
assert.deepEqual(
  { ...parts(based.recipe).container, children: null },
  { ...parts(recipe).container, children: null },
);
assert.equal(
  based.layerParts.get(`${containerPath}/${Object.keys(baseParts)[1]}`),
  "label",
);

console.log(
  `Component editor recipe round trip passed for ${checked} components.`,
);
