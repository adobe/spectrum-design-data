// Copyright 2026 Adobe. All rights reserved.
import { atom } from "jotai";
import { editModeAtom } from "../../state/view/editMode";
import { componentsDocumentAtom } from "./documentState";
import { taxonomyDocumentAtom } from "../taxonomy/state";
import { structuresDocumentAtom } from "../structures/documentState";
import { stylesDocumentAtom } from "../styles/state";
import type { TaxonomyDocument } from "../taxonomy/model";
import {
  assertComponentVisualProperties,
  assertComponentVisualSources,
  componentVisualData,
  editComponentVisualPart,
  emptyComponentPreview,
  type ComponentVisualData,
  type ComponentVisualPart,
} from "./visualModel";
import { assertComponentDocument } from "./validation";
import { withValidatedAuthoringUpdates } from "../../state/authoringGuards";

export { componentDetailOpenAtom } from "../../state/view/authoringPages";
export const componentVisualPreviewAtom = atom(emptyComponentPreview);
export const componentPreviewContentAtom = atom<{
  label: string;
  states: string[];
  icon?: string;
}>({
  label: "Action button",
  states: [],
});
export const componentSelectedPartAtom = atom("container");

type VisualEdit =
  | { kind: "metadata"; name?: string; description?: string }
  | {
      kind: "properties";
      editor: ComponentVisualData;
      taxonomy?: TaxonomyDocument;
    }
  | {
      kind: "part";
      part: string;
      target: string | null;
      patch: Partial<ComponentVisualPart>;
    }
  | { kind: "reset"; part: string; target: string | null };
export const editComponentVisualAtom = atom(
  null,
  (get, set, input: { id: string; edit: VisualEdit }) => {
    if (!get(editModeAtom))
      throw new Error("Enter Edit mode to change a component.");
    const document = get(componentsDocumentAtom);
    const component = document.components.find(
      (entry) => entry.id === input.id,
    );
    if (!component || component.declaration.name !== "action-button")
      throw new Error("This component's visual editor is unavailable.");
    const edit = input.edit;
    let updated = component;
    if (edit.kind === "metadata") {
      if (edit.name !== undefined && !edit.name.trim())
        throw new Error("Give the component a name.");
      updated = {
        ...component,
        declaration: {
          ...component.declaration,
          ...(edit.name !== undefined && { displayName: edit.name.trim() }),
          ...(edit.description !== undefined && {
            description: edit.description,
          }),
        },
      };
    } else {
      let visual = componentVisualData(component);
      if (edit.kind === "properties") visual = edit.editor;
      else if (edit.kind === "part")
        visual = editComponentVisualPart(
          visual,
          edit.part,
          edit.target,
          edit.patch,
        );
      else {
        const parts = {
          ...(edit.target === null
            ? visual.parts
            : visual.differences[edit.target]),
        };
        delete parts[edit.part];
        visual =
          edit.target === null
            ? { ...visual, parts }
            : {
                ...visual,
                differences: { ...visual.differences, [edit.target]: parts },
              };
      }
      assertComponentVisualProperties(visual);
      updated = { ...component, visual };
    }
    const next = {
      ...document,
      components: document.components.map((entry) =>
        entry.id === input.id ? updated : entry,
      ),
    };
    const taxonomy =
      edit.kind === "properties" && edit.taxonomy
        ? edit.taxonomy
        : get(taxonomyDocumentAtom);
    assertComponentDocument(next, taxonomy);
    assertComponentVisualSources(
      next.components,
      get(structuresDocumentAtom).structures,
      get(stylesDocumentAtom).recipes,
    );
    const updates = new Map<string, unknown>([["components", next]]);
    if (taxonomy !== get(taxonomyDocumentAtom))
      updates.set("taxonomy", taxonomy);
    withValidatedAuthoringUpdates(get, updates, () => {
      if (taxonomy !== get(taxonomyDocumentAtom))
        set(taxonomyDocumentAtom, taxonomy);
      set(componentsDocumentAtom, next);
    });
  },
);
