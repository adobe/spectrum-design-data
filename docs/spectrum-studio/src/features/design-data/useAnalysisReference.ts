// Copyright 2026 Adobe. All rights reserved.
import { useEffect, useMemo, useRef, useState } from "react";
import referenceUrl from "virtual:analysis-reference";
import { loadAnalysisReference } from "./analysisService";
import type { AnalysisInput } from "./comparison";
import { isArchitectureAssessment } from "./assessment";
import { isOutputMetadata } from "./materialization";
import { unavailableTokenReference } from "./tokenInventory";

export function useAnalysisReference() {
  const [reference, setReference] = useState<AnalysisInput>();
  const previous = useRef<AnalysisInput | undefined>(undefined);
  const [generation, setGeneration] = useState(0);
  const [status, setStatus] = useState("loading");
  const [error, setError] = useState("");
  useEffect(() => {
    const reload = () => setGeneration((value) => value + 1);
    import.meta.hot?.on("analysis:changed", reload);
    return () => import.meta.hot?.off("analysis:changed", reload);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setStatus(previous.current ? "refreshing" : "loading");
    setError("");
    void loadAnalysisReference(
      referenceUrl,
      !import.meta.env.DEV,
      controller.signal,
      generation,
    )
      .then((input) => {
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
        previous.current = input;
        setReference(input);
        setError(input.valueResolution?.error ?? "");
        setStatus(
          input.errors.length || input.valueResolution?.error
            ? "partial"
            : input.source.referenceOrigin === "packaged"
              ? "packaged"
              : "live",
        );
      })
      .catch((failure: unknown) => {
        if (controller.signal.aborted) return;
        setError(failure instanceof Error ? failure.message : String(failure));
        setStatus(previous.current ? "stale" : "unavailable");
      });
    return () => controller.abort();
  }, [generation]);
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
    reload: () => setGeneration((value) => value + 1),
  };
}
