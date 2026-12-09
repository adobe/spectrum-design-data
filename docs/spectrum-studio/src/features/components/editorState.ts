// Copyright 2026 Adobe. All rights reserved.
// Edit path for the new component editor data (`ComponentRecord.editor`).
// Model functions (composition.ts, differences.ts, ...) return a new editor;
// this atom stores it for one component after the usual document checks.
// `undefined` removes the editor data, so the component falls back to its
// design-data import.
import { atom } from "jotai";
import { editModeAtom } from "../../state/view/editMode";
import { withValidatedAuthoringUpdates } from "../../state/authoringGuards";
import { taxonomyDocumentAtom } from "../taxonomy/state";
import { componentsDocumentAtom } from "./documentState";
import type { ComponentEditorData } from "./editorModel";
import { assertComponentDocument } from "./validation";

export const setComponentEditorAtom = atom(
  null,
  (
    get,
    set,
    input: { id: string; editor: ComponentEditorData | undefined },
  ) => {
    if (!get(editModeAtom))
      throw new Error("Enter Edit mode to change a component.");
    const document = get(componentsDocumentAtom);
    const component = document.components.find(
      (entry) => entry.id === input.id,
    );
    if (!component) throw new Error("This component no longer exists.");
    const updated = { ...component, editor: input.editor };
    if (input.editor === undefined) delete updated.editor;
    const next = {
      ...document,
      components: document.components.map((entry) =>
        entry.id === input.id ? updated : entry,
      ),
    };
    assertComponentDocument(next, get(taxonomyDocumentAtom));
    withValidatedAuthoringUpdates(get, new Map([["components", next]]), () => {
      set(componentsDocumentAtom, next);
    });
  },
);
