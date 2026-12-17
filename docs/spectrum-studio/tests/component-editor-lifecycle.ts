// Copyright 2026 Adobe. All rights reserved.
// The component editor field follows the authoring lifecycle: Edit mode only,
// unrelated data unchanged, Changes on both paths, reset, Cancel, Save/reload
// and removal.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createStore } from "jotai";
import {
  authoringSnapshotAtom,
  enterEditModeAtom,
  cancelEditAtom,
  saveEditAtom,
  createDefaultSnapshot,
  assertStoredSnapshot,
  createNumericValidationStore,
} from "../src/features/edit-session/state";
import { componentsDocumentAtom } from "../src/features/components/documentState";
import {
  setComponentEditorAtom,
  setComponentMetadataAtom,
} from "../src/features/components/editorState";
import { importComponent } from "../src/features/components/importer";
import { createComposedStyle } from "../src/features/styles/composed";
import { saveComposedStyleAtom } from "../src/features/styles/state";
import { type JsonObject } from "../src/features/components/model";
import { componentChanges } from "../src/features/components/changes";
import { compareAuthoring } from "../src/features/changelog/registry";
import { readPath, restorePath } from "../src/features/changelog/contract";

const read = (path: string) =>
  JSON.parse(
    readFileSync(
      new URL(`../../../packages/design-data/${path}`, import.meta.url),
      "utf8",
    ),
  );
const store = createStore();
const baseline = createDefaultSnapshot();
const components = () => store.get(componentsDocumentAtom).components;
const action = components().find(
  (entry) => entry.declaration.name === "action-button",
)!;
const other = components().find((entry) => entry.id !== action.id)!;
// The shipped action button's parts match design-data's recipe, so it imports directly.
const { editor, issues } = importComponent(
  action,
  read("visuals/action-button.json") as JsonObject,
);
assert.deepEqual(
  issues.filter((line) => /not in the component's anatomy/.test(line)),
  [],
  "Every recipe part is in the shipped anatomy.",
);
assert.ok(
  editor.differences.length > 0,
  "The action button has differences to edit.",
);

assert.throws(
  () => store.set(setComponentEditorAtom, { id: action.id, editor }),
  /Edit mode/,
);

// Adding the whole field is one change, and resetting it removes the field.
// The shipped action button already saves an editor, so compare with a copy
// that has none.
const bare = structuredClone(baseline);
delete bare.components!.components.find((entry) => entry.id === action.id)!
  .editor;
store.set(enterEditModeAtom);
store.set(setComponentEditorAtom, { id: action.id, editor });
const added = store.get(authoringSnapshotAtom);
assertStoredSnapshot(added);
assert.deepEqual(
  added.components!.components.find((entry) => entry.id === other.id),
  other,
);
const stored = added.components!.components.find(
  (entry) => entry.id === action.id,
)!;
assert.deepEqual(
  { ...stored, editor: undefined },
  { ...action, editor: undefined },
);
assert.ok(
  componentChanges(added.components!, bare.components!).some((item) =>
    item.fields.some((field) => field.key === "Differences"),
  ),
);
const editorFields = (snapshot: typeof added) =>
  compareAuthoring(bare, snapshot)
    .groups.flatMap((group) => group.items)
    .flatMap((item) => item.fields)
    .filter((field) => field.address?.path.includes("editor"));
const addedFields = editorFields(added);
assert.equal(addedFields.length, 1, "Adding the editor counts as one change.");
const reset = restorePath(added, bare, addedFields[0].address!);
assertStoredSnapshot(reset);
assert.equal(
  reset.components!.components.find((entry) => entry.id === action.id)!.editor,
  undefined,
);

// Cancel discards the working edit.
store.set(cancelEditAtom);
assert.deepEqual(store.get(componentsDocumentAtom), baseline.components);

// Save and reload keep the field; a later edit is narrow and resettable.
store.set(enterEditModeAtom);
store.set(setComponentEditorAtom, { id: action.id, editor });
store.set(saveEditAtom);
const saved = JSON.parse(JSON.stringify(store.get(authoringSnapshotAtom)));
assertStoredSnapshot(saved);
const reloaded = createNumericValidationStore(saved);
assert.deepEqual(
  reloaded
    .get(componentsDocumentAtom)
    .components.find((entry) => entry.id === action.id)!.editor,
  editor,
);

store.set(enterEditModeAtom);
store.set(setComponentEditorAtom, {
  id: action.id,
  editor: { ...editor, differences: [] },
});
const edited = store.get(authoringSnapshotAtom);
const changed = compareAuthoring(saved, edited)
  .groups.flatMap((group) => group.items)
  .flatMap((item) => item.fields)
  .filter((field) => field.address?.path.includes("editor"));
assert.ok(changed.length > 0, "Editing differences reaches Changes.");
for (const field of changed) {
  const restored: typeof edited = restorePath(edited, saved, field.address!);
  assertStoredSnapshot(restored);
  assert.deepEqual(
    readPath(restored, field.address!.path),
    readPath(saved, field.address!.path),
  );
}

// Combined Style links and Structure part names save, reach Changes and reset.
const [layerId, elementId, partId, otherPartId, linkId] = [
  "1b0e6a52-6f4c-4d1e-9a3b-2c5d7e8f9a01",
  "2c1f7b63-7a5d-4e2f-8b4c-3d6e8f9a0b12",
  "3d2a8c74-8b6e-4f3a-9c5d-4e7f9a0b1c23",
  "4e3b9d85-9c7f-4a4b-8d6e-5f8a0b1c2d34",
  "5f4cae96-ad8a-4b5c-9e7f-6a9b1c2d3e45",
];
const combined = createComposedStyle("Role background");
store.set(saveComposedStyleAtom, combined);
const styleId = combined.id;
const paintPart = combined.parts[0]!.id;
const linked = {
  ...editor,
  layers: [
    ...editor.layers,
    {
      id: layerId,
      kind: "structureReference" as const,
      structureId: "308a6950-fb02-4e75-bf54-046a7c5f2fa6",
      settings: {},
      parts: { [elementId]: partId },
    },
  ],
  styles: [
    {
      id: linkId,
      styleId,
      settings: {},
      paints: { [paintPart]: [`/${layerId}`] },
    },
  ],
};
store.set(setComponentEditorAtom, { id: action.id, editor: linked });
const withLinks = store.get(authoringSnapshotAtom);
assertStoredSnapshot(withLinks);
assert.deepEqual(
  JSON.parse(JSON.stringify(withLinks)).components.components.find(
    (entry: { id: string }) => entry.id === action.id,
  ).editor,
  linked,
  "Style links and part names survive a save round trip.",
);
store.set(setComponentEditorAtom, {
  id: action.id,
  editor: {
    ...linked,
    layers: linked.layers.map((layer) =>
      layer.id === layerId
        ? { ...layer, parts: { [elementId]: otherPartId } }
        : layer,
    ),
    styles: [
      {
        ...linked.styles[0],
        settings: { [otherPartId]: { mode: "fix" as const, value: "subtle" } },
      },
    ],
  },
});
const relinked = store.get(authoringSnapshotAtom);
assertStoredSnapshot(relinked);
const linkFields = compareAuthoring(withLinks, relinked)
  .groups.flatMap((group) => group.items)
  .flatMap((item) => item.fields)
  .filter((field) => field.address?.path.includes("editor"));
assert.ok(linkFields.length > 0, "Style and part edits reach Changes.");
let linkReset: typeof relinked = relinked;
for (const field of linkFields)
  linkReset = restorePath(linkReset, withLinks, field.address!);
assertStoredSnapshot(linkReset);
assert.deepEqual(
  linkReset.components!.components.find((entry) => entry.id === action.id)!
    .editor,
  linked,
  "Resetting each change restores the saved links.",
);

// Removing the field is allowed and stays valid.
store.set(setComponentEditorAtom, { id: action.id, editor: undefined });
const removed = store.get(authoringSnapshotAtom);
assertStoredSnapshot(removed);
assert.equal(
  removed.components!.components.find((entry) => entry.id === action.id)!
    .editor,
  undefined,
);

// Metadata: the name is required; name and description reach Changes and reset.
assert.throws(
  () =>
    store.set(setComponentMetadataAtom, {
      id: action.id,
      displayName: "  ",
      description: "",
    }),
  /name/,
);
store.set(setComponentMetadataAtom, {
  id: action.id,
  displayName: "Action button (renamed)",
  description: "Edited description",
});
const described = store.get(authoringSnapshotAtom);
assertStoredSnapshot(described);
const metadataFields = compareAuthoring(removed, described)
  .groups.flatMap((group) => group.items)
  .flatMap((item) => item.fields)
  .filter((field) =>
    ["displayName", "description"].some((key) =>
      field.address?.path.includes(key),
    ),
  );
assert.equal(metadataFields.length, 2, "Name and description reach Changes.");
for (const field of metadataFields) {
  const restored: typeof described = restorePath(
    described,
    removed,
    field.address!,
  );
  assertStoredSnapshot(restored);
  assert.deepEqual(
    readPath(restored, field.address!.path),
    readPath(removed, field.address!.path),
  );
}
console.log(
  "Component editor lifecycle: Edit mode, unrelated data, Changes, reset, Cancel, Save/reload, removal and metadata passed.",
);
