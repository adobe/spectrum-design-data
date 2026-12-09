// Copyright 2026 Adobe. All rights reserved.
/// <reference lib="webworker" />
import {
  computeEditorPreview,
  type EditorPreviewInput,
  type EditorPreviewOutput,
  type StructurePreviewReferencesCache,
} from "./editorPreviewWork";
import type {
  PreviewReply,
  PreviewRequest,
} from "../derived-work/PreviewWorker";
import type { createComponentVisualRenderer } from "../components/visualRuntime";

const referencesCache: StructurePreviewReferencesCache = {};
let componentRenderer:
  | ReturnType<typeof createComponentVisualRenderer>
  | undefined;

self.onmessage = async ({
  data,
}: MessageEvent<PreviewRequest<EditorPreviewInput>>) => {
  let reply: PreviewReply<EditorPreviewOutput>["reply"];
  try {
    const input = data.input;
    let componentRecipe;
    if (input.kind === "components" && input.componentEditor) {
      const name = input.source.components?.components.find(
        (entry) => entry.id === input.selectedId,
      )?.declaration.name;
      if (name)
        componentRecipe = await (
          await import("../components/designDataRecipes")
        ).loadComponentRecipe(name);
    }
    const computed = computeEditorPreview(input, referencesCache, {
      componentRecipe,
    });
    if (computed.kind === "components") {
      componentRenderer ??= (
        await import("../components/visualRuntime")
      ).createComponentVisualRenderer();
      computed.renders = await componentRenderer.render(computed);
      computed.samples = [];
    }
    reply = {
      type: "ready",
      value: computed,
    };
  } catch (failure) {
    reply = {
      type: "error",
      error: failure instanceof Error ? failure.message : String(failure),
    };
  }
  self.postMessage({
    id: data.id,
    reply,
  } satisfies PreviewReply<EditorPreviewOutput>);
};
