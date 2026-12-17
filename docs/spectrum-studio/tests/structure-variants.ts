// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import {
  createBooleanProperty,
  createVariantProperty,
  mergeClassifications,
} from "../src/features/option-groups/model";
import {
  createStructure,
  structureSelection,
  isStructuresDocument,
  upgradeStructuresDocument,
  STRUCTURES_SCHEMA_VERSION,
  assignStructure,
  assertStructures,
  structureBindingId,
} from "../src/features/structures/model";
import {
  createElement,
  elementBindingId,
  elementLabel,
} from "../src/features/structures/elements";
import {
  booleanOverrideKey,
  describeStructureRule,
  structureRuleFacts,
  emptyStructureEditor,
  migrateEditorVisibilityBindings,
  resolveStructureOptions,
  reconcileVariantLayers,
  optionSlotChanges,
  EMPTY_STRUCTURE_PREVIEW,
  structureVariantIssues,
  normalizeStructureEditorAfterReset,
} from "../src/features/structures/variants";
import { STRUCTURE_TERM_IDS } from "../src/features/structures/vocabulary";
import { localRuleOwners } from "../src/features/logic/rulePresentation";
import { hasCustomElementTargets } from "../src/features/structures/elementResolution";
import { primitiveReferenceId } from "../src/features/tokens/primitiveIdentity";
import {
  SIZE_TERM_IDS,
  VARIANT_CATEGORY_IDS,
} from "../src/features/taxonomy/variantVocabulary";
import type { TaxonomyDocument } from "../src/features/taxonomy/model";
import {
  activeVariant,
  duplicateVariantOption,
  removeBooleanProperty,
  removeVariantOption,
  reorderLayers,
  renameVariantOption,
  restoreEditorRemoval,
  updateOptionOverrides,
  withScopedOverrides,
  planLayerInsertion,
  editorAfterLayerInsertion,
} from "../src/features/structures/variantOperations";
import { variantEditScope } from "../src/features/edit-session/editScope";

const structure = createStructure("Example");
const text = createElement("text");
const icon = createElement("workflowIcon");
const independent = createVariantProperty(
  "Other appearance",
  { [crypto.randomUUID()]: crypto.randomUUID() },
  [
    {
      name: "First",
      classification: { [crypto.randomUUID()]: crypto.randomUUID() },
    },
    {
      name: "Second",
      classification: { [crypto.randomUUID()]: crypto.randomUUID() },
    },
  ],
);
const boolean = createBooleanProperty("Has icon");
const category = crypto.randomUUID();
const property = createVariantProperty(
  "Icon position",
  { [crypto.randomUUID()]: crypto.randomUUID() },
  [
    { name: "Start", classification: { [category]: crypto.randomUUID() } },
    { name: "End", classification: { [category]: crypto.randomUUID() } },
  ],
);
const independentResult = resolveStructureOptions(
  {
    ...structure,
    elements: [icon],
    editor: {
      ...emptyStructureEditor(),
      properties: [property, independent],
      overrides: {
        [property.options[1].id]: {
          elements: {
            [icon.id]: {
              ...icon,
              bindings: [
                {
                  id: elementBindingId(icon.id, "size"),
                  slot: "size",
                  family: "size",
                  $ref: primitiveReferenceId("size", "example", 0),
                },
              ],
            },
          },
        },
        [independent.options[1].id]: {
          elements: { [icon.id]: { ...icon, glyph: "Add" } },
        },
      },
    },
  },
  {
    ...EMPTY_STRUCTURE_PREVIEW,
    options: {
      [property.id]: property.options[1].id,
      [independent.id]: independent.options[1].id,
    },
  },
);
assert.deepEqual(
  independentResult.issues,
  [],
  "Separate properties may change separate fields on the same leaf.",
);
assert.equal(
  independentResult.structure.elements?.[0].kind !== "structureReference" &&
    independentResult.structure.elements?.[0].bindings.length,
  1,
);
assert.equal(
  independentResult.structure.elements?.[0].kind !== "structureReference" &&
    independentResult.structure.elements?.[0].glyph,
  "Add",
);
const editor = emptyStructureEditor();
editor.properties = [property, boolean];
editor.overrides[property.options[1].id] = { order: [icon.id, text.id] };
editor.overrides[booleanOverrideKey(boolean.id, false)] = {
  priority: 1,
  visibility: { [icon.id]: false },
};
const authored = { ...structure, elements: [text, icon], editor };
const before = structuredClone(authored);
const preview = {
  ...EMPTY_STRUCTURE_PREVIEW,
  activePropertyId: property.id,
  options: { [property.id]: property.options[1].id },
};
const result = resolveStructureOptions(authored, preview);
assert.deepEqual(result.issues, []);
assert.deepEqual(
  result.structure.elements?.map((item) => item.id),
  [icon.id, text.id],
);
assert.deepEqual(authored, before, "Resolution cannot mutate authored data.");
const targeted = assignStructure(structuredClone(authored), {
  paddingLeft: { $ref: primitiveReferenceId("spacing", "example", 0) },
});
const paddingId = structureBindingId(targeted.conceptId, "paddingLeft");
const iconBindingId = elementBindingId(icon.id, "size");
targeted.elements = [
  text,
  {
    ...icon,
    bindings: [
      {
        id: iconBindingId,
        slot: "size",
        family: "size",
        $ref: primitiveReferenceId("size", "example", 0),
      },
    ],
  },
];
targeted.generation!.nameRef = {
  categoryId: VARIANT_CATEGORY_IDS.structure,
  termId: crypto.randomUUID(),
};
targeted.generation!.applications = [
  {
    id: crypto.randomUUID(),
    ruleId: "example",
    targets: { kind: "custom", bindingIds: [paddingId] },
    previewTargets: { kind: "custom", bindingIds: [iconBindingId] },
  },
];
targeted.editor!.overrides[property.options[1].id].slots = {
  paddingLeft: null,
};
const targetedBefore = structuredClone(targeted);
const hiddenTargets = resolveStructureOptions(targeted, {
  ...preview,
  booleans: { [boolean.id]: false },
}).structure;
assert.deepEqual(hiddenTargets.generation!.applications[0].targets, {
  kind: "custom",
  bindingIds: [],
});
assert.deepEqual(hiddenTargets.generation!.applications[0].previewTargets, {
  kind: "custom",
  bindingIds: [],
});
assert.equal(
  isStructuresDocument({
    schemaVersion: STRUCTURES_SCHEMA_VERSION,
    structures: [hiddenTargets],
  }),
  true,
);
assert.deepEqual(targeted, targetedBefore);
delete targeted.generation!.applications[0].previewTargets;
const legacyHidden = resolveStructureOptions(targeted, preview).structure;
assert.equal(
  isStructuresDocument({
    schemaVersion: STRUCTURES_SCHEMA_VERSION,
    structures: [legacyHidden],
  }),
  true,
);
assert.deepEqual(legacyHidden.generation!.applications[0].previewTargets, {
  kind: "custom",
  bindingIds: [],
});
const unavailableTarget = structureBindingId(targeted.conceptId, "minWidth");
targeted.generation!.applications[0].targets = {
  kind: "custom",
  bindingIds: [unavailableTarget],
};
assert.deepEqual(
  resolveStructureOptions(targeted, preview).structure.generation!
    .applications[0].targets,
  { kind: "custom", bindingIds: [unavailableTarget] },
  "Already-invalid targets remain available for explicit validation errors.",
);
assert.deepEqual(
  resolveStructureOptions(authored, {
    ...preview,
    booleans: { [boolean.id]: false },
  }).structure.elements?.map((item) => item.id),
  [text.id],
);
const inverted = structuredClone(authored);
delete inverted.editor.overrides[booleanOverrideKey(boolean.id, false)];
inverted.editor.overrides[booleanOverrideKey(boolean.id, true)] = {
  priority: 1,
  visibility: { [icon.id]: false },
};
assert.deepEqual(
  resolveStructureOptions(inverted, preview).structure.elements?.map(
    (item) => item.id,
  ),
  [text.id],
);
inverted.editor.overrides[booleanOverrideKey(boolean.id, false)] = {
  priority: 1,
  visibility: { [text.id]: false },
};
assert.equal(
  resolveStructureOptions(inverted, {
    ...preview,
    booleans: { [boolean.id]: false },
  }).structure.elements?.[0].id,
  icon.id,
);
inverted.editor.visibility[icon.id] = false;
assert.equal(
  resolveStructureOptions(inverted, {
    ...preview,
    booleans: { [boolean.id]: false },
  }).structure.elements?.length,
  0,
  "Saved hidden state takes precedence over booleans.",
);
const retained = reconcileVariantLayers({ ...authored, elements: [text] });
assert.deepEqual(retained.editor?.overrides[property.options[1].id].order, [
  text.id,
]);
assert.deepEqual(
  retained.editor?.overrides[booleanOverrideKey(boolean.id, false)].visibility,
  {},
);
const added = createElement("bar");
assert.deepEqual(
  reconcileVariantLayers({
    ...authored,
    elements: [text, icon, added],
  }).editor?.overrides[property.options[1].id].order,
  [icon.id, text.id, added.id],
);
const same = optionSlotChanges(
  authored,
  {},
  { width: structureSelection(authored, "width") },
);
assert.deepEqual(
  same.slots,
  {},
  "Equal default selections inherit instead of copying.",
);
const direction = {
  value: { kind: "term" as const, termId: STRUCTURE_TERM_IDS.vertical },
};
const changed = optionSlotChanges(authored, {}, { direction });
assert.deepEqual(changed.slots, { direction });
const other = createVariantProperty(
  "Orientation",
  { [crypto.randomUUID()]: crypto.randomUUID() },
  [
    { name: "First", classification: { [category]: crypto.randomUUID() } },
    { name: "Second", classification: { [category]: crypto.randomUUID() } },
  ],
);
const conflict = structuredClone(authored);
conflict.editor.properties.push(other);
conflict.editor.overrides[other.options[1].id] = { order: [text.id, icon.id] };
assert.equal(
  resolveStructureOptions(conflict, {
    ...preview,
    options: { ...preview.options, [other.id]: other.options[1].id },
  }).issues.length,
  1,
);
assert.equal(
  mergeClassifications({ [category]: "a" }, { [category]: "b" }).issues.length,
  1,
);
assert.equal(
  mergeClassifications({ [category]: "a" }, { [category]: "a" }).issues.length,
  0,
);
assert.equal(
  isStructuresDocument({ schemaVersion: 4, structures: [authored] }),
  true,
);
assert.equal(
  isStructuresDocument({
    schemaVersion: 4,
    structures: [
      { ...authored, editor: { ...editor, visibility: { [text.id]: "no" } } },
    ],
  }),
  false,
);
assert.throws(() => createVariantProperty("Missing terms", {}, []), /Registry/);

const duplicate = {
  id: crypto.randomUUID(),
  name: "Above",
  classification: { [category]: crypto.randomUUID() },
};
const copied = duplicateVariantOption(
  editor,
  property.id,
  property.options[1].id,
  duplicate,
);
assert.deepEqual(
  copied.overrides[duplicate.id],
  editor.overrides[property.options[1].id],
);
assert.notEqual(
  copied.overrides[duplicate.id],
  editor.overrides[property.options[1].id],
);
assert.throws(
  () => updateOptionOverrides(editor, property.defaultOptionId, {}),
  /non-default/,
);
// One routed helper writes option and nested-layout differences; the base stays put.
const shownOption = property.options[1].id;
const optionScoped = withScopedOverrides(
  editor,
  { kind: "option", optionId: shownOption },
  (override) => ({ ...override, visibility: { [icon.id]: false } }),
);
assert.deepEqual(optionScoped.overrides[shownOption], {
  ...editor.overrides[shownOption],
  visibility: { [icon.id]: false },
});
assert.deepEqual(optionScoped.visibility, editor.visibility);
const pathScoped = withScopedOverrides(
  { ...editor, layouts: { "/nested": { visibility: { [icon.id]: true } } } },
  { kind: "path", path: "/nested", optionId: shownOption },
  (override) => ({ ...override, order: [icon.id] }),
);
assert.deepEqual(pathScoped.layouts?.["/nested"], {
  visibility: { [icon.id]: true },
  overrides: { [shownOption]: { order: [icon.id] } },
});
assert.deepEqual(pathScoped.overrides, editor.overrides);
assert.throws(
  () =>
    withScopedOverrides(
      editor,
      { kind: "option", optionId: property.defaultOptionId },
      (override) => override,
    ),
  /non-default/,
);
assert.deepEqual(
  variantEditScope({ option: property.options[0], isDefault: true }),
  { kind: "base" },
);
assert.deepEqual(
  variantEditScope({ option: property.options[1], isDefault: false }),
  { kind: "option", optionId: shownOption },
);
assert.throws(
  () => duplicateVariantOption(editor, property.id, "removed", duplicate),
  /unavailable/,
);
assert.throws(
  () => removeVariantOption(editor, property.id, property.defaultOptionId),
  /default option/,
);
assert.throws(
  () => removeVariantOption(editor, property.id, "removed"),
  /unavailable/,
);
const deletedOption = removeVariantOption(
  editor,
  property.id,
  property.options[1].id,
);
assert.equal(deletedOption.overrides[property.options[1].id], undefined);
assert.equal(
  deletedOption.properties[0].kind === "variant" &&
    deletedOption.properties[0].options.length,
  1,
);
const subsequent = createBooleanProperty("Later edit");
const restoredOption = restoreEditorRemoval(
  {
    ...deletedOption,
    properties: [...deletedOption.properties, subsequent],
  },
  editor,
  deletedOption,
);
assert.deepEqual(restoredOption.properties, [...editor.properties, subsequent]);
assert.deepEqual(restoredOption.overrides, editor.overrides);
const deletedBoolean = removeBooleanProperty(editor, boolean.id);
assert.equal(
  Object.hasOwn(
    deletedBoolean.overrides,
    booleanOverrideKey(boolean.id, false),
  ),
  false,
  "Removing a Boolean drops its differences.",
);
const restoredBoolean = restoreEditorRemoval(
  {
    ...deletedBoolean,
    visibility: { [text.id]: false },
  },
  editor,
  deletedBoolean,
);
assert.deepEqual(restoredBoolean.overrides, editor.overrides);
assert.deepEqual(restoredBoolean.visibility, { [text.id]: false });
assert.throws(
  () =>
    restoreEditorRemoval(
      {
        ...deletedBoolean,
        overrides: {
          ...deletedBoolean.overrides,
          [booleanOverrideKey(boolean.id, false)]: {
            visibility: { [text.id]: false },
          },
        },
      },
      editor,
      deletedBoolean,
    ),
  /later edit/,
);
assert.deepEqual(
  editor,
  before.editor,
  "Operations must preserve their immutable inputs.",
);

assert.deepEqual(reorderLayers(["a", "b", "c"], new Set(["a"]), "c", "after"), [
  "b",
  "c",
  "a",
]);
assert.deepEqual(
  reorderLayers(["a", "b", "c", "d"], new Set(["c", "a"]), "d", "after"),
  ["b", "d", "a", "c"],
);
assert.throws(
  () => reorderLayers(["a", "b"], new Set(["a"]), "a", "before"),
  /another layer/,
);
assert.throws(
  () => reorderLayers(["a", "b"], new Set(["removed"]), "b", "after"),
  /no longer available/,
);
assert.throws(
  () => reorderLayers(["a", "b"], new Set(), "b", "after"),
  /no longer available/,
);
const insertion = planLayerInsertion(
  authored,
  1,
  {
    childIds: [icon.id, text.id],
    direction: "horizontal",
  },
  preview,
);
assert.equal(
  insertion.sharedIndex,
  0,
  "Variant insertion maps its visible boundary to shared topology.",
);
assert.deepEqual(
  editorAfterLayerInsertion(authored, insertion, added.id).overrides[
    property.options[1].id
  ].order,
  [icon.id, added.id, text.id],
);
const hiddenInsertion = planLayerInsertion(
  authored,
  0,
  {
    childIds: [text.id],
    direction: "horizontal",
  },
  { ...preview, booleans: { [boolean.id]: false } },
);
assert.deepEqual(
  editorAfterLayerInsertion(authored, hiddenInsertion, added.id).overrides[
    property.options[1].id
  ].order,
  [icon.id, added.id, text.id],
  "Inserting beside a visible layer keeps hidden layers in the shared order.",
);
assert.throws(
  () =>
    planLayerInsertion(
      authored,
      1,
      {
        childIds: [text.id, icon.id],
        direction: "horizontal",
      },
      preview,
    ),
  /picker was open/,
);
assert.throws(
  () =>
    planLayerInsertion(
      authored,
      1,
      {
        childIds: [icon.id, text.id],
        direction: "vertical",
      },
      preview,
    ),
  /picker was open/,
);

const terms = property.options.map((option, index) => ({
  id: String(option.classification[category]),
  categoryId: category,
  value: index === 0 ? "start" : "end",
  description: "",
}));
const taxonomy: TaxonomyDocument = {
  schemaVersion: 1,
  categories: [
    {
      id: category,
      key: "placement",
      name: "Placement",
      description: "",
      valueType: "string",
      cardinality: "one",
      scopes: ["structures"],
      required: false,
      includeInProjections: true,
    },
  ],
  terms,
  order: [category],
  classifications: {},
};
const renamed = renameVariantOption(
  editor,
  property.id,
  property.options[0].id,
  "end",
  taxonomy,
);
assert.equal(
  renamed.taxonomy,
  taxonomy,
  "Selecting an existing term cannot create vocabulary.",
);
assert.equal(
  renamed.editor.properties[0].kind === "variant" &&
    renamed.editor.properties[0].options[0].classification[category],
  terms[1].id,
);
assert.throws(
  () =>
    renameVariantOption(
      editor,
      property.id,
      property.options[1].id,
      "above",
      taxonomy,
    ),
  /create this term/,
);
const created = renameVariantOption(
  editor,
  property.id,
  property.options[1].id,
  "above",
  taxonomy,
  true,
);
assert.equal(created.taxonomy.terms.length, taxonomy.terms.length + 1);
assert.equal(
  taxonomy.terms.length,
  2,
  "Creating a term keeps the original Registry immutable.",
);
const duplicateNames = structuredClone(authored);
duplicateNames.editor.properties.push({ ...boolean, id: crypto.randomUUID() });
assert.ok(
  structureVariantIssues(duplicateNames).some((issue) =>
    issue.includes("distinct name"),
  ),
);
const defaultOverride = structuredClone(authored);
defaultOverride.editor.overrides[property.defaultOptionId] = {};
assert.ok(
  structureVariantIssues(defaultOverride).some((issue) =>
    issue.includes("default option"),
  ),
);

const legacy = {
  schemaVersion: 4,
  structures: [
    {
      ...structure,
      generation: {
        sizeTermIds: [SIZE_TERM_IDS.m, SIZE_TERM_IDS.l],
        applications: [],
      },
    },
  ],
};
const upgraded = upgradeStructuresDocument(legacy);
assert.equal(upgraded.schemaVersion, STRUCTURES_SCHEMA_VERSION);
assert.deepEqual(
  upgraded.structures[0].generation?.sizeTermIds,
  Object.values(SIZE_TERM_IDS),
);
assert.deepEqual(
  upgradeStructuresDocument(upgraded),
  upgraded,
  "Migration must be idempotent.",
);
assert.deepEqual(legacy.structures[0].generation.sizeTermIds, [
  SIZE_TERM_IDS.m,
  SIZE_TERM_IDS.l,
]);
const disabled = upgradeStructuresDocument({
  schemaVersion: 4,
  structures: [structure],
});
assert.deepEqual(disabled.structures[0].generation?.sizeTermIds, [
  SIZE_TERM_IDS.m,
]);
const customTargets = structuredClone(authored);
const bindingId = crypto.randomUUID();
customTargets.elements[0].bindings = [
  {
    id: bindingId,
    slot: "fontSize",
    $ref: crypto.randomUUID(),
    family: "typography",
  },
];
customTargets.generation = {
  sizeTermIds: [SIZE_TERM_IDS.m],
  applications: [
    {
      id: crypto.randomUUID(),
      ruleId: crypto.randomUUID(),
      targets: { kind: "all" },
      previewTargets: { kind: "custom", bindingIds: [bindingId] },
    },
  ],
};
assert.equal(hasCustomElementTargets(customTargets, text.id), true);
assert.equal(hasCustomElementTargets(customTargets, icon.id), false);
assert.equal(hasCustomElementTargets(customTargets, "removed"), false);
customTargets.generation.applications[0].previewTargets = { kind: "all" };
assert.equal(
  hasCustomElementTargets(customTargets, text.id),
  false,
  "All-target rules do not require destructive selection cleanup.",
);

// Legacy Boolean bindings migrate to priority-1 Boolean differences that
// give the same result as the old "variant AND Boolean" visibility rule.
{
  const second = createElement("text");
  const has = createBooleanProperty("Has second item");
  const position = createVariantProperty(
    "Arrangement",
    { [crypto.randomUUID()]: crypto.randomUUID() },
    [
      { name: "A", classification: { [category]: crypto.randomUUID() } },
      { name: "B", classification: { [category]: crypto.randomUUID() } },
      { name: "C", classification: { [category]: crypto.randomUUID() } },
    ],
  );
  const legacy = {
    ...emptyStructureEditor(),
    properties: [position, has],
    overrides: {
      [position.options[1].id]: { visibility: { [second.id]: true } },
      [position.options[2].id]: { visibility: { [second.id]: false } },
    },
    visibilityBindings: {
      [second.id]: { propertyId: has.id, inverted: false },
    },
  };
  const migrated = migrateEditorVisibilityBindings(legacy);
  assert.equal("visibilityBindings" in migrated, false);
  assert.deepEqual(migrated.overrides[booleanOverrideKey(has.id, false)], {
    priority: 1,
    visibility: { [second.id]: false },
  });
  const subject = { ...structure, elements: [text, second], editor: migrated };
  for (const option of position.options)
    for (const value of [true, false]) {
      const variantShows = option.id !== position.options[2].id;
      const resolved = resolveStructureOptions(subject, {
        ...EMPTY_STRUCTURE_PREVIEW,
        options: { [position.id]: option.id },
        booleans: { [has.id]: value },
      });
      assert.deepEqual(resolved.issues, []);
      assert.equal(
        resolved.visibility[second.id] !== false,
        variantShows && value,
        `${option.name} with the Boolean ${value} matches the legacy result.`,
      );
    }
  const nested = migrateEditorVisibilityBindings({
    ...emptyStructureEditor(),
    layouts: {
      "/list": {
        visibilityBindings: {
          [second.id]: { propertyId: has.id, inverted: true },
        },
      },
    },
  } as never);
  assert.deepEqual(nested.layouts?.["/list"], {
    overrides: {
      [booleanOverrideKey(has.id, true)]: {
        priority: 1,
        visibility: { [second.id]: false },
      },
    },
  });

  // Overlapping differences: priority wins, then an equal tie is reported
  // and the later property is used.
  const tie: typeof structure = {
    ...subject,
    editor: {
      ...emptyStructureEditor(),
      properties: [position, has],
      overrides: {
        [position.options[1].id]: { visibility: { [second.id]: false } },
        [booleanOverrideKey(has.id, true)]: {
          visibility: { [second.id]: true },
        },
      },
    },
  };
  const tied = resolveStructureOptions(tie, {
    ...EMPTY_STRUCTURE_PREVIEW,
    options: { [position.id]: position.options[1].id },
  });
  assert.equal(tied.issues.length, 1, "An equal-priority overlap is reported.");
  assert.equal(tied.visibility[second.id], true, "The later property wins.");
  tie.editor!.overrides[position.options[1].id] = {
    priority: 2,
    visibility: { [second.id]: false },
  };
  const ranked = resolveStructureOptions(tie, {
    ...EMPTY_STRUCTURE_PREVIEW,
    options: { [position.id]: position.options[1].id },
  });
  assert.deepEqual(ranked.issues, []);
  assert.equal(
    ranked.visibility[second.id],
    false,
    "Higher priority beats property order.",
  );

  // Boolean edits route to the Boolean value's differences.
  const on = activeVariant(
    { ...subject, editor: migrated },
    has.id,
    {},
    { [has.id]: false },
  );
  assert.equal(on?.option?.id, booleanOverrideKey(has.id, false));
  assert.equal(
    on?.isDefault,
    false,
    "A non-default value edits its own differences.",
  );
  const atDefault = activeVariant(
    { ...subject, editor: migrated },
    has.id,
    {},
    {},
  );
  assert.equal(
    atDefault?.isDefault,
    true,
    "The default value without differences edits the base.",
  );
}
{
  // Local rules (step 2c): visibility settles first, then a rule picks layout.
  const label = createElement("text");
  const glyph = createElement("workflowIcon");
  const hideLabel = {
    ...createBooleanProperty("Hide label"),
    defaultValue: false,
  };
  const hideIcon = {
    ...createBooleanProperty("Hide icon"),
    defaultValue: false,
  };
  const padding = createVariantProperty(
    "Padding",
    { [crypto.randomUUID()]: crypto.randomUUID() },
    [
      { name: "Text", classification: { [category]: crypto.randomUUID() } },
      { name: "Uniform", classification: { [category]: crypto.randomUUID() } },
    ],
  );
  const uniform = padding.options[1].id;
  const ruled = {
    ...createStructure("Rules"),
    elements: [label, glyph],
    editor: {
      ...emptyStructureEditor(),
      properties: [hideLabel, hideIcon, padding],
      overrides: {
        [booleanOverrideKey(hideLabel.id, true)]: {
          visibility: { [label.id]: false },
        },
        [booleanOverrideKey(hideIcon.id, true)]: {
          visibility: { [glyph.id]: false },
        },
        [uniform]: { elements: { [glyph.id]: { ...glyph, glyph: "Add" } } },
      },
      rules: [
        {
          id: "icon-only",
          kind: "use-option" as const,
          when: [
            { kind: "element" as const, childId: label.id, visible: false },
          ],
          use: { propertyId: padding.id, optionId: uniform },
          reason: "Icon-only buttons use uniform padding",
        },
        {
          id: "not-empty",
          kind: "not-allowed" as const,
          when: [
            { kind: "element" as const, childId: label.id, visible: false },
            { kind: "element" as const, childId: glyph.id, visible: false },
          ],
          reason: "Icon and label can't both be hidden",
        },
      ],
    },
  };
  const ids = (value: ReturnType<typeof resolveStructureOptions>) =>
    value.structure.elements?.map((item) =>
      item.kind !== "structureReference" && item.glyph === "Add"
        ? "uniform"
        : item.id,
    );
  const shown = resolveStructureOptions(ruled);
  assert.deepEqual(shown.appliedRules, []);
  assert.deepEqual(ids(shown), [label.id, glyph.id]);
  const iconOnly = resolveStructureOptions(ruled, {
    ...EMPTY_STRUCTURE_PREVIEW,
    booleans: { [hideLabel.id]: true },
  });
  assert.deepEqual(iconOnly.issues, []);
  assert.deepEqual(iconOnly.appliedRules, ["icon-only"]);
  assert.deepEqual(
    ids(iconOnly),
    ["uniform"],
    "Hiding the label picks Uniform.",
  );
  assert.deepEqual(
    resolveStructureOptions(ruled, {
      ...EMPTY_STRUCTURE_PREVIEW,
      booleans: { [hideLabel.id]: true },
      options: { [padding.id]: padding.defaultOptionId },
    }).appliedRules,
    [],
    "An explicit choice beats the Structure rule.",
  );
  const empty = resolveStructureOptions(ruled, {
    ...EMPTY_STRUCTURE_PREVIEW,
    booleans: { [hideLabel.id]: true, [hideIcon.id]: true },
  });
  assert.ok(
    empty.issues.includes("Not allowed: Icon and label can't both be hidden"),
  );
  assert.ok(empty.appliedRules.includes("not-empty"));
  const broken = structuredClone(ruled);
  broken.editor.rules[0].use = { propertyId: padding.id, optionId: "gone" };
  assert.ok(
    structureVariantIssues(broken).some((issue) =>
      issue.includes("picks an unavailable option"),
    ),
  );
  assert.deepEqual(
    normalizeStructureEditorAfterReset({ rules: ruled.editor.rules })?.rules,
    ruled.editor.rules,
    "Reset keeps a rules-only editor.",
  );
  const labelName = elementLabel(label);
  assert.throws(
    () =>
      assertStructures({
        schemaVersion: STRUCTURES_SCHEMA_VERSION,
        structures: [
          {
            ...ruled,
            editor: {
              ...ruled.editor,
              rules: [{ ...ruled.editor.rules[0], kind: "sometimes" }],
            },
          } as never,
        ],
      }),
    /Invalid Structures/,
    "Saved rules must have a known kind.",
  );
  assert.equal(
    describeStructureRule(ruled, ruled.editor.rules[0]),
    `When ${labelName} is hidden, use Padding: Uniform`,
  );
  assert.equal(
    describeStructureRule(ruled, ruled.editor.rules[1]),
    `Not allowed: ${labelName} is hidden and ${elementLabel(glyph)} is hidden`,
  );
  assert.ok(
    describeStructureRule(broken, broken.editor.rules[0]).endsWith(
      "a removed option",
    ),
    "A rule pointing at a removed option says so.",
  );
  assert.ok(
    structureRuleFacts(ruled).some((fact) => fact.label === "Hide label is on"),
    "Boolean properties are offered as conditions.",
  );
  assert.deepEqual(
    localRuleOwners(
      [
        { ...ruled, name: "Ruled" },
        { ...ruled, editor: { ...ruled.editor, rules: [] }, name: "Plain" },
      ],
      [],
      () => "",
    ).structures.map((structure) => structure.name),
    ["Ruled"],
    "The Local rules tab lists only Structures that own rules.",
  );
}
console.log(
  "Structure variants, Registry edits, scoped Undo, layer operations, and migration passed.",
);
