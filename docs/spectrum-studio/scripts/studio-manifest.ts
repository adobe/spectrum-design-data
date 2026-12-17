// Copyright 2026 Adobe. All rights reserved.
/// <reference lib="dom" />
/// <reference types="vite/client" />
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { compareDesignData } from "../src/features/design-data/comparison";
import { defaultsAnalysisInput } from "../src/features/design-data/projection";
import {
  buildStudioManifest,
  manifestText,
  parseIntentionalDivergence,
  readManifestValidation,
  type StudioManifest,
} from "../src/features/design-data/studioManifest";
import { importManifestEdits } from "../src/features/design-data/studioManifestImport";
import { designSystemDefaults } from "../src/data/defaults";
import { serializeStudioDataFile } from "../src/data/studioData";
import { upgradeCanonicalTokenIdentities } from "../src/features/edit-session/canonicalIdentityUpgrade";
import type { CanonicalAuthoringDataset } from "../src/features/design-data/model";
import { readStudioDataset, writeStudioData } from "./studioDataFiles";
import type { BrowserTokenEdits } from "../src/features/tokens/browserEditTypes";
import {
  appRoot,
  loadReferenceInput,
  referenceRoot,
} from "./design-data-loader";
import { attachReferenceAssessment } from "./design-data-assessment";
import { resolveColorOpacityValues } from "./color-opacity-resolution";

/**
 * Writes every Studio value that differs from design-data to the platform
 * manifest at `platforms/studio/manifest.json`, each with a reason naming
 * its source (formula, hand edit or intentional). `--check` fails when the
 * file is out of date; `--write` saves it. Rows that cannot be written as an
 * override yet (unlinked, aliased in design-data) are withheld and counted.
 * `--import` reads the manifest back: values changed in it (for example in a
 * pull request) become Studio hand edits in `data/studio/tokens/`.
 */
const { values } = parseArgs({
  args: process.argv.slice(2).filter((value) => value !== "--"),
  options: {
    "design-data-path": { type: "string" },
    write: { type: "boolean" },
    check: { type: "boolean" },
    import: { type: "boolean" },
    verbose: { type: "boolean" },
  },
});
const root = resolve(appRoot, values["design-data-path"] ?? referenceRoot());
const manifestFile = resolve(appRoot, "../../platforms/studio/manifest.json");
const intentFile = join(appRoot, "data/intentional-divergence.json");
const intentional = parseIntentionalDivergence(
  JSON.parse(readFileSync(intentFile, "utf8")),
);
const foundationVersion = `@adobe/spectrum-design-data@${
  (
    JSON.parse(
      readFileSync(join(root, "packages/design-data/package.json"), "utf8"),
    ) as { version: string }
  ).version
}`;

const reference = await resolveColorOpacityValues(
  await attachReferenceAssessment(await loadReferenceInput(root), root),
  root,
);
const app = defaultsAnalysisInput();
app.source.root = appRoot;
const resolvedApp = await resolveColorOpacityValues(
  app,
  root,
  undefined,
  reference,
);
for (const input of [reference, resolvedApp])
  if (input.valueResolution?.error) {
    console.error(input.valueResolution.error);
    process.exit(1);
  }
const concepts =
  compareDesignData(resolvedApp, reference).colorOpacity?.concepts ?? [];
// An empty comparison means an input failed to load, not that Studio matches
// design-data; never overwrite the manifest with nothing.
if (!concepts.some((concept) => concept.rows.some((row) => row.app))) {
  const tokens = (input: typeof reference) =>
    input.records.filter((record) => record.category === "tokens").length;
  console.error(
    `No color or opacity rows to compare (Studio tokens ${tokens(resolvedApp)}, design-data tokens ${tokens(reference)}, resolved rows ${resolvedApp.resolvedValues?.length ?? 0}/${reference.resolvedValues?.length ?? 0}).`,
  );
  for (const message of [...reference.errors, ...resolvedApp.errors].slice(
    0,
    10,
  ))
    console.error(`  ${message}`);
  process.exit(1);
}
const report = buildStudioManifest(concepts, intentional, foundationVersion);
const text = manifestText(report.manifest);

if (values.import) {
  if (!existsSync(manifestFile)) {
    console.error(`${manifestFile} does not exist.`);
    process.exit(1);
  }
  const manifest = JSON.parse(readFileSync(manifestFile, "utf8")) as Pick<
    StudioManifest,
    "overrides"
  >;
  const editsFile = join(
    appRoot,
    "data/studio/tokens/browser-token-edits.json",
  );
  const edits = JSON.parse(
    readFileSync(editsFile, "utf8"),
  ) as BrowserTokenEdits;
  const result = importManifestEdits({
    manifest: { overrides: manifest.overrides ?? [] },
    concepts,
    edits,
    modeSets: designSystemDefaults.system.modeSets,
    opacityLevels:
      designSystemDefaults.system.foundations.opacity?.levels ?? [],
  });
  if (
    serializeStudioDataFile(result.edits) !== serializeStudioDataFile(edits)
  ) {
    // Same identity step as saving in the app: keeps each edited row's id.
    const { foundations, ...system } = structuredClone(
      designSystemDefaults.system,
    );
    const { color, ...dimensions } = foundations;
    const after = upgradeCanonicalTokenIdentities({
      ...system,
      ...dimensions,
      colorSystem: color,
      browserTokenEdits: result.edits,
    });
    const dataset = readStudioDataset() as CanonicalAuthoringDataset;
    dataset.system.browserTokenEdits = after.browserTokenEdits;
    dataset.system.components = after.components;
    dataset.system.aliases = after.aliases;
    dataset.system.taxonomy = after.taxonomy;
    writeStudioData(dataset);
  }
  console.log(
    `Imported ${result.imported.length} hand edits and cleared ${result.cleared.length} from the manifest.`,
  );
  for (const [label, targets] of [
    ["No Studio token for", result.unmatched],
    ["Cannot import yet", result.unsupported],
  ] as const)
    if (targets.length) console.warn(`${label}: ${targets.join(", ")}.`);
  process.exit(0);
}

const counts = new Map<string, number>();
for (const row of report.withheld)
  counts.set(row.reason, (counts.get(row.reason) ?? 0) + 1);
console.log(
  `Overrides: ${report.manifest.overrides.length} (generated ${report.exported.generated}, manual ${report.exported.manual}, intentional ${report.exported.intentional}; near-misses ${report.nearMisses.length}). Withheld rows: ${report.withheld.length}${
    counts.size
      ? ` (${[...counts]
          .sort(([a], [b]) => a.localeCompare(b, "en"))
          .map(([reason, count]) => `${reason} ${count}`)
          .join(", ")})`
      : ""
  }.`,
);
const studioRows = Object.values(report.provenance).reduce(
  (sum, count) => sum + count,
  0,
);
const share = (count: number) =>
  studioRows ? `${((count / studioRows) * 100).toFixed(1)}%` : "0%";
console.log(
  `Provenance of ${studioRows} Studio color and opacity rows: formula ${share(report.provenance.formula)}, manual override ${share(report.provenance["manual-override"])}, manual ${share(report.provenance.manual)}.`,
);
if (values.verbose)
  for (const row of report.withheld)
    console.log(
      `  ${row.reason}: ${row.label} ${JSON.stringify(row.context)} (${row.verdict})`,
    );
if (report.unusedIntentional.length)
  console.warn(
    `Intentional entries with nothing to export: ${report.unusedIntentional.join(", ")}.`,
  );

const current = existsSync(manifestFile)
  ? readFileSync(manifestFile, "utf8")
  : undefined;
// Read the written file back through design-data's own manifest checks.
function validateManifest() {
  const run = spawnSync(
    join(root, "sdk/target/debug/design-data"),
    [
      "validate-manifest",
      join(root, "packages/design-data"),
      "--manifest",
      manifestFile,
      "--format",
      "json",
    ],
    { encoding: "utf8" },
  );
  const result = readManifestValidation(
    run.error ? String(run.error) : run.stdout,
  );
  for (const message of result.warnings) console.warn(`Warning: ${message}`);
  for (const message of result.infos) console.log(`Note: ${message}`);
  if (!result.valid) {
    for (const message of result.errors) console.error(`Error: ${message}`);
    process.exit(1);
  }
  console.log(
    `design-data accepts the manifest (${result.warnings.length} warnings).`,
  );
}
if (values.write) {
  mkdirSync(dirname(manifestFile), { recursive: true });
  if (current !== text) writeFileSync(manifestFile, text);
  console.log(
    current === text ? "Manifest already current." : `Wrote ${manifestFile}.`,
  );
  validateManifest();
} else if (current !== text) {
  console.error(
    "platforms/studio/manifest.json is out of date. Run the studio-manifest-write check.",
  );
  if (values.check) process.exit(1);
} else {
  console.log("Manifest is current.");
  validateManifest();
}
