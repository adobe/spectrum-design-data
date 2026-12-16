// Copyright 2026 Adobe. All rights reserved.
import { atom } from "jotai";
import type { ModeSelection } from "./modeResults";

export interface ComparisonSelection {
  /** Both come from the committed Analysis report. */
  source: "defaults" | "manifest";
  foundation?: string;
  modes?: ModeSelection;
}

// Navigation/filters only; never saved as authored design data.
export const comparisonSelectionAtom = atom<ComparisonSelection>({
  source: "manifest",
});
