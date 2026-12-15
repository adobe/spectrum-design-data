// Copyright 2026 Adobe. All rights reserved.
import { useEffect, useMemo, useRef, useState } from "react";
import manifestUrl from "virtual:studio-manifest";
import {
  LatestRequest,
  type DerivedState,
} from "../derived-work/LatestRequest";
import { compareManifest, retainAnalysisService } from "./analysisService";
import type { AnalysisInput } from "./comparison";
import {
  manifestWithFreshness,
  type ManifestComparisonRequest,
  type ManifestComparisonResult,
} from "./manifestComparison";

export function useManifestComparison(
  reference: AnalysisInput | undefined,
  generation: number,
  enabled = true,
  stale = false,
) {
  const input = useMemo(
    (): ManifestComparisonRequest | undefined =>
      enabled && reference
        ? {
            type: "manifest",
            url: manifestUrl,
            packaged: !import.meta.env.DEV,
            reference,
            generation,
          }
        : undefined,
    [reference, generation, enabled],
  );
  const [state, setState] =
    useState<
      DerivedState<ManifestComparisonRequest, ManifestComparisonResult>
    >();
  const controller =
    useRef<LatestRequest<ManifestComparisonRequest, ManifestComparisonResult>>(
      undefined,
    );
  useEffect(() => {
    const current = new LatestRequest(compareManifest, setState);
    controller.current = current;
    const release = retainAnalysisService();
    return () => {
      current.cancel();
      controller.current = undefined;
      release();
    };
  }, []);
  useEffect(() => {
    if (input) controller.current?.request(input, "visible");
    else controller.current?.cancel();
  }, [input]);
  const result =
    state && input && state.input === input && state.status === "ready"
      ? state.value
      : undefined;
  const error =
    state && input && state.input === input && state.status === "unavailable"
      ? state.error
      : undefined;
  const qualifiedResult = useMemo(
    () => result && manifestWithFreshness(result, stale),
    [result, stale],
  );
  return {
    result: qualifiedResult,
    error,
    state: error
      ? ("unavailable" as const)
      : result
        ? ("ready" as const)
        : ("pending" as const),
    retry: () => controller.current?.retry(),
  };
}
