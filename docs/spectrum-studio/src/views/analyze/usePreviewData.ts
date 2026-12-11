// Copyright 2026 Adobe. All rights reserved.
import { useAtomValue } from "jotai";
import {
  isPreviewDriven,
  previewOnlyParameterIdsAtom,
} from "../../features/modes/preview";

/** Header badge shown while the displayed charts use preview-only setting values. */
export function usePreviewData(drivers: readonly string[]) {
  return isPreviewDriven(useAtomValue(previewOnlyParameterIdsAtom), drivers);
}
