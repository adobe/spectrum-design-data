// Copyright 2026 Adobe. All rights reserved.
// The local Analysis report (git-ignored, too large to commit).
// `scripts/analysis-report.ts` builds it with the design-data CLI; the app only
// reads it and says when it is missing or out of date.
import type {
  AnalysisInput,
  AnalysisRecord,
  AnalysisReport,
} from "./comparison";
import type { GapResult } from "./gaps";
import type { ManifestComparisonResult } from "./manifestComparison";
import type { StudioManifestReport } from "./studioManifest";

export const ANALYSIS_REPORT_PATH =
  "docs/spectrum-studio/data/analysis-report.json";
export const ANALYSIS_REPORT_REFRESH =
  "pnpm --dir docs/spectrum-studio check:focused --only analysis-snapshot-write";

export function analysisReportDiagnosticSummary(error?: string): string {
  if (!error) return "";
  return ` (${error.slice(0, 240)}${error.length > 240 ? "...; see report diagnostics" : ""})`;
}

export interface AnalysisReportStamps {
  generatedAt: string;
  /** The origin/main commit the reference was read from. */
  mainRevision: string;
  referenceHash: string;
  /** SHA-256 of `platforms/studio/manifest.json` as stored. */
  manifestHash: string;
  /** SHA-256 of the shipped defaults' Analysis records. */
  defaultsHash: string;
  /** `cli:<sha-256 of the binary>`. */
  engine: string;
  cliVersion: string;
  foundationVersion: string;
}

export interface StoredAnalysisReport {
  schemaVersion: 1;
  stamps: AnalysisReportStamps;
  /** Studio's shipped defaults, as compared. */
  app: AnalysisInput;
  /** design-data on origin/main, as compared. */
  reference: AnalysisInput;
  report: AnalysisReport;
  manifestCandidate?: StudioManifestReport;
  gaps: GapResult[];
  manifest: ManifestComparisonResult;
}

const stampKeys: (keyof AnalysisReportStamps)[] = [
  "generatedAt",
  "mainRevision",
  "referenceHash",
  "manifestHash",
  "defaultsHash",
  "engine",
  "cliVersion",
  "foundationVersion",
];

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/**
 * Findings, token rows and coverage all point at the same token records, so
 * the file keeps each record once in `records` and puts `{ "$record": n }`
 * where it appeared. Only objects that are one of `sources`' records are
 * shared; anything else is written as it is.
 */
export function packAnalysisReport(
  report: StoredAnalysisReport,
  sources: readonly (readonly AnalysisRecord[])[],
): unknown {
  const known = new Set<object>(sources.flat());
  const positions = new Map<object, number>();
  const records: AnalysisRecord[] = [];
  const pack = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(pack);
    if (!isObject(value)) return value;
    if (known.has(value)) {
      let position = positions.get(value);
      if (position === undefined) {
        position = records.push(value as unknown as AnalysisRecord) - 1;
        positions.set(value, position);
      }
      return { $record: position };
    }
    return Object.fromEntries(
      Object.entries(value).map(([key, member]) => [key, pack(member)]),
    );
  };
  const body = pack(report) as Record<string, unknown>;
  return { ...body, records };
}

function unpackRecords(value: Record<string, unknown>): unknown {
  const records = Array.isArray(value.records) ? value.records : [];
  const unpack = (member: unknown): unknown => {
    if (Array.isArray(member)) return member.map(unpack);
    if (!isObject(member)) return member;
    const keys = Object.keys(member);
    if (keys.length === 1 && typeof member.$record === "number") {
      const record = records[member.$record];
      if (!isObject(record))
        throw new Error(`Missing shared record ${member.$record}.`);
      return record;
    }
    return Object.fromEntries(
      Object.entries(member).map(([key, item]) => [key, unpack(item)]),
    );
  };
  const body = { ...value };
  delete body.records;
  return unpack(body);
}

export function readAnalysisReport(
  stored: unknown,
): { report: StoredAnalysisReport } | { error: string } {
  if (!isObject(stored))
    return { error: "The Analysis report is not a JSON object." };
  let value: Record<string, unknown>;
  try {
    value = unpackRecords(stored) as Record<string, unknown>;
  } catch (error) {
    return { error: `The Analysis report is damaged: ${String(error)}` };
  }
  if (value.schemaVersion !== 1)
    return {
      error: `Unsupported Analysis report version ${String(value.schemaVersion)}.`,
    };
  const stamps = value.stamps;
  if (
    !isObject(stamps) ||
    stampKeys.some((key) => typeof stamps[key] !== "string")
  )
    return { error: "The Analysis report stamps are incomplete." };
  if (
    !isObject(value.report) ||
    ![value.app, value.reference].every(
      (input) => isObject(input) && Array.isArray(input.records),
    ) ||
    !Array.isArray(value.gaps) ||
    !isObject(value.manifest) ||
    !Array.isArray(value.manifest.changes) ||
    !Array.isArray(value.manifest.entries)
  )
    return { error: "The Analysis report is missing required sections." };
  return { report: value as unknown as StoredAnalysisReport };
}

export interface AnalysisReportInputs {
  /** Undefined when the live reference is not origin/main (packaged builds). */
  referenceHash?: string;
  manifestHash?: string;
  defaultsHash?: string;
}

/** Says which current inputs no longer match the report's stamps. */
export function analysisReportFreshness(
  report: StoredAnalysisReport,
  current: AnalysisReportInputs,
): { current: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (
    current.referenceHash !== undefined &&
    current.referenceHash !== report.stamps.referenceHash
  )
    reasons.push("design-data main has changed since the report was made.");
  if (
    current.manifestHash !== undefined &&
    current.manifestHash !== report.stamps.manifestHash
  )
    reasons.push("The Studio manifest has changed since the report was made.");
  if (
    current.defaultsHash !== undefined &&
    current.defaultsHash !== report.stamps.defaultsHash
  )
    reasons.push(
      "Studio's default data has changed since the report was made.",
    );
  return { current: reasons.length === 0, reasons };
}

/**
 * Adds the report's CLI-resolved values to a live reference loaded from the
 * same main snapshot, so release status keeps its value evidence without
 * resolving values in the browser. Any other reference is returned unchanged.
 */
export function withReportValues(
  reference: AnalysisInput,
  report?: Pick<StoredAnalysisReport, "reference">,
): AnalysisInput {
  const stored = report?.reference;
  if (
    !stored?.resolvedValues ||
    stored.valueResolution?.error ||
    stored.source?.hash !== reference.source?.hash ||
    reference.resolvedValues
  )
    return reference;
  return {
    ...reference,
    resolvedValues: stored.resolvedValues,
    valueResolution: stored.valueResolution,
  };
}

/** The report without its generation time, for `--check`. */
export function comparableAnalysisReport<
  T extends { stamps: AnalysisReportStamps },
>(report: T): T {
  return { ...report, stamps: { ...report.stamps, generatedAt: "" } };
}
