// Copyright 2026 Adobe. All rights reserved.
// Edit path for the new component editor data (`ComponentRecord.editor`).
// Model functions (composition.ts, differences.ts, ...) return a new editor;
// this atom stores it for one component after the usual document checks.
// `undefined` removes the editor data, so the component falls back to its
// design-data import.
import { atom, type Getter, type Setter } from "jotai";
import { editModeAtom } from "../../state/view/editMode";
import { withValidatedAuthoringUpdates } from "../../state/authoringGuards";
import type { TaxonomyDocument } from "../taxonomy/model";
import { taxonomyDocumentAtom } from "../taxonomy/state";
import { componentsDocumentAtom } from "./documentState";
import type { ComponentEditorData } from "./editorModel";
import type { ComponentRecord } from "./model";
import { assertComponentDocument } from "./validation";

/** Replaces one component after the usual checks; may also save the taxonomy. */
function saveComponent(
  get: Getter,
  set: Setter,
  id: string,
  change: (component: ComponentRecord) => ComponentRecord,
  taxonomy: TaxonomyDocument = get(taxonomyDocumentAtom),
) {
  if (!get(editModeAtom))
    throw new Error("Enter Edit mode to change a component.");
  const document = get(componentsDocumentAtom);
  const component = document.components.find((entry) => entry.id === id);
  if (!component) throw new Error("This component no longer exists.");
  const next = {
    ...document,
    components: document.components.map((entry) =>
      entry.id === id ? change(component) : entry,
    ),
  };
  assertComponentDocument(next, taxonomy);
  const taxonomyChanged = taxonomy !== get(taxonomyDocumentAtom);
  const updates = new Map<string, unknown>([["components", next]]);
  if (taxonomyChanged) updates.set("taxonomy", taxonomy);
  withValidatedAuthoringUpdates(get, updates, () => {
    if (taxonomyChanged) set(taxonomyDocumentAtom, taxonomy);
    set(componentsDocumentAtom, next);
  });
}

export const setComponentEditorAtom = atom(
  null,
  (
    get,
    set,
    input: {
      id: string;
      editor: ComponentEditorData | undefined;
      /** A property edit that registered a new term saves it too. */
      taxonomy?: TaxonomyDocument;
    },
  ) =>
    saveComponent(
      get,
      set,
      input.id,
      (component) => {
        const updated = { ...component, editor: input.editor };
        if (input.editor === undefined) delete updated.editor;
        return updated;
      },
      input.taxonomy,
    ),
);

/** The component's display name and description. The name is required. */
export const setComponentMetadataAtom = atom(
  null,
  (
    get,
    set,
    input: { id: string; displayName: string; description: string },
  ) => {
    const displayName = input.displayName.trim();
    if (!displayName) throw new Error("Enter a name for this component.");
    const description = input.description.trim();
    saveComponent(get, set, input.id, (component) => {
      const declaration = { ...component.declaration, displayName };
      if (description) declaration.description = description;
      else delete declaration.description;
      return { ...component, declaration };
    });
  },
);
