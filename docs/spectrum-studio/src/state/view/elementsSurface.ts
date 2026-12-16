// Copyright 2026 Adobe. All rights reserved.
import { atom } from "jotai";
import {
  resolvedBackgroundAtom,
  resolvedColorSystemDocumentAtom,
} from "../../features/color-system/state";
import {
  cardPreviewSurface,
  elementsSurfaceStyle,
} from "../../features/color-system/previewSurface";
import { rulesAtom } from "../../features/logic/library";
export { elementsSurfaceStyle } from "../../features/color-system/previewSurface";

export const elementsSurfaceStyleAtom = atom((get) =>
  elementsSurfaceStyle(get(resolvedBackgroundAtom)),
);

/** Card pictures sit on the previewed mode's generated gray-50, so the preview area reads against the page. */
export const cardSurfaceStyleAtom = atom((get) =>
  cardPreviewSurface(get(resolvedColorSystemDocumentAtom), get(rulesAtom)),
);
