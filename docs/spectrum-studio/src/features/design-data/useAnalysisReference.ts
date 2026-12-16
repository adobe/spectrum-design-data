// Copyright 2026 Adobe. All rights reserved.
import { useEffect, useMemo } from "react";
import { useAtomValue, useSetAtom, useStore } from "jotai";
import referenceUrl from "virtual:analysis-reference";
import {
  loadAnalysisReference,
  retainAnalysisService,
} from "./analysisService";
import { isArchitectureAssessment } from "./assessment";
import { withReportValues } from "./analysisReport";
import { loadAnalysisReport } from "./analysisReportLoader";
import { isOutputMetadata } from "./materialization";
import { unavailableTokenReference } from "./tokenInventory";
import {
  analysisReferenceStateAtom,
  reloadAnalysisReferenceAtom,
} from "./referenceState";

/** Mounted once by ApplicationWork; every surface reads the same reference. */
export function useLoadAnalysisReference() {
  const store = useStore();
  const { generation } = useAtomValue(analysisReferenceStateAtom);
  const reload = useSetAtom(reloadAnalysisReferenceAtom);
  useEffect(() => retainAnalysisService(), []);
  useEffect(() => {
    import.meta.hot?.on("analysis:changed", reload);
    return () => import.meta.hot?.off("analysis:changed", reload);
  }, [reload]);
  useEffect(() => {
    const controller = new AbortController();
    void loadAnalysisReference(
      referenceUrl,
      !import.meta.env.DEV,
      controller.signal,
      generation,
    )
      .then(async (loaded) => {
        const loadedReport = await loadAnalysisReport();
        const input = withReportValues(
          loaded,
          loadedReport.status === "ready" ? loadedReport.report : undefined,
        );
        if (
          !input.source ||
          !Array.isArray(input.records) ||
          !Array.isArray(input.errors) ||
          !Array.isArray(input.schemas) ||
          !Array.isArray(input.categories) ||
          !Array.isArray(input.limitations)
        )
          throw new Error("Invalid reference response.");
        if (
          input.architecture !== undefined &&
          !isArchitectureAssessment(input.architecture)
        )
          throw new Error("Invalid architectural assessment response.");
        if (
          input.outputMetadata !== undefined &&
          !isOutputMetadata(input.outputMetadata, input.records)
        )
          throw new Error("Invalid output provenance metadata response.");
        if (
          input.inventoryStatus !== undefined &&
          !["complete", "partial", "unavailable"].includes(
            input.inventoryStatus,
          )
        )
          throw new Error("Invalid inventory status response.");
        if (!input.records.length && input.errors.length && !input.architecture)
          throw new Error(input.errors.join("\n"));
        if (controller.signal.aborted) return;
        store.set(analysisReferenceStateAtom, {
          reference: input,
          generation,
          error: input.valueResolution?.error ?? input.errors.join("\n"),
          status:
            input.errors.length || input.valueResolution?.error
              ? "partial"
              : import.meta.env.DEV
                ? "live"
                : "packaged",
        });
      })
      .catch((failure: unknown) => {
        if (controller.signal.aborted) return;
        store.set(analysisReferenceStateAtom, (previous) => ({
          ...previous,
          error: failure instanceof Error ? failure.message : String(failure),
          status: previous.reference ? "stale" : "unavailable",
        }));
      });
    return () => controller.abort();
  }, [generation, store]);
}

export function useAnalysisReference() {
  const { reference, status, error, generation } = useAtomValue(
    analysisReferenceStateAtom,
  );
  const reload = useSetAtom(reloadAnalysisReferenceAtom);
  const stale = status === "stale" || status === "refreshing";
  const comparisonReference = useMemo(
    () =>
      reference ??
      (status === "unavailable"
        ? unavailableTokenReference(
            error || "Reference inventory is unavailable.",
          )
        : undefined),
    [reference, status, error],
  );
  return {
    reference,
    comparisonReference,
    status,
    error,
    stale,
    generation,
    reload,
  };
}
