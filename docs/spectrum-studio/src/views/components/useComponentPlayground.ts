// Copyright 2026 Adobe. All rights reserved.
// The View mode playground's data: exposed properties, a temporary selection
// that starts at defaults, and the one `main` drawing for that selection.
import { useAtomValue } from "jotai";
import { useEffect, useMemo, useState } from "react";
import { loadComponentRecipe } from "../../features/components/designDataRecipes";
import type {
  OptionValue,
  Selection,
} from "../../features/components/editorModel";
import {
  combinationCount,
  componentEditorData,
  PLAYGROUND_LIMIT,
  selectionKey,
  type EditorSample,
} from "../../features/components/editorSamples";
import type {
  ComponentRecord,
  JsonObject,
} from "../../features/components/model";
import {
  allProperties,
  structureCatalog,
} from "../../features/components/settings";
import type { ComponentVisualRender } from "../../features/components/visualRuntime";
import { useEditorPreview } from "../../features/edit-session/useEditorPreview";
import { structuresDocumentAtom } from "../../features/structures/documentState";
import { propertySources } from "./componentPageData";
import {
  playgroundProperties,
  playgroundSelection,
} from "./componentPlayground";

export type PlaygroundRender = ComponentVisualRender & Partial<EditorSample>;

// Same loading as the editor; the recipe seeds editor data for unedited imports.
function useComponentRecipe(name: string) {
  const [loaded, setLoaded] = useState<{ name: string; recipe?: JsonObject }>();
  useEffect(() => {
    let live = true;
    void loadComponentRecipe(name).then(
      (recipe) => live && setLoaded({ name, recipe }),
      () => live && setLoaded({ name }),
    );
    return () => {
      live = false;
    };
  }, [name]);
  return loaded?.name === name
    ? { ready: true, recipe: loaded.recipe }
    : { ready: false, recipe: undefined };
}

export function useComponentPlayground(component: ComponentRecord) {
  const recipe = useComponentRecipe(component.declaration.name);
  const editor = useMemo(
    () => componentEditorData(component, recipe.recipe).editor,
    [component, recipe.recipe],
  );
  const structures = useAtomValue(structuresDocumentAtom).structures;
  const all = useMemo(
    () => allProperties(editor, structureCatalog(structures)),
    [editor, structures],
  );
  const controls = useMemo(() => playgroundProperties(all), [all]);
  const sources = useMemo(
    () =>
      propertySources(
        editor,
        all,
        new Map(structures.map((item) => [item.conceptId, item.name])),
      ),
    [editor, all, structures],
  );
  // Temporary view state: never saved, and reset when the component changes.
  const [picked, setPicked] = useState<{ id: string; selection: Selection }>({
    id: component.id,
    selection: {},
  });
  const choices = picked.id === component.id ? picked.selection : {};
  const selection = playgroundSelection(all, choices);
  const pick = (id: string, value: OptionValue) =>
    setPicked({ id: component.id, selection: { ...choices, [id]: value } });

  const work = useEditorPreview("components", component.id, {
    view: "playground",
    // Every combination is drawn once, so picks only look up a drawing. Past the
    // limit the worker draws one selection, so it must follow the picks.
    selection: combinationCount(all) <= PLAYGROUND_LIMIT ? {} : selection,
  });
  const output =
    work.ready?.value.kind === "components" ? work.ready.value : undefined;
  const drawings = useMemo(
    () =>
      new Map(
        ((output?.renders ?? []) as PlaygroundRender[]).map((item) => [
          item.key,
          item,
        ]),
      ),
    [output],
  );
  const main = drawings.get(selectionKey(selection));
  // Any other preloaded drawing, such as the live preview's hover state.
  const drawingFor = (chosen: Selection) => drawings.get(selectionKey(chosen));
  return {
    ready: recipe.ready,
    editor,
    controls,
    sources,
    selection,
    pick,
    work,
    main,
    drawingFor,
  };
}
