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
  componentChanges(added.components!, baseline.components!).some((item) =>
    item.fields.some((field) => field.key === "Differences"),
  ),
);
const editorFields = (snapshot: typeof added) =>
  compareAuthoring(baseline, snapshot)
    .groups.flatMap((group) => group.items)
    .flatMap((item) => item.fields)
    .filter((field) => field.address?.path.includes("editor"));
const addedFields = editorFields(added);
assert.equal(addedFields.length, 1, "Adding the editor counts as one change.");
const reset = restorePath(added, baseline, addedFields[0].address!);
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
