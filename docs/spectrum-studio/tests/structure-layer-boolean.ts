// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import { createStore } from "jotai";
import { createDefaultSnapshot } from "../src/features/edit-session/state";
import { createBooleanProperty } from "../src/features/option-groups/model";
import { resolveComposition } from "../src/features/structures/composition";
import { UNMEASURED_LAYOUT } from "../src/features/structures/resolution";
import { structureLayerPreview } from "../src/features/structures/layers";
import {
  booleanOverrideKey,
  structureEditor,
} from "../src/features/structures/variants";
import {
  bindLayerToBoolean,
  layerBooleanBinding,
} from "../src/features/structures/variantOperations";
import { rulesAtom } from "../src/features/logic/library";
import { primitiveReferencesAtom } from "../src/features/tokens/primitiveReferenceState";

const catalog = createDefaultSnapshot().structures!.structures;
const text = structuredClone(
  catalog.find((structure) => structure.name === "Text")!,
);
assert.ok(text.elements && text.elements.length > 1);
const layerId = text.elements[text.elements.length - 1].id;
const boolean = createBooleanProperty("Shown layer");

// A base hide would beat every Boolean value, so binding takes it over.
text.editor = bindLayerToBoolean(
  {
    ...structureEditor(text),
    properties: [...structureEditor(text).properties, boolean],
    visibility: { ...structureEditor(text).visibility, [layerId]: false },
  },
  layerId,
  { propertyId: boolean.id, showWhen: true },
);
assert.equal(text.editor.visibility[layerId], undefined);
assert.deepEqual(text.editor.overrides[booleanOverrideKey(boolean.id, false)], {
  priority: 1,
  visibility: { [layerId]: false },
});
assert.deepEqual(layerBooleanBinding(text.editor, layerId), {
  propertyId: boolean.id,
  showWhen: true,
});

const store = createStore();
const testCatalog = catalog.map((structure) =>
  structure.conceptId === text.conceptId ? text : structure,
);
const childCount = (value: boolean) => {
  const preview = structureLayerPreview(text, {});
  return resolveComposition(
    text,
    testCatalog,
    store.get(primitiveReferencesAtom),
    store.get(rulesAtom),
    undefined,
    {},
    "m",
    UNMEASURED_LAYOUT,
    {},
    {},
    0,
    {
      [text.conceptId]: {
        ...preview,
        booleans: { ...preview.booleans, [boolean.id]: value },
      },
    },
  ).children.length;
};
assert.equal(childCount(true), text.elements.length);
assert.equal(childCount(false), text.elements.length - 1);

const flipped = bindLayerToBoolean(text.editor, layerId, {
  propertyId: boolean.id,
  showWhen: false,
});
assert.equal(
  flipped.overrides[booleanOverrideKey(boolean.id, false)],
  undefined,
);
assert.deepEqual(flipped.overrides[booleanOverrideKey(boolean.id, true)], {
  priority: 1,
  visibility: { [layerId]: false },
});

// Removing the binding keeps the Boolean's other differences.
const unbound = bindLayerToBoolean(
  {
    ...text.editor,
    overrides: {
      ...text.editor.overrides,
      [booleanOverrideKey(boolean.id, false)]: {
        priority: 1,
        visibility: { [layerId]: false },
        order: ["kept"],
      },
    },
  },
  layerId,
  null,
);
assert.equal(layerBooleanBinding(unbound, layerId), null);
assert.deepEqual(unbound.overrides[booleanOverrideKey(boolean.id, false)], {
  priority: 1,
  order: ["kept"],
});
assert.throws(
  () =>
    bindLayerToBoolean(text.editor!, layerId, {
      propertyId: "missing",
      showWhen: true,
    }),
  /unavailable/,
);
console.log("structure layer Boolean visibility: ok");
