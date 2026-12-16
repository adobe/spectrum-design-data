// Copyright 2026 Adobe. All rights reserved.
import { atom } from "jotai";
import type { AnalysisInput } from "./comparison";
import { createReleaseReference } from "../tokens/releaseStatus";

export interface AnalysisReferenceState {
  reference?: AnalysisInput;
  status:
    | "loading"
    | "refreshing"
    | "live"
    | "packaged"
    | "partial"
    | "stale"
    | "unavailable";
  error: string;
  generation: number;
}

export const analysisReferenceStateAtom = atom<AnalysisReferenceState>({
  status: "loading",
  error: "",
  generation: 0,
});

export const reloadAnalysisReferenceAtom = atom(null, (get, set) => {
  const state = get(analysisReferenceStateAtom);
  set(analysisReferenceStateAtom, {
    ...state,
    status: state.reference ? "refreshing" : "loading",
    error: "",
    generation: state.generation + 1,
  });
});

export const releaseReferenceAtom = atom((get) => {
  const { reference, status, error } = get(analysisReferenceStateAtom);
  return createReleaseReference(reference, {
    stale: status === "stale" || status === "refreshing",
    pending: status === "loading" || status === "refreshing",
    error,
  });
});
