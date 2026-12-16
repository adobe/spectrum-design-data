// Copyright 2026 Adobe. All rights reserved.
/// <reference lib="webworker" />
import type { AnalysisInput } from "./comparison";
import type { AnalysisMessage, AnalysisReply } from "./analysisService";
import {
  verifyPackagedReference,
  type PackagedReference,
} from "./packagedReference";

// Loads the design-data reference for release status and reference overrides.
// Comparisons come from the CLI-generated Analysis report, not this worker.
self.onmessage = async (event: MessageEvent<AnalysisMessage>) => {
  const { id, input } = event.data;
  try {
    const response = await fetch(input.url);
    if (!response.ok)
      throw new Error(`Reference request failed (${response.status}).`);
    let reference: AnalysisInput | undefined;
    if (input.packaged) {
      const snapshot: PackagedReference = await response.json();
      reference = await verifyPackagedReference(snapshot, [], "");
    } else {
      reference = (await response.json()) as AnalysisInput;
    }
    if (
      !reference?.source ||
      !Array.isArray(reference.records) ||
      !Array.isArray(reference.errors) ||
      !Array.isArray(reference.limitations)
    )
      throw new Error("Invalid reference inventory response.");
    self.postMessage({
      id,
      type: "ready",
      value: { type: "reference", result: reference },
    } satisfies AnalysisReply);
  } catch (failure) {
    self.postMessage({
      id,
      type: "error",
      error: failure instanceof Error ? failure.message : String(failure),
    } satisfies AnalysisReply);
  }
};
