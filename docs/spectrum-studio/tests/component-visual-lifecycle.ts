// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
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
  editComponentVisualAtom,
  componentPreviewContentAtom,
  componentVisualPreviewAtom,
} from "../src/features/components/visualState";
import { componentVisualData } from "../src/features/components/visualModel";
import { componentChanges } from "../src/features/components/changes";
import { compareAuthoring } from "../src/features/changelog/registry";
import { readPath, restorePath } from "../src/features/changelog/contract";
import { componentImpactForSnapshots } from "../src/features/impact/componentImpact";
import { structuresDocumentAtom } from "../src/features/structures/documentState";
import { computeEditorPreview } from "../src/features/edit-session/editorPreviewWork";

const store = createStore();
const baseline = createDefaultSnapshot();
const action = store
  .get(componentsDocumentAtom)
  .components.find((entry) => entry.declaration.name === "action-button")!;
const other = store
  .get(componentsDocumentAtom)
  .components.find((entry) => entry.id !== action.id)!;
assert.throws(
  () =>
    store.set(editComponentVisualAtom, {
      id: action.id,
      edit: {
        kind: "part",
        part: "container",
        target: null,
        patch: { props: { gap: { value: 9 } } },
      },
    }),
  /Edit mode/,
);
store.set(enterEditModeAtom);
store.set(editComponentVisualAtom, {
  id: action.id,
  edit: {
    kind: "part",
    part: "container",
    target: null,
    patch: { props: { gap: { value: 9 } } },
  },
});
const working = store.get(authoringSnapshotAtom);
assertStoredSnapshot(working);
assert.deepEqual(
  working.components!.components.find((entry) => entry.id === other.id),
  other,
);
assert.deepEqual(
  working.components!.components.find((entry) => entry.id === action.id)!
    .assignments,
  action.assignments,
);
assert.ok(
  componentChanges(working.components!, baseline.components!).some((item) =>
    item.fields.some((field) => field.key === "Visual editor"),
  ),
);
const changes = compareAuthoring(baseline, working).groups.flatMap(
  (group) => group.items,
);
const fields = changes
  .flatMap((item) => item.fields)
  .filter((field) => field.address?.path.includes("visual"));
assert.ok(fields.length, "Visual fields reach the current Changes path.");
const address = fields[0].address!;
const reset = restorePath(working, baseline, address);
assertStoredSnapshot(reset);
assert.deepEqual(
  readPath(reset, address.path),
  readPath(baseline, address.path),
);
const previewBefore = store.get(authoringSnapshotAtom);
store.set(componentPreviewContentAtom, {
  label: "Preview only",
  states: ["hover"],
  icon: "add",
});
store.set(componentVisualPreviewAtom, {
  activePropertyId: "isQuiet",
  options: {},
  booleans: { isQuiet: true },
  indentationLevel: 0,
});
assert.deepEqual(store.get(authoringSnapshotAtom), previewBefore);
store.set(cancelEditAtom);
assert.deepEqual(store.get(componentsDocumentAtom), baseline.components);
store.set(enterEditModeAtom);
store.set(editComponentVisualAtom, {
  id: action.id,
  edit: {
    kind: "part",
    part: "label",
    target: null,
    patch: { props: { fontSize: { value: 18 } } },
  },
});
store.set(saveEditAtom);
const saved = JSON.parse(JSON.stringify(store.get(authoringSnapshotAtom)));
assertStoredSnapshot(saved);
const reloaded = createNumericValidationStore(saved);
assert.deepEqual(
  componentVisualData(
    reloaded
      .get(componentsDocumentAtom)
      .components.find((entry) => entry.id === action.id)!,
  ).parts.label.props.fontSize,
  { value: 18 },
);

store.set(enterEditModeAtom);
const structure = store
  .get(structuresDocumentAtom)
  .structures.find((entry) => !entry.parentStructureId)!;
store.set(editComponentVisualAtom, {
  id: action.id,
  edit: {
    kind: "part",
    part: "container",
    target: null,
    patch: { structureId: structure.conceptId },
  },
});
const linked = store.get(authoringSnapshotAtom);
assert.throws(
  () =>
    store.set(structuresDocumentAtom, {
      ...store.get(structuresDocumentAtom),
      structures: store
        .get(structuresDocumentAtom)
        .structures.filter((entry) => entry.conceptId !== structure.conceptId),
    }),
  /uses this Structure|reference|child/i,
);
const prepared = computeEditorPreview({
  kind: "components",
  source: linked,
  selectedId: action.id,
  selection: {},
  overrides: {},
});
assert.equal(prepared.kind, "components");
if (prepared.kind === "components") {
  assert.ok(prepared.samples.length > 1);
  assert.ok(
    prepared.samples.some((sample) =>
      Object.keys(sample.effects).some((key) => key.endsWith("/structureId")),
    ),
  );
}
const result = componentImpactForSnapshots(saved, linked);
assert.equal(result.status, "ready");
if (result.status === "ready") assert.ok(result.summary.affected.count > 0);
console.log(
  "Component visual lifecycle: editing, unrelated data, Changes/reset, preview exclusion, Save/reload, source protection and projected Impact passed.",
);
