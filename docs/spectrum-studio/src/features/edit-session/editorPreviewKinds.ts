// Copyright 2026 Adobe. All rights reserved.

/** Every editor preview the worker can compute. Each kind needs its own branch in `computeEditorPreview`. */
export const EDITOR_PREVIEW_KINDS = [
  "styles",
  "structures",
  "components",
  "spacing",
  "size",
  "radius",
  "elevation",
  "elevation-analysis",
  "icons",
  "icon-analysis",
  "opacity",
] as const;

export type EditorPreviewKind = (typeof EDITOR_PREVIEW_KINDS)[number];

/** Rejects a kind with no preview branch, so it cannot silently fall through to another editor's preview. */
export function assertEditorPreviewKind(
  kind: unknown,
): asserts kind is EditorPreviewKind {
  if (!(EDITOR_PREVIEW_KINDS as readonly unknown[]).includes(kind))
    throw new Error(`No editor preview is defined for "${String(kind)}".`);
}
