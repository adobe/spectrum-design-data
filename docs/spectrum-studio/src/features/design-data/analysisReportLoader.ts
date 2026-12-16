// Copyright 2026 Adobe. All rights reserved.
import reportUrl from "virtual:analysis-report";
import manifestUrl from "virtual:studio-manifest";
import {
  ANALYSIS_REPORT_PATH,
  readAnalysisReport,
  type StoredAnalysisReport,
} from "./analysisReport";
import { contentHash } from "./manifestComparison";

export type LoadedAnalysisReport =
  | { status: "pending" }
  | { status: "ready"; report: StoredAnalysisReport; manifestHash?: string }
  | { status: "unavailable"; error: string };

async function fetchText(url: string) {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok)
    throw new Error(
      response.status === 404
        ? `${ANALYSIS_REPORT_PATH} has not been generated.`
        : `Request for ${url} failed (${response.status}).`,
    );
  return response.text();
}

async function loadReport(): Promise<LoadedAnalysisReport> {
  try {
    if (!reportUrl)
      throw new Error(
        `${ANALYSIS_REPORT_PATH} was not generated before this build.`,
      );
    const [text, manifest] = await Promise.all([
      fetchText(reportUrl),
      fetchText(manifestUrl).catch(() => undefined),
    ]);
    const read = readAnalysisReport(JSON.parse(text));
    if ("error" in read) throw new Error(read.error);
    const manifestHash =
      manifest === undefined ? undefined : await contentHash(manifest);
    return { status: "ready", report: read.report, manifestHash };
  } catch (failure) {
    return {
      status: "unavailable",
      error: failure instanceof Error ? failure.message : String(failure),
    };
  }
}

// One download shared by every reader; dropped when the report file changes.
let shared: Promise<LoadedAnalysisReport> | undefined;
let version = 0;
const listeners = new Set<() => void>();

export function loadAnalysisReport() {
  shared ??= loadReport();
  return shared;
}

export function analysisReportVersion() {
  return version;
}

export function invalidateAnalysisReport() {
  shared = undefined;
  version++;
  listeners.forEach((listener) => listener());
}

export function onAnalysisReportChange(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

import.meta.hot?.on("analysis:changed", invalidateAnalysisReport);
