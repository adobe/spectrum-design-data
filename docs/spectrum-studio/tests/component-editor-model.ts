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
  insertLayer,
  layerIssues,
  moveLayer,
  removeLayer,
  renameLayer,
} from "../src/features/components/composition";
import {
  allProperties,
  includedPropertyId,
  settingIssues,
  structureSelection,
  type StructureCatalog,
} from "../src/features/components/settings";
import {
  combinations,
  defaultSelection,
  isAllowed,
  notAllowedIssues,
} from "../src/features/components/constraints";
import { exceptionIssues } from "../src/features/components/differences";
import {
  fieldKey,
  resolveDifferences,
} from "../src/features/components/resolve";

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

console.log("component editor model: ok");
