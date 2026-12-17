// Copyright 2026 Adobe. All rights reserved.
// Component editor model (docs/component-model.md, section 4): stored shape,
// layers, structure settings, not-allowed rules, exceptions and precedence.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { OptionProperty } from "../src/features/option-groups/model";
import {
  EMPTY_COMPONENT_EDITOR,
  isComponentEditorData,
  type ComponentEditorData,
  type LayoutLayer,
  type StructureLayer,
} from "../src/features/components/editorModel";
import {
  assertComponentEditorSources,
  findLayer,
  insertLayer,
  layerIssues,
  moveLayer,
  removeLayer,
  renameLayer,
} from "../src/features/components/composition";
import {
  allProperties,
  includedPropertyId,
  setStructureSetting,
  setStructurePart,
  settingIssues,
  structureSelection,
  type StructureCatalog,
} from "../src/features/components/settings";
import { fieldLabel } from "../src/features/components/editorFields";
import { recipeField } from "../src/features/components/recipeProjection";
import { STRUCTURE_TERM_IDS as terms } from "../src/features/structures/vocabulary";
import {
  applyLayerControlChanges,
  layerControlFields,
  layerSlots,
  ownControlledFields,
} from "../src/views/components/layerControls";
import {
  combinations,
  defaultSelection,
  isAllowed,
  isSimpleRule,
  notAllowedIssues,
  notAllowedRule,
} from "../src/features/components/constraints";
import { exceptionIssues } from "../src/features/components/differences";
import {
  fieldKey,
  resolveDifferences,
} from "../src/features/components/resolve";
import {
  duplicateVariantOption,
  makeVariantOptionDefault,
  removeBooleanProperty,
  removeProperty,
  removeVariantOption,
} from "../src/features/components/propertyOperations";

const uid = () => randomUUID();
const size: OptionProperty = {
  id: "size",
  kind: "variant",
  name: "Size",
  classification: {},
  defaultOptionId: "m",
  options: ["s", "m", "l"].map((id) => ({ id, name: id, classification: {} })),
};
const quiet: OptionProperty = {
  id: "quiet",
  kind: "boolean",
  name: "Quiet",
  defaultValue: false,
};
const label: OptionProperty = {
  id: "label",
  kind: "boolean",
  name: "Show label",
  defaultValue: true,
};
const icon: OptionProperty = {
  id: "icon",
  kind: "boolean",
  name: "Show icon",
  defaultValue: false,
};

const baseId = uid();
const accessoryId = uid();
let baseOptions: OptionProperty[] = [
  { ...size, id: "density" },
  { id: "rounded", kind: "boolean", name: "Rounded", defaultValue: true },
];
const catalog: StructureCatalog = (id) =>
  id === baseId ? baseOptions : id === accessoryId ? [] : undefined;

const base: StructureLayer = {
  id: uid(),
  kind: "structureReference",
  structureId: baseId,
  name: "Base",
  settings: {
    density: {
      mode: "follow",
      propertyId: "size",
      map: { s: "s", m: "m", l: "l" },
    },
    rounded: { mode: "include" },
  },
};
const accessory: StructureLayer = {
  id: uid(),
  kind: "structureReference",
  structureId: accessoryId,
  settings: {},
};
const field: LayoutLayer = {
  id: uid(),
  kind: "layout",
  name: "Field",
  direction: "horizontal",
  children: [],
};

// Stored shape: accepted when well formed, rejected on unknown keys.
let editor: ComponentEditorData = {
  ...EMPTY_COMPONENT_EDITOR,
  properties: [size, quiet, label, icon],
};
assert.ok(isComponentEditorData(EMPTY_COMPONENT_EDITOR));
assert.equal(
  isComponentEditorData({ ...EMPTY_COMPONENT_EDITOR, extra: [] }),
  false,
);
assert.equal(
  isComponentEditorData({
    ...EMPTY_COMPONENT_EDITOR,
    layers: [{ ...field, booleanId: "x" }],
  }),
  false,
  "Layers carry no Boolean binding.", // D12, E9: visibility is a difference
);
// Style links: fix or follow per Style option group, never include.
const styleLink = (settings: unknown, paints?: unknown) => ({
  ...EMPTY_COMPONENT_EDITOR,
  styles: [
    {
      id: uid(),
      styleId: uid(),
      settings,
      ...(paints !== undefined && { paints }),
    },
  ],
});
assert.ok(
  isComponentEditorData(
    styleLink({ emphasis: { mode: "fix", value: "strong" } }, { part: ["/a"] }),
  ),
);
assert.equal(
  isComponentEditorData(styleLink({ emphasis: { mode: "include" } })),
  false,
);
assert.equal(isComponentEditorData(styleLink({}, { part: ["a"] })), false);

// Layers: number field is a layout wrapping two structures (E9).
editor = insertLayer(editor, null, 0, field);
editor = insertLayer(editor, `/${field.id}`, 0, base);
editor = insertLayer(editor, `/${field.id}`, 1, accessory);
assert.throws(() => insertLayer(editor, null, 0, base), /already uses/);
assert.throws(
  () =>
    insertLayer(editor, `/${field.id}/${base.id}`, 0, { ...field, id: uid() }),
  /Only a layout/,
);
assert.ok(isComponentEditorData(editor));
assert.deepEqual(
  layerIssues(editor, [
    { conceptId: baseId, name: "Base" },
    { conceptId: accessoryId, name: "Accessory" },
  ]),
  [],
);
assert.equal(
  layerIssues(editor, [{ conceptId: baseId, name: "Base" }]).length,
  1,
);
assert.match(
  layerIssues(editor, [
    { conceptId: baseId, name: "Base" },
    { conceptId: accessoryId, name: "Accessory", parentStructureId: baseId },
  ]).join(" "),
  /layout inside another structure/,
);

const basePath = `/${field.id}/${base.id}`;
const padding = uid();
editor = {
  ...editor,
  differences: [
    {
      id: padding,
      target: { kind: "all" },
      layer: basePath,
      field: "slot:paddingStart",
      value: 12,
    },
  ],
};
editor = moveLayer(editor, basePath, null, 0);
assert.equal(
  editor.differences[0].layer,
  `/${base.id}`,
  "The design follows a moved layer.",
);
assert.throws(
  () => moveLayer(editor, `/${field.id}`, `/${field.id}`, 0),
  /inside itself/,
);
assert.throws(() => renameLayer(editor, `/${field.id}`, " "), /name/);
assert.equal(removeLayer(editor, `/${base.id}`).differences.length, 0);
editor = moveLayer(editor, `/${base.id}`, `/${field.id}`, 0);

// Structure settings (D6): include, follow and an upstream change.
const properties = allProperties(editor, catalog);
const roundedId = includedPropertyId(base.id, "rounded");
assert.deepEqual(
  properties.map((property) => property.id),
  ["size", "quiet", "label", "icon", roundedId],
);
assert.deepEqual(
  structureSelection(base, catalog, { size: "l", [roundedId]: false }),
  { density: "l", rounded: false },
);
assert.deepEqual(structureSelection(base, catalog, {}), {
  density: "m",
  rounded: true,
});
baseOptions = [
  ...baseOptions,
  { id: "outline", kind: "boolean", name: "Outline", defaultValue: false },
];
const withOutline = {
  ...base,
  settings: { ...base.settings, outline: { mode: "include" } },
} as StructureLayer;
assert.ok(
  allProperties({ ...editor, layers: [withOutline] }, catalog).some(
    (property) => property.id.endsWith(".outline"),
  ),
  "A new structure option reaches the component.",
);
baseOptions = baseOptions.filter((property) => property.id !== "rounded");
assert.ok(
  !allProperties(editor, catalog).some((property) => property.id === roundedId),
);
assert.equal(
  settingIssues(editor, catalog).length,
  1,
  "A removed structure option is reported.",
);
baseOptions = baseOptions.filter((property) => property.id !== "outline");
baseOptions = [
  ...baseOptions,
  { id: "rounded", kind: "boolean", name: "Rounded", defaultValue: true },
];

// Not allowed (E8): quiet cannot be large; an icon-only button needs an icon.
const quietSmall = {
  id: uid(),
  when: { quiet: true },
  require: { size: ["s", "m"] },
  severity: "error" as const,
};
const needsContent = {
  id: uid(),
  when: { label: false },
  require: { icon: [true] },
  severity: "advisory" as const,
};
editor = { ...editor, notAllowed: [quietSmall, needsContent] };
assert.equal(combinations(editor.properties).length, 3 * 2 * 2 * 2);
assert.deepEqual(defaultSelection(editor.properties), {
  size: "m",
  quiet: false,
  label: true,
  icon: false,
});
assert.equal(
  isAllowed(editor.notAllowed, {
    size: "l",
    quiet: true,
    label: true,
    icon: false,
  }).allowed,
  false,
);
const advisory = isAllowed(editor.notAllowed, {
  size: "m",
  quiet: false,
  label: false,
  icon: false,
});
assert.ok(advisory.allowed && advisory.advisory.length === 1);
assert.deepEqual(notAllowedIssues(editor.notAllowed, editor.properties), []);
assert.equal(
  notAllowedIssues(editor.notAllowed, [size, quiet, label]).length,
  1,
);

// Exceptions (D2, D25): named, reasoned, at least two conditions, reachable.
const iconOnly = {
  id: uid(),
  name: "Icon only",
  reason: "Square padding.",
  when: { label: false, icon: true },
};
editor = { ...editor, exceptions: [iconOnly] };
assert.deepEqual(exceptionIssues(editor, editor.properties), []);
const issuesFor = (exception: ComponentEditorData["exceptions"][number]) =>
  exceptionIssues({ ...editor, exceptions: [exception] }, editor.properties);
assert.match(
  issuesFor({ ...iconOnly, when: { label: false } }).join(),
  /two conditions/,
);
assert.match(issuesFor({ ...iconOnly, reason: "" }).join(), /reason/);
assert.match(
  issuesFor({ ...iconOnly, when: { quiet: true, size: "l" } }).join(),
  /can no longer happen/,
);
assert.match(
  issuesFor({
    ...iconOnly,
    when: { quiet: true, size: "s", label: false, icon: true },
  }).join(),
  /simpler design/,
);
assert.match(
  issuesFor({ ...iconOnly, when: { label: false, size: "xl" } }).join(),
  /no longer exists/,
);

// Precedence (D4): option beats all, exception beats option, priority beats both.
const basePadding = new Map([[fieldKey(basePath, "slot:paddingStart"), 8]]);
const quietPadding = uid();
const iconPadding = uid();
editor = {
  ...editor,
  differences: [
    {
      id: padding,
      target: { kind: "all" },
      layer: basePath,
      field: "slot:paddingStart",
      value: 12,
    },
    {
      id: iconPadding,
      target: { kind: "exception", exceptionId: iconOnly.id },
      layer: basePath,
      field: "slot:paddingStart",
      value: 6,
    },
    {
      id: quietPadding,
      target: { kind: "option", propertyId: "quiet", value: true },
      layer: basePath,
      field: "slot:paddingStart",
      value: 10,
    },
  ],
};
assert.ok(isComponentEditorData(editor));
const key = fieldKey(basePath, "slot:paddingStart");
const at = (selection: Record<string, string | boolean>, data = editor) =>
  resolveDifferences(
    data,
    { ...defaultSelection(data.properties), ...selection },
    basePadding,
  );
assert.equal(
  resolveDifferences(EMPTY_COMPONENT_EDITOR, {}, basePadding).fields.get(key)
    ?.value,
  8,
);
assert.equal(at({}).fields.get(key)?.value, 12);
assert.deepEqual(at({ quiet: true }).fields.get(key), {
  value: 10,
  differenceId: quietPadding,
  overridden: [padding],
});
assert.deepEqual(
  at({ quiet: true, label: false, icon: true }).fields.get(key)?.value,
  6,
);
const pinned = {
  ...editor,
  differences: editor.differences.map((difference) =>
    difference.id === padding ? { ...difference, priority: 1 } : difference,
  ),
};
assert.equal(
  at({ quiet: true, label: false, icon: true }, pinned).fields.get(key)?.value,
  12,
);
const clash = {
  ...editor,
  differences: [
    ...editor.differences,
    {
      id: uid(),
      target: { kind: "option" as const, propertyId: "size", value: "s" },
      layer: basePath,
      field: "slot:paddingStart",
      value: 4,
    },
  ],
};
const clashed = at({ quiet: true, size: "s" }, clash);
assert.equal(clashed.fields.get(key)?.value, 4, "The later entry wins a tie.");
assert.equal(
  clashed.issues.length,
  1,
  "A tie with different values is reported.",
);

// Property operations remove every stored reference to what they delete.
{
  const follower: StructureLayer = {
    id: uid(),
    kind: "structureReference",
    structureId: baseId,
    settings: {
      density: { mode: "follow", propertyId: "size", map: { s: "s", l: "l" } },
      rounded: { mode: "fix", value: true },
    },
  };
  const exceptionId = uid();
  const named = new Map<string, string>();
  const idOf = (name: string) => {
    if (!named.has(name)) named.set(name, uid());
    return named.get(name)!;
  };
  const nameOf = (value: string) =>
    [...named].find(([, id]) => id === value)?.[0] ?? value;
  const data: ComponentEditorData = {
    layers: [follower],
    properties: [size, quiet],
    differences: [
      {
        id: idOf("all"),
        target: { kind: "all" },
        layer: `/${follower.id}`,
        field: "slot:gap",
        value: 2,
      },
      {
        id: idOf("small"),
        target: { kind: "option", propertyId: "size", value: "s" },
        layer: `/${follower.id}`,
        field: "slot:gap",
        value: 1,
      },
      {
        id: idOf("quiet"),
        target: { kind: "option", propertyId: "quiet", value: true },
        layer: `/${follower.id}`,
        field: "slot:gap",
        value: 0,
      },
      {
        id: idOf("exception"),
        target: { kind: "exception", exceptionId },
        layer: `/${follower.id}`,
        field: "slot:gap",
        value: 3,
      },
    ],
    exceptions: [
      {
        id: exceptionId,
        name: "Small quiet",
        reason: "Tight",
        when: { size: "s", quiet: true },
      },
    ],
    notAllowed: [
      {
        id: idOf("rule-when"),
        when: { size: "s" },
        require: { quiet: [false] },
        severity: "error",
      },
      {
        id: idOf("rule-require"),
        when: { quiet: true },
        require: { size: ["s", "m"] },
        severity: "advisory",
      },
      {
        id: idOf("rule-only-small"),
        when: { quiet: false },
        require: { size: ["s"] },
        severity: "advisory",
      },
    ],
  };
  assert.ok(isComponentEditorData(data));

  const noSmall = removeVariantOption(data, "size", "s");
  assert.deepEqual(
    (noSmall.properties[0] as typeof size).options.map((option) => option.id),
    ["m", "l"],
  );
  assert.deepEqual(
    noSmall.differences.map((difference) => nameOf(difference.id)),
    ["all", "quiet"],
    "The option's own and its exception's differences go; others stay.",
  );
  assert.deepEqual(noSmall.exceptions, []);
  assert.deepEqual(
    noSmall.notAllowed.map((rule) => [nameOf(rule.id), rule.require]),
    [["rule-require", { size: ["m"] }]],
    "Rules naming the option in `when` or leaving an empty list go.",
  );
  assert.deepEqual((noSmall.layers[0] as StructureLayer).settings.density, {
    mode: "follow",
    propertyId: "size",
    map: { l: "l" },
  });
  assert.ok(isComponentEditorData(noSmall));
  assert.throws(() => removeVariantOption(data, "size", "m"), /default/);

  const noQuiet = removeBooleanProperty(data, "quiet");
  assert.deepEqual(
    noQuiet.properties.map((property) => property.id),
    ["size"],
  );
  assert.deepEqual(
    noQuiet.differences.map((difference) => nameOf(difference.id)),
    ["all", "small"],
  );
  assert.deepEqual(noQuiet.exceptions, []);
  assert.deepEqual(noQuiet.notAllowed, []);
  assert.equal(
    (noQuiet.layers[0] as StructureLayer).settings.density?.mode,
    "follow",
    "Follow settings of other properties stay.",
  );
  assert.equal(
    (removeProperty(data, "size").layers[0] as StructureLayer).settings.density,
    undefined,
    "A follow setting of a removed property goes.",
  );

  const copied = duplicateVariantOption(
    data,
    "size",
    "s",
    { id: "xs", name: "xs", classification: {} },
    () => idOf("copy"),
  );
  assert.deepEqual(
    copied.differences.find((difference) => difference.id === idOf("copy"))
      ?.target,
    { kind: "option", propertyId: "size", value: "xs" },
  );
  assert.equal(copied.differences.length, data.differences.length + 1);

  const largeDefault = makeVariantOptionDefault(data, "size", "l");
  assert.equal(
    (largeDefault.properties[0] as typeof size).defaultOptionId,
    "l",
  );
  assert.deepEqual(largeDefault.differences, data.differences);
}

// The Not allowed form builds a design-data constraint, or explains the problem.
{
  const draft = {
    whenPropertyId: "quiet",
    whenValue: true,
    requirePropertyId: "size",
    allowed: ["s", "m"],
    severity: "error" as const,
    description: "  ",
  };
  const id = uid();
  const rule = notAllowedRule([size, quiet], draft, id);
  assert.deepEqual(rule, {
    id,
    when: { quiet: true },
    require: { size: ["s", "m"] },
    severity: "error",
  });
  assert.equal(isAllowed([rule], { size: "l", quiet: true }).allowed, false);
  assert.equal(isAllowed([rule], { size: "l", quiet: false }).allowed, true);
  assert.ok(isSimpleRule(rule));
  assert.throws(
    () => notAllowedRule([size, quiet], { ...draft, allowed: [] }, id),
    /at least one/,
  );
  assert.throws(
    () =>
      notAllowedRule([size, quiet], { ...draft, allowed: ["s", "m", "l"] }, id),
    /does nothing/,
  );
  assert.throws(
    () =>
      notAllowedRule(
        [size, quiet],
        { ...draft, requirePropertyId: "quiet" },
        id,
      ),
    /different property/,
  );
}

// Right panel: shared layout controls write differences for one target only.
{
  const path = `/${field.id}`;
  const gap = recipeField("gap");
  const small = { kind: "option" as const, propertyId: "size", value: "s" };
  const start: ComponentEditorData = {
    ...editor,
    differences: [
      {
        id: uid(),
        target: { kind: "all" },
        layer: path,
        field: gap,
        value: { value: 4 },
      },
    ],
  };
  assert.equal(fieldLabel(recipeField("fill")), "Background color");
  assert.equal(fieldLabel(recipeField("stroke")), "Border color");
  const slots = layerSlots(start, path, field);
  for (const slot of [
    "gap",
    "paddingTop",
    "paddingLeft",
    "radiusTopLeft",
    "radiusBottomRight",
  ])
    assert.ok(slots.includes(slot as never), `A layout shows ${slot}.`);
  let next = applyLayerControlChanges(
    start,
    path,
    small,
    {
      gap: { kind: "number", value: 8, unit: "px" },
      direction: terms.vertical,
    },
    uid,
  );
  assert.deepEqual(next.layers, start.layers, "Shared layers are unchanged.");
  const gapAt = (selection: Record<string, string>) =>
    resolveDifferences(next, selection).fields.get(fieldKey(path, gap))?.value;
  assert.deepEqual(gapAt({ size: "s" }), { value: 8 });
  assert.deepEqual(
    gapAt({ size: "m" }),
    { value: 4 },
    "Other options keep theirs.",
  );
  const shown = layerControlFields(next, path, slots, small, { size: "s" });
  assert.equal(shown.gap?.selectedKey, JSON.stringify({ value: 8 }));
  assert.equal(shown.direction?.selectedKey, terms.vertical);
  assert.deepEqual(
    ownControlledFields(next, path, small).sort(),
    [recipeField("direction"), gap].sort(),
  );
  const corner = { kind: "number" as const, value: 6, unit: "px" as const };
  next = applyLayerControlChanges(
    next,
    path,
    small,
    {
      radiusTopLeft: corner,
      radiusTopRight: corner,
      radiusBottomRight: corner,
      radiusBottomLeft: corner,
    },
    uid,
  );
  const fields = next.differences.map((item) => item.field);
  assert.ok(
    fields.includes(recipeField("cornerRadius")),
    "Four equal corners are one radius.",
  );
  assert.ok(!fields.includes(recipeField("cornerRadiusStartStart")));
  assert.equal(
    layerControlFields(next, path, slots, small, { size: "s" }).radiusTopLeft
      ?.selectedKey,
    JSON.stringify({ value: 6 }),
    "Each corner shows the shared radius.",
  );
  next = applyLayerControlChanges(next, path, small, { gap: null }, uid);
  assert.deepEqual(
    gapAt({ size: "s" }),
    { value: 4 },
    "Reset falls back to all variations.",
  );
}

// Right panel: a structure layer's options are fixed or included in place.
{
  const fixed = setStructureSetting(editor, basePath, "density", {
    mode: "fix",
    value: "s",
  });
  const layer = findLayer(fixed.layers, basePath) as StructureLayer;
  assert.deepEqual(layer.settings.density, { mode: "fix", value: "s" });
  assert.deepEqual(layer.settings.rounded, base.settings.rounded);
  assert.deepEqual(
    structureSelection(layer, catalog, { size: "l" }).density,
    "s",
  );
  const cleared = setStructureSetting(fixed, basePath, "density", undefined);
  assert.ok(
    !(
      "density" in
      (findLayer(cleared.layers, basePath) as StructureLayer).settings
    ),
  );
  assert.throws(
    () =>
      setStructureSetting(editor, `/${field.id}`, "density", {
        mode: "include",
      }),
    /Only a structure layer/,
  );
  // A part names one element at a time; clearing the last mapping removes
  // the map rather than storing an empty one.
  const first = setStructurePart(editor, basePath, "a", "part-1");
  const moved = setStructurePart(first, basePath, "b", "part-1");
  assert.deepEqual(
    (findLayer(moved.layers, basePath) as StructureLayer).parts,
    {
      b: "part-1",
    },
  );
  const none = setStructurePart(moved, basePath, "b", undefined);
  assert.ok(!("parts" in (findLayer(none.layers, basePath) as StructureLayer)));
  assert.throws(
    () => setStructurePart(editor, "/missing", "a", "part-1"),
    /no longer available/,
  );
}

// Source protection: a Structure (even inside a layout) or combined Style a
// component uses cannot be removed; unused sources and unrelated components pass.
{
  const styleId = uid();
  const using = {
    declaration: { displayName: "Number field" },
    editor: {
      ...EMPTY_COMPONENT_EDITOR,
      layers: [{ ...field, children: [accessory] }],
      styles: [{ id: uid(), styleId, settings: {} }],
    },
  };
  const unrelated = { declaration: { displayName: "Plain" } };
  const structures = [{ conceptId: accessoryId }];
  const styles = [{ id: styleId }];
  assertComponentEditorSources([using, unrelated], structures, styles);
  assertComponentEditorSources(
    [using],
    [...structures, { conceptId: baseId }],
    [...styles, { id: uid() }],
  );
  assert.throws(
    () => assertComponentEditorSources([using, unrelated], [], styles),
    /Number field uses this Structure/,
  );
  assert.throws(
    () => assertComponentEditorSources([using], structures, []),
    /Number field uses this Style/,
  );
  assertComponentEditorSources([unrelated], [], []);
}

console.log("component editor model: ok");
