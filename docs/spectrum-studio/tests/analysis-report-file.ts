// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import {
  analysisReportDiagnosticSummary,
  analysisReportFreshness,
  comparableAnalysisReport,
  packAnalysisReport,
  readAnalysisReport,
  type StoredAnalysisReport,
} from "../src/features/design-data/analysisReport";
import type {
  AnalysisInput,
  AnalysisRecord,
} from "../src/features/design-data/comparison";

const record = (id: string): AnalysisRecord => ({
  id,
  identity: id,
  category: "tokens",
  name: id,
  source: "tokens/fixture.json",
  pointer: `/${id}`,
  classification: "generated",
  value: 1,
});
const input = (records: AnalysisRecord[], hash: string): AnalysisInput => ({
  source: {
    kind: "reference",
    root: "fixture",
    hash,
    revision: "fixture",
    dirty: false,
    version: "fixture",
    validator: "fixture",
  },
  records,
  categories: ["tokens"],
  schemas: [],
  errors: [],
  limitations: [],
  inventoryStatus: "complete",
});
const shared = record("shared");
const app = input([shared, record("app-only")], "app");
const reference = input([record("ref-only")], "ref");
const stored = {
  schemaVersion: 1,
  stamps: {
    generatedAt: "2026-01-01T00:00:00Z",
    mainRevision: "abc",
    referenceHash: "ref",
    manifestHash: "manifest",
    defaultsHash: "defaults",
    engine: "cli:fixture",
    cliVersion: "0.64.3",
    foundationVersion: "3.5.22",
  },
  app,
  reference,
  report: { findings: [{ record: shared }] },
  gaps: [],
  manifest: { changes: [], entries: [] },
} as unknown as StoredAnalysisReport;

const packed = packAnalysisReport(stored, [app.records, reference.records]) as {
  records: AnalysisRecord[];
  app: { records: unknown[] };
};
assert.equal(packed.records.length, 3, "Each record is written once.");
assert.deepEqual(packed.app.records[0], { $record: 0 });
const round = readAnalysisReport(JSON.parse(JSON.stringify(packed)));
assert("report" in round, "A packed report reads back.");
assert.deepEqual(round.report, JSON.parse(JSON.stringify(stored)));
assert.equal(
  (round.report.report as unknown as { findings: { record: unknown }[] })
    .findings[0].record,
  round.report.app.records[0],
  "Shared records stay one object after reading.",
);

const errorOf = (value: unknown) => {
  const result = readAnalysisReport(value);
  assert("error" in result);
  return result.error;
};
assert.match(errorOf([]), /not a JSON object/);
assert.match(errorOf({ ...packed, schemaVersion: 2 }), /Unsupported/);
assert.match(
  errorOf({ ...packed, stamps: { ...stored.stamps, engine: 1 } }),
  /stamps are incomplete/,
);
assert.match(
  errorOf({ ...packed, app: undefined }),
  /missing required sections/,
);
assert.match(
  errorOf({ ...packed, reference: { records: "none" } }),
  /missing required sections/,
);
assert.match(
  errorOf({ ...packed, app: { records: [{ $record: 99 }] } }),
  /damaged/,
);

assert.deepEqual(
  analysisReportFreshness(stored, {
    referenceHash: "ref",
    manifestHash: "manifest",
    defaultsHash: "defaults",
  }),
  { current: true, reasons: [] },
);
const stale = analysisReportFreshness(stored, {
  referenceHash: "new",
  manifestHash: "new",
  defaultsHash: "new",
});
assert.equal(stale.current, false);
assert.equal(stale.reasons.length, 3, "Each changed input is named.");
assert.deepEqual(
  analysisReportFreshness(stored, { manifestHash: "manifest" }),
  { current: true, reasons: [] },
  "Inputs the app cannot see (packaged builds) are not reported as stale.",
);
assert.equal(comparableAnalysisReport(stored).stamps.generatedAt, "");
assert.equal(comparableAnalysisReport(stored).stamps.mainRevision, "abc");

assert.equal(analysisReportDiagnosticSummary(), "");
assert.equal(
  analysisReportDiagnosticSummary("platform diff failed"),
  " (platform diff failed)",
);
const largeDiagnostic = `platform diff failed: ${"schema validation error\n".repeat(100000)}`;
const diagnosticSummary = analysisReportDiagnosticSummary(largeDiagnostic);
assert(
  diagnosticSummary.length < 300,
  "Large CLI errors cannot flood the log.",
);
assert.match(diagnosticSummary, /platform diff failed:/);
assert.match(diagnosticSummary, /see report diagnostics/);
const withDiagnostic = {
  ...stored,
  manifest: { ...stored.manifest, diagnostics: [largeDiagnostic] },
};
const diagnosticRoundTrip = readAnalysisReport(
  packAnalysisReport(withDiagnostic, [app.records, reference.records]),
);
assert("report" in diagnosticRoundTrip);
assert.deepEqual(diagnosticRoundTrip.report.manifest.diagnostics, [
  largeDiagnostic,
]);

console.log(
  "Analysis report: packing, reading, damaged-file errors and freshness passed.",
);
