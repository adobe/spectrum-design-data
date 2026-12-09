// Copyright 2026 Adobe. All rights reserved.
import { useMemo } from "react";
import { atom, useAtomValue } from "jotai";
import { numericPreviewSnapshotAtom } from "./numericState";
import { modeSelectionAtom } from "../modes/selection";
import { previewOverridesAtom } from "../modes/previewState";
import { usePreviewWorker } from "../derived-work/usePreviewWorker";
import type {
  EditorPreviewInput,
  EditorPreviewOutput,
} from "./editorPreviewWork";
import { componentPreviewContentAtom } from "../components/visualState";

const createWorker = () =>
  new Worker(new URL("./editorPreview.worker.ts", import.meta.url), {
    type: "module",
  });
const noComponentPreviewAtom = atom(undefined);

export function useEditorPreview(
  kind: EditorPreviewInput["kind"],
  selectedId: string | null,
  componentEditor?: EditorPreviewInput["componentEditor"],
) {
  const source = useAtomValue(numericPreviewSnapshotAtom);
  const selection = useAtomValue(modeSelectionAtom);
  const overrides = useAtomValue(previewOverridesAtom);
  const componentPreview = useAtomValue(
    kind === "components"
      ? componentPreviewContentAtom
      : noComponentPreviewAtom,
  );
  const editorKey = componentEditor && JSON.stringify(componentEditor);
  const input = useMemo(
    (): EditorPreviewInput => ({
      kind,
      source,
      selection,
      overrides,
      selectedId,
      ...(kind === "components" && { componentPreview }),
      ...(kind === "components" &&
        editorKey && { componentEditor: JSON.parse(editorKey) }),
    }),
    [
      kind,
      source,
      selection,
      overrides,
      selectedId,
      componentPreview,
      editorKey,
    ],
  );
  return usePreviewWorker<EditorPreviewInput, EditorPreviewOutput>(
    input,
    createWorker,
  );
}
