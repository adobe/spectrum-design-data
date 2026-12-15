// Copyright 2026 Adobe. All rights reserved.
import { atom } from "jotai";
import type { AnalysisDataset } from "./analysisWork";
import type { ModeSelection } from "./modeResults";

export interface ComparisonSelection {
  source: AnalysisDataset | "manifest";
  foundation?: string;
  modes?: ModeSelection;
}

// Navigation/filters only; never saved as authored design data.
export const comparisonSelectionAtom = atom<ComparisonSelection>({
  source: "working",
});
