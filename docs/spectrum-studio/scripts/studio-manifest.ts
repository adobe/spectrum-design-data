// Copyright 2026 Adobe. All rights reserved.
/// <reference lib="dom" />
/// <reference types="vite/client" />
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { compareDesignData } from "../src/features/design-data/comparison";
import {
  appOnlyTokenValues,
  type AppOnlyTokenValue,
} from "../src/features/design-data/colorOpacityAssessment";
import { defaultsAnalysisInput } from "../src/features/design-data/projection";
import {
  buildStudioManifest,
  extensionFiles,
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
 * Writes Studio's divergence from design-data to the platform manifest at
 * `platforms/studio/manifest.json` and its `extensions/` folder: an override
 * for every value that differs from a design-data token, a new token for
 * every Studio-only value, and a new mode set for every Studio-only set. Each
 * entry has a reason naming its source (formula, hand edit or intentional).
 * `--check` fails when a file is out of date; `--write` saves them. Rows that
 * cannot be written yet are withheld and counted.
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
const assessment = compareDesignData(resolvedApp, reference).colorOpacity;
const concepts = assessment?.concepts ?? [];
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
const referenceTokens = reference.records.filter(
  (record) => record.category === "tokens",
);
// The most common token type design-data gives each property, aliases aside.
const schemaCounts = new Map<string, Map<string, number>>();
for (const record of referenceTokens) {
  const property = record.structuredName?.property;
  if (
    typeof property !== "string" ||
    !record.schema ||
    record.schema.endsWith("/alias.json")
  )
    continue;
  const counts = schemaCounts.get(property) ?? new Map<string, number>();
  counts.set(record.schema, (counts.get(record.schema) ?? 0) + 1);
  schemaCounts.set(property, counts);
}
const schemaByProperty = new Map(
  [...schemaCounts].map(([property, counts]) => [
    property,
    [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0],
  ]),
);
const modeSetDir = join(root, "packages/design-data/mode-sets");
const foundationModeSets = new Map(
  readdirSync(modeSetDir)
    .filter((file) => file.endsWith(".json"))
    .map((file) => {
      const set = JSON.parse(readFileSync(join(modeSetDir, file), "utf8")) as {
        name: string;
        default: string;
        modes: (string | { name: string })[];
      };
      return [
        set.name,
        {
          default: set.default,
          modes: set.modes.map((mode) =>
            typeof mode === "string" ? mode : mode.name,
          ),
        },
      ] as const;
    }),
);
const fieldDir = join(root, "packages/design-data/fields");
const foundationFields = new Map(
  readdirSync(fieldDir)
    .filter((file) => file.endsWith(".json"))
    .map((file) => {
      const field = JSON.parse(readFileSync(join(fieldDir, file), "utf8")) as {
        name: string;
        serialization: { position: number };
      };
      return [field.name, field.serialization.position] as const;
    }),
);
// Studio-only rows, plus Studio modes of shared tokens design-data lacks.
const newTokens: AppOnlyTokenValue[] = assessment
  ? [
      ...appOnlyTokenValues(assessment, resolvedApp),
      ...assessment.enhancements.flatMap((item) =>
        item.app && item.issue === null
          ? [
              {
                record: item.app,
                type: item.type,
                context: item.context,
                value: item.value,
                issue: null,
              },
            ]
          : [],
      ),
    ]
  : [];
const report = buildStudioManifest(concepts, intentional, foundationVersion, {
  newTokens,
  foundationUuids: new Set(
    referenceTokens.flatMap((record) =>
      record.identity ? [record.identity] : [],
    ),
  ),
  foundationConceptIds: new Set(
    referenceTokens.flatMap((record) =>
      record.conceptId ? [record.conceptId] : [],
    ),
  ),
  schemaByProperty,
  modeSets: designSystemDefaults.system.modeSets,
  foundationModeSets,
  foundationFields,
  categories: (() => {
    const { taxonomy } = designSystemDefaults.system;
    const byId = new Map(taxonomy.categories.map((item) => [item.id, item]));
    return taxonomy.order.flatMap((id) => byId.get(id) ?? []);
  })(),
});
const text = manifestText(report.manifest);
const extensionsDir = join(dirname(manifestFile), "extensions");
const files = extensionFiles(report.extensions);
// Studio owns its token file and every mode-set and field file; anything else
// there that the export no longer writes is stale.
const ownedFiles = [
  "tokens/studio.tokens.json",
  ...["mode-sets", "fields"].flatMap((folder) =>
    existsSync(join(extensionsDir, folder))
      ? readdirSync(join(extensionsDir, folder))
          .filter((file) => file.endsWith(".json"))
          .map((file) => `${folder}/${file}`)
      : [],
  ),
];
const staleFiles = ownedFiles.filter(
  (file) => !(file in files) && existsSync(join(extensionsDir, file)),
);
const changedFiles = Object.entries(files).filter(([file, content]) => {
  const path = join(extensionsDir, file);
  return !existsSync(path) || readFileSync(path, "utf8") !== content;
});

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
    ["Imported", result.imported],
    ["Cleared", result.cleared],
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
console.log(
  `New tokens: ${report.extensions.tokens.length}. New mode sets: ${report.extensions.modeSets.length}${
    report.extensions.modeSets.length
      ? ` (${report.extensions.modeSets.map((set) => set.name).join(", ")})`
      : ""
  }. New fields: ${report.extensions.fields.length}${
    report.extensions.fields.length
      ? ` (${report.extensions.fields.map((field) => field.name).join(", ")})`
      : ""
  }.`,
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
    // The JSON report can exceed spawnSync's 1 MiB default buffer.
    { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 },
  );
  const result = readManifestValidation(
    run.error ? String(run.error) : run.stdout,
  );
  // Summarize by rule so a large export does not flood the check log.
  const byRule = new Map<string, string[]>();
  for (const message of result.warnings) {
    const rule = message.split(" ")[0];
    byRule.set(rule, [...(byRule.get(rule) ?? []), message]);
  }
  for (const [rule, messages] of byRule) {
    console.warn(`Warning: ${rule} x${messages.length}, for example:`);
    for (const message of messages.slice(0, 5)) console.warn(`  ${message}`);
  }
  for (const message of result.infos) console.log(`Note: ${message}`);
  if (!result.valid) {
    for (const message of result.errors.slice(0, 50))
      console.error(`Error: ${message}`);
    if (result.errors.length > 50)
      console.error(`...and ${result.errors.length - 50} more errors.`);
    process.exit(1);
  }
  console.log(
    `design-data accepts the manifest (${result.warnings.length} warnings).`,
  );
}
const upToDate = current === text && !changedFiles.length && !staleFiles.length;
if (values.write) {
  mkdirSync(dirname(manifestFile), { recursive: true });
  if (current !== text) writeFileSync(manifestFile, text);
  for (const [file, content] of changedFiles) {
    mkdirSync(dirname(join(extensionsDir, file)), { recursive: true });
    writeFileSync(join(extensionsDir, file), content);
  }
  for (const file of staleFiles) rmSync(join(extensionsDir, file));
  console.log(
    upToDate
      ? "Manifest already current."
      : `Wrote ${manifestFile} and ${changedFiles.length} extension files; removed ${staleFiles.length}.`,
  );
  validateManifest();
} else if (!upToDate) {
  console.error(
    `platforms/studio is out of date (${[
      ...(current !== text ? ["manifest.json"] : []),
      ...changedFiles.map(([file]) => `extensions/${file}`),
      ...staleFiles.map((file) => `extensions/${file} (stale)`),
    ].join(", ")}). Run the studio-manifest-write check.`,
  );
  if (values.check) process.exit(1);
} else {
  console.log("Manifest is current.");
  validateManifest();
}
