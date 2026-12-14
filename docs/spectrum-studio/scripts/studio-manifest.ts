// Copyright 2026 Adobe. All rights reserved.
/// <reference lib="dom" />
/// <reference types="vite/client" />
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { compareDesignData } from "../src/features/design-data/comparison";
import { defaultsAnalysisInput } from "../src/features/design-data/projection";
import {
  buildStudioManifest,
  manifestText,
  parseIntentionalDivergence,
} from "../src/features/design-data/studioManifest";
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
 */
const { values } = parseArgs({
  args: process.argv.slice(2).filter((value) => value !== "--"),
  options: {
    "design-data-path": { type: "string" },
    write: { type: "boolean" },
    check: { type: "boolean" },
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
const report = buildStudioManifest(concepts, intentional, foundationVersion);
const text = manifestText(report.manifest);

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
if (values.write) {
  mkdirSync(dirname(manifestFile), { recursive: true });
  if (current !== text) writeFileSync(manifestFile, text);
  console.log(
    current === text ? "Manifest already current." : `Wrote ${manifestFile}.`,
  );
} else if (current !== text) {
  console.error(
    "platforms/studio/manifest.json is out of date. Run the studio-manifest-write check.",
  );
  if (values.check) process.exit(1);
} else console.log("Manifest is current.");
