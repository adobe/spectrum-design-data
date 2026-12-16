// Copyright 2026 Adobe. All rights reserved.
import { useCallback, useEffect, useMemo, useState } from "react";
import { analysisReportFreshness } from "./analysisReport";
import {
  analysisReportVersion,
  invalidateAnalysisReport,
  loadAnalysisReport,
  onAnalysisReportChange,
  type LoadedAnalysisReport,
} from "./analysisReportLoader";
import { useAnalysisReference } from "./useAnalysisReference";

/**
 * Reads the committed Analysis report and says whether the manifest or
 * design-data main have changed since it was made. Default-data changes are
 * caught by the `analysis-snapshot-check` check, not here.
 */
export function useAnalysisReport() {
  const [generation, setGeneration] = useState(analysisReportVersion);
  const [loaded, setLoaded] = useState<LoadedAnalysisReport>({
    status: "pending",
  });
  const { reference } = useAnalysisReference();
  useEffect(
    () => onAnalysisReportChange(() => setGeneration(analysisReportVersion())),
    [],
  );
  const retry = useCallback(invalidateAnalysisReport, []);
  useEffect(() => {
    let cancelled = false;
    void loadAnalysisReport().then((value) => {
      if (!cancelled) setLoaded(value);
    });
    return () => {
      cancelled = true;
    };
  }, [generation]);
  const referenceHash =
    reference?.source.referenceOrigin === "fetched-main"
      ? reference.source.hash
      : undefined;
  const freshness = useMemo(
    () =>
      loaded.status === "ready"
        ? analysisReportFreshness(loaded.report, {
            referenceHash,
            manifestHash: loaded.manifestHash,
          })
        : undefined,
    [loaded, referenceHash],
  );
  return {
    report: loaded.status === "ready" ? loaded.report : undefined,
    error: loaded.status === "unavailable" ? loaded.error : undefined,
    state: loaded.status,
    freshness,
    retry,
  };
}
