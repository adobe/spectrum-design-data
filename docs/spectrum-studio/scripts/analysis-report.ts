// Copyright 2026 Adobe. All rights reserved.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { appRoot } from "./design-data-loader";
import { loadMainReference, mainReferenceRevision } from "./main-reference";
import { resolveColorOpacityValues } from "./color-opacity-resolution";
import { computeAnalysisComparison } from "../src/features/design-data/analysisWork";
import { assessGaps, gapRegister } from "../src/features/design-data/gaps";
import { canonicalJson } from "../src/features/design-data/canonicalJson";
import type { AnalysisInput } from "../src/features/design-data/comparison";
import {
  buildManifestComparison,
  STUDIO_MANIFEST_PATH,
  type PlatformDiffOutput,
} from "../src/features/design-data/manifestComparison";
import { readManifestValidation } from "../src/features/design-data/studioManifest";
import {
  ANALYSIS_REPORT_PATH,
  ANALYSIS_REPORT_REFRESH,
  analysisReportDiagnosticSummary,
  comparableAnalysisReport,
  packAnalysisReport,
  readAnalysisReport,
  type AnalysisReportStamps,
  type StoredAnalysisReport,
} from "../src/features/design-data/analysisReport";

/**
 * Builds the committed Analysis report with the design-data CLI: Studio's
 * shipped defaults compared with design-data on origin/main, the gap register,
 * and the Studio manifest's platform diff. `--write` saves it; `--check` fails
 * when the stored report no longer matches what this would write.
 */
const { values } = parseArgs({
  args: process.argv.slice(2).filter((value) => value !== "--"),
  options: { write: { type: "boolean" }, check: { type: "boolean" } },
});
const root = resolve(appRoot, "../..");
const cli = join(root, "sdk/target/debug/design-data");
const reportFile = join(root, ANALYSIS_REPORT_PATH);
const manifestFile = join(root, STUDIO_MANIFEST_PATH);

const fail = (message: string): never => {
  console.error(message);
  process.exit(1);
};
if (!existsSync(cli)) fail("No design-data CLI. Run moon run sdk:build first.");

const revision = await mainReferenceRevision(root);
const resolver = (input: AnalysisInput, reference?: AnalysisInput) =>
  resolveColorOpacityValues(input, root, cli, reference);
const comparison = await computeAnalysisComparison(
  {
    type: "compare",
    source: { dataset: "defaults" },
    reference: await loadMainReference(root, revision),
    resolveValues: true,
  },
  resolver,
);
const reference = comparison.reference;
const resolutionError =
  comparison.app.valueResolution?.error ??
  reference?.valueResolution?.error ??
  (!comparison.app.valueResolution ? "Values were not resolved." : undefined);
if (!reference || !comparison.report)
  fail("The design-data reference could not be loaded.");
if (resolutionError) fail(resolutionError);

const engine = `cli:${reference!.valueResolution!.engine}`;
const versionRun = spawnSync(cli, ["--version"], { encoding: "utf8" });
const cliVersion = versionRun.stdout.trim() || "unknown";
const foundationVersion = `@adobe/spectrum-design-data@${reference!.source.version}`;

// The CLI reads a dataset from disk, so give it main's data, not this branch's.
const temp = mkdtempSync(join(tmpdir(), "studio-analysis-report-"));
let platform: PlatformDiffOutput;
try {
  const archive = join(temp, "main.tar");
  const exported = spawnSync("git", [
    "-C",
    root,
    "archive",
    "--format=tar",
    `--output=${archive}`,
    revision,
    "packages/design-data",
    "packages/design-data-spec",
  ]);
  if (exported.status !== 0)
    fail(`Could not export origin/main: ${exported.stderr}`);
  const extracted = spawnSync("tar", ["-xf", archive, "-C", temp]);
  if (extracted.status !== 0)
    fail(`Could not unpack origin/main: ${extracted.stderr}`);
  writeFileSync(
    join(temp, ".design-data.toml"),
    `[platforms]\nstudio = ${JSON.stringify(manifestFile)}\n`,
  );
  const validation = spawnSync(
    cli,
    [
      "validate-manifest",
      join(temp, "packages/design-data"),
      "--manifest",
      manifestFile,
      "--format",
      "json",
    ],
    { encoding: "utf8", cwd: temp },
  );
  const messages = readManifestValidation(
    validation.error ? String(validation.error) : validation.stdout,
  );
  const diagnostics = [
    ...messages.errors.map((message) => `Error: ${message}`),
    ...messages.warnings.map((message) => `Warning: ${message}`),
    ...messages.infos.map((message) => `Note: ${message}`),
  ];
  const run = spawnSync(
    cli,
    ["platform", "diff", "studio", "--json", "--ignore-data-requirements"],
    { encoding: "utf8", cwd: temp, maxBuffer: 256 * 1024 * 1024 },
  );
  if (run.status === 0) {
    const output = JSON.parse(run.stdout) as { diff?: unknown };
    platform = { diff: output.diff, diagnostics };
  } else
    platform = {
      diagnostics,
      error: `platform diff failed: ${(run.stderr || String(run.error)).trim()}`,
    };
} finally {
  rmSync(temp, { recursive: true, force: true });
}

const manifestText = readFileSync(manifestFile, "utf8");
const manifest = await buildManifestComparison({
  text: manifestText,
  origin: "local-checkout",
  reference: reference!,
  platform,
  engine,
});
const report: StoredAnalysisReport = {
  schemaVersion: 1,
  stamps: {
    generatedAt: new Date().toISOString(),
    mainRevision: revision,
    referenceHash: reference!.source.hash,
    manifestHash: manifest.source.hash,
    defaultsHash: comparison.app.source.hash,
    engine,
    cliVersion,
    foundationVersion,
  },
  app: comparison.app,
  reference: reference!,
  report: comparison.report!,
  ...(comparison.manifestCandidate && {
    manifestCandidate: comparison.manifestCandidate,
  }),
  gaps: assessGaps(
    comparison.app,
    reference,
    comparison.report!.findings,
    gapRegister,
    false,
  ),
  manifest,
};

const packed = packAnalysisReport(report, [
  comparison.app.records,
  reference!.records,
]) as { stamps: AnalysisReportStamps };
const fingerprintOf = (value: { stamps: AnalysisReportStamps }) =>
  createHash("sha256")
    .update(canonicalJson(comparableAnalysisReport(value)))
    .digest("hex");
const storedFingerprint = (() => {
  if (!existsSync(reportFile)) return undefined;
  try {
    const value = JSON.parse(readFileSync(reportFile, "utf8"));
    return "report" in readAnalysisReport(value)
      ? fingerprintOf(value)
      : undefined;
  } catch {
    return undefined;
  }
})();
const same = storedFingerprint === fingerprintOf(packed);
const text = `${JSON.stringify(packed)}\n`;
console.log(
  `Defaults vs main ${revision.slice(0, 12)}: ${comparison.report!.findings.length} findings; manifest ${manifest.source.hash.slice(0, 12)}: ${manifest.changes.length} changes, ${manifest.diagnostics.length} diagnostics${analysisReportDiagnosticSummary(platform.error)}. Report ${(Buffer.byteLength(text) / 1e6).toFixed(1)} MB.`,
);
if (values.write) {
  if (same) console.log("Analysis report already current.");
  else {
    writeFileSync(reportFile, text);
    console.log(`Wrote ${ANALYSIS_REPORT_PATH}.`);
  }
} else if (!same) {
  console.error(
    `${ANALYSIS_REPORT_PATH} is out of date. Run: ${ANALYSIS_REPORT_REFRESH}`,
  );
  if (values.check) process.exit(1);
} else console.log("Analysis report is current.");
