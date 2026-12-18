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
  type StructureResolver,
} from "../src/features/components/editorSamples";
import {
  projectComponentRecipe,
  recipeField,
} from "../src/features/components/recipeProjection";
import type { Structure } from "../src/features/structures/model";
import { isComponentLayer } from "../src/features/components/editorModel";
import { isStateAxisProperty } from "../src/features/components/interactionAxes";
import {
  allProperties,
  followSetting,
  includedPropertyId,
  STRUCTURE_SIZE_PROPERTY_ID,
  structureCatalog,
  structureSelection,
} from "../src/features/components/settings";
import {
  layerEntries,
  layerIssues,
} from "../src/features/components/composition";
import { SIZE_TERM_IDS } from "../src/features/taxonomy/variantVocabulary";
import { partNames } from "../src/features/components/recipeProjection";
import { fieldReader } from "../src/features/components/editorFields";
import { removeProperty } from "../src/features/components/propertyOperations";
import {
  addStyleLink,
  removeStyleLink,
  setStyleLinkSetting,
  styleBase,
} from "../src/features/components/styleLinks";
import type { ComposedStyle } from "../src/features/styles/model";
import {
  compressCells,
  exportComponentRecipe,
  presenceCondition,
} from "../src/features/components/recipeExport";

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
const total = editor.properties
  .filter((property) => !isStateAxisProperty(property))
  .reduce(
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

// Structure layers: an included option becomes a property of every sample;
// a fixed one does not; a broken setting is reported (D6).
const density = {
  id: "density",
  kind: "variant" as const,
  name: "Density",
  classification: {},
  defaultOptionId: "regular",
  options: [
    { id: "compact", name: "Compact", classification: {} },
    { id: "regular", name: "Regular", classification: {} },
  ],
};
const catalog = structureCatalog([
  { conceptId: "base", editor: { properties: [density] } },
  { conceptId: "bare" },
]);
assert.deepEqual(catalog("bare"), []);
assert.equal(catalog("missing"), undefined);
const withLayer = (settings: Record<string, unknown>) =>
  ({
    ...editor,
    layers: [
      ...editor.layers,
      {
        id: "shell",
        kind: "structureReference",
        structureId: "base",
        settings,
      },
    ],
  }) as typeof editor;
const includedId = includedPropertyId("shell", density.id);
const including = componentEditorSamples(
  record,
  withLayer({ [density.id]: { mode: "include" } }),
  recipe,
  { view: "design", catalog },
);
assert.equal(
  including.samples.filter((sample) => sample.column === "Density").length,
  2,
);
assert.equal(including.samples[0].selection[includedId], "regular");
assert.ok(!including.issues.some((issue) => issue.includes("Density")));
const fixed = componentEditorSamples(
  record,
  withLayer({ [density.id]: { mode: "fix", value: "compact" } }),
  recipe,
  { view: "grid", catalog },
);
assert.equal(grid.samples.length, fixed.samples.length);
assert.ok(fixed.samples.every((sample) => !(includedId in sample.selection)));
const broken = componentEditorSamples(
  record,
  withLayer({ [density.id]: { mode: "fix", value: "gone" } }),
  recipe,
  { view: "design", catalog },
);
assert.ok(broken.issues.some((issue) => issue.includes("fixes Density")));

// A local name renames the included property; its id stays the same.
const renamed = allProperties(
  withLayer({ [density.id]: { mode: "include", name: "Spacing" } }),
  catalog,
).find((property) => property.id === includedId);
assert.equal(renamed?.name, "Spacing");
const storedLayer = (setting: unknown) => ({
  id: "6f1d2c1e-3a4b-4c5d-8e6f-7a8b9c0d1e2f",
  kind: "structureReference",
  structureId: "0a1b2c3d-4e5f-4a6b-9c7d-8e9f0a1b2c3d",
  settings: { density: setting },
});
assert.ok(isComponentLayer(storedLayer({ mode: "include", name: "Spacing" })));
assert.ok(!isComponentLayer(storedLayer({ mode: "include", name: "" })));

// Follow: values are matched by name, then the choice reaches the structure.
const spacing = {
  id: "spacing",
  kind: "variant" as const,
  name: "spacing",
  classification: {},
  defaultOptionId: "loose",
  options: [
    { id: "tight", name: "compact", classification: {} },
    { id: "loose", name: "regular", classification: {} },
  ],
};
const follow = followSetting(spacing, density);
assert.deepEqual(follow, {
  mode: "follow",
  propertyId: "spacing",
  map: { tight: "compact", loose: "regular" },
});
const followLayer = withLayer({ [density.id]: follow }).layers.at(-1)!;
assert.equal(followLayer.kind, "structureReference");
if (followLayer.kind === "structureReference") {
  assert.deepEqual(
    structureSelection(followLayer, catalog, { spacing: "tight" }),
    { density: "compact" },
  );
  assert.deepEqual(structureSelection(followLayer, catalog, {}), {
    density: "regular",
  });
}
// A value with no match uses the structure default.
assert.deepEqual(
  followSetting(
    { ...spacing, options: [{ id: "x", name: "other", classification: {} }] },
    density,
  ),
  { mode: "follow", propertyId: "spacing", map: { x: "regular" } },
);

// Whole combined Styles: a link paints its parts as the lowest-priority base,
// picks entries fixed or by following a property, and never beats an edit.
const rootPath = layerEntries(editor.layers)[0].path;
const rootPart = partNames(record).get(rootPath.split("/").pop()!)!;
const fill = recipeField("fill");
const unstyled = {
  ...editor,
  differences: editor.differences.filter(
    (item) => !(item.layer === rootPath && item.field === fill),
  ),
};
const roleBackground = {
  id: "role-background",
  label: "Role background",
  options: [
    {
      id: "emphasis",
      kind: "variant",
      name: "Emphasis",
      classification: {},
      defaultOptionId: "subtle",
      options: [
        { id: "subtle", name: "Subtle", classification: {} },
        { id: "strong", name: "Strong", classification: {} },
      ],
    },
  ],
  parts: [
    {
      id: "background",
      kind: "background",
      links: { default: "subtle-publication", strong: "strong-token" },
    },
  ],
} as ComposedStyle;
const token = (id: string, value: string) => ({
  id,
  name: id,
  displayValue: value,
  value,
  ownerId: "styles",
  kind: "semantic" as const,
});
const styleContext = {
  styles: [roleBackground],
  publications: [
    {
      id: "subtle-publication",
      recipeId: "recipe",
      key: "subtle",
      rows: { light: "subtle-token" },
    },
  ],
  tokens: [token("subtle-token", "#eeeeee"), token("strong-token", "#0000ff")],
  modeKey: "light",
};
const linked = addStyleLink(unstyled, roleBackground.id, "link-1");
const styled = (data: typeof editor, selection = {}) =>
  componentEditorSamples(record, data, recipe, {
    view: "design",
    selection,
    styles: styleContext,
  }).samples[0];
const parts = (sample: { recipe: JsonObject }) =>
  sample.recipe.parts as Record<string, JsonObject>;
const firstFill = (sample: { recipe: JsonObject }) =>
  (parts(sample)[rootPart].props as JsonObject).fill as JsonObject[];

// No context, or no links: the recipe is the plain projection.
const plain = componentEditorSamples(record, linked, recipe, {
  view: "design",
}).samples[0];
assert.deepEqual(
  styled(unstyled).recipe,
  componentEditorSamples(record, unstyled, recipe, { view: "design" })
    .samples[0].recipe,
);
// The Style default paints the root fill below every authored entry.
const byDefault = styled(linked);
assert.deepEqual(firstFill(byDefault)[0], { value: "#eeeeee", priority: -1 });
assert.deepEqual(byDefault.issues, []);
// Unrelated parts are unchanged.
for (const [name, part] of Object.entries(parts(plain)))
  if (name !== rootPart) assert.deepEqual(parts(byDefault)[name], part);
// Fixing the option changes the painted value.
const strong = setStyleLinkSetting(linked, "link-1", "emphasis", {
  mode: "fix",
  value: "strong",
});
assert.deepEqual(firstFill(styled(strong))[0], {
  value: "#0000ff",
  priority: -1,
});
// Following a component property picks per variation.
const following = setStyleLinkSetting(linked, "link-1", "emphasis", {
  mode: "follow",
  propertyId: quiet.id,
  map: { true: "subtle", false: "strong" },
});
assert.equal(
  firstFill(styled(following, { [quiet.id]: true }))[0].value,
  "#eeeeee",
);
assert.equal(
  firstFill(styled(following, { [quiet.id]: false }))[0].value,
  "#0000ff",
);
// Removing the followed property clears the follow setting.
assert.deepEqual(removeProperty(following, quiet.id).styles?.[0].settings, {});
// Settings show the Style as the source; an authored edit still wins.
const base = styleBase(linked, {}, styleContext).fields;
const fromStyle = fieldReader(
  linked,
  rootPath,
  { kind: "all" },
  {},
  base,
)(fill);
assert.equal(fromStyle.source, "Role background");
assert.deepEqual(fromStyle.value, { value: "#eeeeee" });
const overridden = {
  ...linked,
  differences: [
    ...linked.differences,
    {
      id: "edit-fill",
      target: { kind: "all" as const },
      layer: rootPath,
      field: fill,
      value: { value: "#ff0000" },
    },
  ],
};
assert.deepEqual(
  fieldReader(overridden, rootPath, { kind: "all" }, {}, base)(fill).value,
  { value: "#ff0000" },
);
// A missing Style is reported, not drawn; removing the last link drops the key.
const missing = addStyleLink(unstyled, "gone", "link-2");
assert.ok(styled(missing).issues.includes("A linked Style no longer exists."));
assert.notEqual(
  JSON.stringify(styled(missing).recipe).includes('"priority":-1'),
  true,
);
assert.ok(!("styles" in removeStyleLink(linked, "link-1")));

// Structure layers: named Structure elements become recipe parts under the
// layer's part; each sample draws the resolved Structure values below every
// authored entry, and elements the Structure hides are not drawn.
const names = partNames(record);
const partId = (name: string) =>
  [...names].find(([, partName]) => partName === name)![0];
const rootId = rootPath.split("/").pop()!;
const iconElement = {
  id: "ic",
  kind: "workflowIcon",
  termId: "t",
  bindings: [],
  glyph: "Edit",
};
const textElement = { id: "tx", kind: "text", termId: "t", bindings: [] };
const description = { id: "desc", kind: "text", termId: "t", bindings: [] };
const module = { id: "mod", kind: "structureReference", structureId: "txt" };
const fakeStructures = {
  base: { conceptId: "base", elements: [iconElement, module] },
  txt: { conceptId: "txt", elements: [textElement, description] },
} as unknown as Record<string, Structure>;
const lookup = (id: string) => fakeStructures[id];
const structured = {
  ...editor,
  differences: [],
  styles: undefined,
  layers: [
    {
      id: rootId,
      kind: "structureReference" as const,
      structureId: "base",
      settings: {},
      parts: { ic: partId("icon"), "mod/tx": partId("label") },
    },
  ],
} as typeof editor;
const projected = projectComponentRecipe(record, structured, recipe, lookup);
const projectedParts = projected.recipe.parts as Record<string, JsonObject>;
assert.deepEqual(projectedParts[rootPart].children, ["icon", "label"]);
assert.ok(!("hold-icon" in projectedParts), "unnamed parts are removed");
assert.equal(projected.layerParts.get(`${rootPath}/mod/tx`), "label");
assert.ok(
  projectComponentRecipe(record, structured, recipe).issues.some((issue) =>
    issue.includes("Structure is unavailable"),
  ),
);
const resolve: StructureResolver = (_id, sampleSize) => {
  const small = sampleSize === "s";
  return {
    status: "ready",
    value: {
      structure: fakeStructures.base,
      size: sampleSize,
      resolved: { styles: { flexDirection: "row", gap: small ? 4 : 8 } },
      children: [
        // The small size hides the icon.
        ...(small ? [] : [{ element: iconElement, styles: { width: 16 } }]),
        {
          instance: module,
          composition: {
            structure: fakeStructures.txt,
            size: sampleSize,
            resolved: { styles: {} },
            children: [
              { element: textElement, styles: { fontSize: 14 } },
              ...(small ? [{ element: description, styles: {} }] : []),
            ],
            issues: [],
            warnings: [],
          },
        },
      ],
      issues: [],
      warnings: [],
    },
  } as unknown as ReturnType<StructureResolver>;
};
const drawn = componentEditorSamples(record, structured, recipe, {
  view: "design",
  structures: { lookup, resolve },
}).samples;
const mainParts = parts(drawn[0]);
const prop = (part: string, name: string) =>
  ((mainParts[part].props as JsonObject)[name] as JsonObject[])[0];
assert.deepEqual(prop(rootPart, "gap"), { value: 8, priority: -1 });
assert.deepEqual(prop("label", "fontSize"), { value: 14, priority: -1 });
assert.deepEqual(prop("icon", "width"), { value: 16, priority: -1 });
assert.deepEqual(drawn[0].issues, []);
// An authored edit stays after the Structure value, so it still wins.
const labelPath = `${rootPath}/mod/tx`;
const editedStructure = {
  ...structured,
  differences: [
    {
      id: "label-size",
      target: { kind: "all" as const },
      layer: labelPath,
      field: recipeField("fontSize"),
      value: { value: 20 },
    },
  ],
};
const editedLabel = parts(
  componentEditorSamples(record, editedStructure, recipe, {
    view: "design",
    structures: { lookup, resolve },
  }).samples[0],
).label.props as JsonObject;
assert.deepEqual(editedLabel.fontSize, [
  { value: 14, priority: -1 },
  { value: 20 },
]);
// Unrelated parts match the plain projection.
for (const [name, part] of Object.entries(projectedParts))
  if (![rootPart, "icon", "label"].includes(name))
    assert.deepEqual(mainParts[name], part);
// Another size resolves differently: a new gap, a hidden icon, and an
// unnamed element that is shown is reported.
const smallSample = drawn.find((sample) => sample.size === "s")!;
const smallParts = parts(smallSample);
assert.deepEqual(
  ((smallParts[rootPart].props as JsonObject).gap as JsonObject[])[0],
  { value: 4, priority: -1 },
);
assert.deepEqual(smallParts[rootPart].children, ["label"]);
assert.ok(smallSample.issues.some((issue) => issue.includes("no part name")));
// Show and hide: a `visible` difference hides a Structure element in the
// variations it targets. It is not a recipe value, so projection skips it.
const hideText = {
  id: "hide-text",
  kind: "boolean" as const,
  name: "hideText",
  defaultValue: false,
};
const hiding = {
  ...structured,
  properties: [...structured.properties, hideText],
  differences: [
    {
      id: "hide-label",
      target: { kind: "option" as const, propertyId: hideText.id, value: true },
      layer: labelPath,
      field: "visible",
      value: false,
    },
  ],
} as typeof editor;
const hidingSample = (value: boolean) =>
  componentEditorSamples(record, hiding, recipe, {
    view: "design",
    selection: { [hideText.id]: value },
    structures: { lookup, resolve },
  }).samples[0];
assert.deepEqual(parts(hidingSample(true))[rootPart].children, ["icon"]);
assert.deepEqual(parts(hidingSample(false))[rootPart].children, [
  "icon",
  "label",
]);
assert.deepEqual(hidingSample(true).issues, []);
assert.deepEqual(
  projectComponentRecipe(record, hiding, recipe, lookup).issues,
  [],
);
// A difference on a Structure element's path is not a missing layer.
assert.deepEqual(
  layerIssues(hiding, [{ conceptId: "base", name: "Base" }]),
  [],
);
assert.ok(
  layerIssues(
    { ...hiding, differences: [{ ...hiding.differences[0], layer: "/gone" }] },
    [{ conceptId: "base", name: "Base" }],
  ).length,
);

// Size comes from the Structure: its generated sizes are an option the
// component includes, optionally keeping only some of them.
const sizedCatalog = structureCatalog([
  {
    conceptId: "base",
    generation: {
      sizeTermIds: [SIZE_TERM_IDS.s, SIZE_TERM_IDS.m, SIZE_TERM_IDS.l],
    },
  },
]);
const structureSize = sizedCatalog("base")!.find(
  (property) => property.id === STRUCTURE_SIZE_PROPERTY_ID,
)!;
assert.equal(structureSize.kind, "variant");
if (structureSize.kind === "variant") {
  assert.deepEqual(
    structureSize.options.map((option) => option.name),
    ["s", "m", "l"],
  );
  assert.equal(structureSize.defaultOptionId, SIZE_TERM_IDS.m);
}
const sizedEditor = (setting: Record<string, unknown>) =>
  ({
    ...structured,
    layers: [
      {
        ...structured.layers[0],
        settings: { [STRUCTURE_SIZE_PROPERTY_ID]: setting },
      },
    ],
  }) as unknown as typeof editor;
const sizeId = includedPropertyId(rootId, STRUCTURE_SIZE_PROPERTY_ID);
const offered = allProperties(
  sizedEditor({
    mode: "include",
    optionIds: [SIZE_TERM_IDS.s, SIZE_TERM_IDS.m],
  }),
  sizedCatalog,
).find((property) => property.id === sizeId);
assert.ok(offered?.kind === "variant");
if (offered?.kind === "variant")
  assert.deepEqual(
    offered.options.map((option) => option.name),
    ["s", "m"],
  );
// The picked size is the size the Structure resolves at.
const atSize = (termId: string) =>
  (
    (
      parts(
        componentEditorSamples(
          record,
          sizedEditor({ mode: "include" }),
          recipe,
          {
            view: "design",
            catalog: sizedCatalog,
            selection: { [sizeId]: termId },
            structures: { lookup, resolve },
          },
        ).samples[0],
      )[rootPart].props as JsonObject
    ).gap as JsonObject[]
  )[0];
assert.deepEqual(atSize(SIZE_TERM_IDS.s), { value: 4, priority: -1 });
assert.deepEqual(atSize(SIZE_TERM_IDS.l), { value: 8, priority: -1 });
assert.ok(
  isComponentLayer({
    ...storedLayer({ mode: "include" }),
    parts: {
      "0a1b2c3d-4e5f-4a6b-9c7d-8e9f0a1b2c3d/6f1d2c1e-3a4b-4c5d-8e6f-7a8b9c0d1e2f":
        "6f1d2c1e-3a4b-4c5d-8e6f-7a8b9c0d1e2f",
    },
  }),
);
assert.ok(
  !isComponentLayer({
    ...storedLayer({ mode: "include" }),
    parts: { "": "x" },
  }),
);

// Saved recipe export: the same Structure and Style values the preview draws,
// written once as a default plus entries limited to the options they depend on.
type Drawn = {
  recipe: JsonObject;
  options: Record<string, string | boolean>;
  states?: string[];
};
const entryMatches = (when: unknown, sample: Drawn) => {
  if (when === undefined) return true;
  const condition = when as JsonObject;
  if (
    Object.keys(condition).some((key) => key !== "options" && key !== "states")
  )
    return false;
  const options = (condition.options ?? {}) as JsonObject;
  const states = (condition.states ?? []) as string[];
  return (
    Object.entries(options).every(([name, value]) =>
      Array.isArray(value)
        ? value.includes(sample.options[name])
        : sample.options[name] === value,
    ) && states.every((state) => (sample.states ?? []).includes(state))
  );
};
const conditionCount = (when: unknown) =>
  Object.keys(((when as JsonObject)?.options ?? {}) as JsonObject).length +
  (((when as JsonObject)?.states as string[] | undefined)?.length ?? 0);
// Spec order: higher priority, then more conditions, then the later entry.
const winner = (value: unknown, sample: Drawn) =>
  (Array.isArray(value) ? value : value === undefined ? [] : [value])
    .filter((entry) => entryMatches((entry as JsonObject).when, sample))
    .reduce<JsonObject | undefined>((best, entry) => {
      const next = entry as JsonObject;
      if (!best) return next;
      const rank = (item: JsonObject) => [
        Number(item.priority ?? 0),
        conditionCount(item.when),
      ];
      const [a, b] = [rank(best), rank(next)];
      return b[0] > a[0] || (b[0] === a[0] && b[1] >= a[1]) ? next : best;
    }, undefined);
const resolvedValue = (entry: JsonObject | undefined) => {
  if (!entry) return undefined;
  const { when: _when, priority: _priority, ...rest } = entry;
  void _when;
  void _priority;
  return rest;
};
const agrees = (
  exported: JsonObject,
  samples: readonly Drawn[],
  checked: readonly string[],
) => {
  for (const sample of samples)
    for (const name of checked) {
      // A part the Structure hides for this sample is not drawn.
      const sampleParts = sample.recipe.parts as Record<string, JsonObject>;
      const drawnParts = new Set(
        Object.values(sampleParts).flatMap((part) =>
          Array.isArray(part?.children) ? part.children : [],
        ),
      );
      if (name !== sample.recipe.root && !drawnParts.has(name)) continue;
      const own = (sampleParts[name]?.props ?? {}) as JsonObject;
      const out = ((exported.parts as Record<string, JsonObject>)[name]
        ?.props ?? {}) as JsonObject;
      for (const propName of new Set([
        ...Object.keys(own),
        ...Object.keys(out),
      ]))
        assert.deepEqual(
          resolvedValue(winner(out[propName], sample)),
          resolvedValue(winner(own[propName], sample)),
          `${name}.${propName} for ${JSON.stringify(sample.options)}`,
        );
    }
};
// Structures: the gap depends on size only, so one default plus a size entry.
const structureExport = exportComponentRecipe(record, structured, recipe, {
  structures: { lookup, resolve },
});
const structureGrid = componentEditorSamples(record, structured, recipe, {
  view: "grid",
  structures: { lookup, resolve },
}).samples;
assert.equal(structureExport.combinations, structureGrid.length);
const exportedGap = (
  (structureExport.recipe.parts as Record<string, JsonObject>)[rootPart]
    .props as JsonObject
).gap as JsonObject[];
assert.deepEqual(exportedGap[0], { value: 8, priority: -1 });
assert.deepEqual(exportedGap.slice(1), [
  { when: { options: { size: "s" } }, value: 4, priority: -1 },
]);
agrees(structureExport.recipe, structureGrid, [rootPart, "icon", "label"]);
// The icon is hidden only at size s, which one presence condition can say.
if (size.kind !== "variant") throw new Error("size is a variant property");
const shownSizes = size.options
  .filter((option) => option.name !== "s")
  .map((option) => option.name);
assert.deepEqual(structureExport.presentWhen, {
  icon: { options: { size: shownSizes } },
});
assert.ok(!structureExport.issues.some((issue) => issue.startsWith("icon:")));
for (const sample of structureGrid)
  assert.equal(
    entryMatches(structureExport.presentWhen.icon, sample),
    (
      (sample.recipe.parts as Record<string, JsonObject>)[rootPart]
        .children as string[]
    ).includes("icon"),
    `icon presence for ${JSON.stringify(sample.options)}`,
  );
// A part shown in a mix one all-of condition cannot say has no presence.
const cell = (a: string, b: string, value: boolean) => ({
  selection: { a, b },
  value,
});
assert.deepEqual(
  presenceCondition(
    [
      cell("1", "x", true),
      cell("1", "y", true),
      cell("2", "x", false),
      cell("2", "y", false),
    ],
    ["a", "b"],
  ),
  { a: ["1"] },
);
assert.equal(
  presenceCondition(
    [
      cell("1", "x", true),
      cell("1", "y", false),
      cell("2", "x", false),
      cell("2", "y", true),
    ],
    ["a", "b"],
  ),
  undefined,
);
// Same as: the label's min width follows the icon's Structure width, in the
// preview and the export, and follows it when the Structure changes.
const following16 = {
  ...structured,
  differences: [
    {
      id: "label-follows-icon",
      target: { kind: "all" as const },
      layer: labelPath,
      field: "prop:minWidth",
      value: { sameAs: { layer: `${rootPath}/ic`, prop: "width" } },
    },
  ],
} as typeof editor;
const minWidthOf = (resolver: StructureResolver) => {
  const sample = componentEditorSamples(record, following16, recipe, {
    view: "design",
    structures: { lookup, resolve: resolver },
  }).samples[0];
  const exported = exportComponentRecipe(record, following16, recipe, {
    structures: { lookup, resolve: resolver },
  });
  return {
    drawn: resolvedValue(
      winner(
        ((parts(sample).label.props as JsonObject).minWidth ??
          []) as JsonObject[],
        sample,
      ),
    ),
    exported: (
      (exported.recipe.parts as Record<string, JsonObject>).label
        .props as JsonObject
    ).minWidth,
    issues: exported.issues,
    rootGap: (
      (exported.recipe.parts as Record<string, JsonObject>)[rootPart]
        .props as JsonObject
    ).gap,
  };
};
const followsIcon = minWidthOf(resolve);
assert.deepEqual(followsIcon.drawn, { value: 16 });
assert.deepEqual(followsIcon.exported, [{ value: 16 }]);
assert.ok(
  followsIcon.issues.some((issue) =>
    issue.startsWith("label: its minWidth follows a part with no Structure"),
  ),
  "the small size hides the icon, so it has no width to follow",
);
assert.ok(!JSON.stringify(followsIcon.exported).includes("sameAs"));
const biggerIcon: StructureResolver = (id, sampleSize, selection) => {
  const result = resolve(id, sampleSize, selection);
  if (result.status !== "ready") return result;
  const value = structuredClone(result.value) as unknown as {
    children: { element?: { id: string }; styles?: JsonObject }[];
  };
  for (const child of value.children)
    if (child.element?.id === "ic") child.styles = { width: 20 };
  return { ...result, value } as unknown as ReturnType<StructureResolver>;
};
const followsBigger = minWidthOf(biggerIcon);
assert.deepEqual(followsBigger.drawn, { value: 20 });
assert.deepEqual(followsBigger.exported, [{ value: 20 }]);
assert.deepEqual(followsBigger.rootGap, followsIcon.rootGap);
// Without Structures nothing is followed, and no `sameAs` reaches the recipe.
const unresolvedLink = exportComponentRecipe(record, following16, recipe, {});
assert.ok(!JSON.stringify(unresolvedLink.recipe).includes("sameAs"));
// An authored edit still wins over the exported Structure value.
const editedExport = exportComponentRecipe(record, editedStructure, recipe, {
  structures: { lookup, resolve },
});
assert.deepEqual(
  (
    (editedExport.recipe.parts as Record<string, JsonObject>).label
      .props as JsonObject
  ).fontSize,
  [{ value: 14, priority: -1 }, { value: 20 }],
);
// Styles: a followed option gives one entry per variation and a row per token.
const styleExport = exportComponentRecipe(record, following, recipe, {
  styles: styleContext,
});
const styleGrid = componentEditorSamples(record, following, recipe, {
  view: "grid",
  styles: styleContext,
}).samples;
agrees(styleExport.recipe, styleGrid, [rootPart]);
assert.deepEqual(
  styleExport.styleRows.map((row) => [row.part, row.prop, row.tokenId]).sort(),
  [
    [rootPart, "fill", "strong-token"],
    [rootPart, "fill", "subtle-token"],
  ],
);
assert.equal(
  styleExport.styleRows.filter((row) => row.when === undefined).length,
  1,
);
assert.ok(
  styleExport.styleRows.every(
    (row) =>
      row.when === undefined ||
      Object.keys((row.when.options ?? {}) as JsonObject).join() === "isQuiet",
  ),
);
// A token change reaches the exported fill and leaves other parts alone.
const repainted = exportComponentRecipe(record, following, recipe, {
  styles: {
    ...styleContext,
    tokens: [
      token("subtle-token", "#dddddd"),
      token("strong-token", "#0000ff"),
    ],
  },
});
assert.notDeepEqual(repainted.recipe, styleExport.recipe);
for (const [name, part] of Object.entries(
  styleExport.recipe.parts as Record<string, JsonObject>,
))
  if (name !== rootPart)
    assert.deepEqual(
      (repainted.recipe.parts as Record<string, JsonObject>)[name],
      part,
    );
assert.ok(JSON.stringify(repainted.recipe).includes("#dddddd"));
// Without Structures or Styles the export is the plain projection.
assert.deepEqual(
  exportComponentRecipe(record, unstyled, recipe, {}).recipe,
  projectComponentRecipe(record, unstyled, recipe).recipe,
);
// A rule edit reaches the export: once small is not allowed, the small-only gap
// and hidden icon no longer force entries or issues, and other parts are unchanged.
if (size.kind !== "variant") throw new Error("size is a variant property");
const noSmall = {
  id: "no-small",
  when: {},
  require: {
    [size.id]: size.options
      .filter((option) => option.name !== "s")
      .map((option) => option.id),
  },
  severity: "error" as const,
  description: "Small is not offered.",
};
const ruled = exportComponentRecipe(
  record,
  { ...structured, notAllowed: [noSmall] },
  recipe,
  { structures: { lookup, resolve } },
);
const ruledParts = ruled.recipe.parts as Record<string, JsonObject>;
assert.ok(ruled.combinations < structureExport.combinations);
assert.deepEqual((ruledParts[rootPart].props as JsonObject).gap, [
  { value: 8, priority: -1 },
]);
assert.ok(!ruled.issues.some((issue) => issue.startsWith("icon:")));
for (const [name, part] of Object.entries(
  structureExport.recipe.parts as Record<string, JsonObject>,
))
  if (![rootPart, "icon", "label"].includes(name))
    assert.deepEqual(ruledParts[name], part);
// A Structure result change (a foundation or Base edit upstream) reaches the
// preview and the export together.
const wider: StructureResolver = (id, sampleSize, selection) => {
  const result = resolve(id, sampleSize, selection);
  if (result.status !== "ready" || sampleSize === "s") return result;
  return {
    ...result,
    value: {
      ...result.value,
      resolved: { styles: { ...result.value.resolved.styles, gap: 12 } },
    },
  } as ReturnType<StructureResolver>;
};
const widerExport = exportComponentRecipe(record, structured, recipe, {
  structures: { lookup, resolve: wider },
});
assert.deepEqual(
  (
    (widerExport.recipe.parts as Record<string, JsonObject>)[rootPart]
      .props as JsonObject
  ).gap,
  [
    { value: 12, priority: -1 },
    { when: { options: { size: "s" } }, value: 4, priority: -1 },
  ],
);
agrees(
  widerExport.recipe,
  componentEditorSamples(record, structured, recipe, {
    view: "grid",
    structures: { lookup, resolve: wider },
  }).samples,
  [rootPart, "icon", "label"],
);
for (const name of ["icon", "label"])
  assert.deepEqual(
    (widerExport.recipe.parts as Record<string, JsonObject>)[name],
    (structureExport.recipe.parts as Record<string, JsonObject>)[name],
  );
// compressCells: a value with no entry in some variation is a reported gap.
assert.deepEqual(
  compressCells(
    [
      { selection: { a: "1", b: true }, value: "x" },
      { selection: { a: "1", b: false }, value: "x" },
      { selection: { a: "2", b: true }, value: "y" },
      { selection: { a: "2", b: false }, value: undefined },
    ],
    ["a", "b"],
    { a: "1", b: true },
  ),
  {
    entries: [
      { conditions: {}, value: "x" },
      { conditions: { a: "2", b: true }, value: "y" },
    ],
    gap: true,
  },
);

console.log("component-editor-samples passed");
