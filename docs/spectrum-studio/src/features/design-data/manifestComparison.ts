// Copyright 2026 Adobe. All rights reserved.
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import manifestSchema from "../../../../../packages/design-data-spec/schemas/manifest.schema.json" with { type: "json" };
import tokenSchema from "../../../../../packages/design-data-spec/schemas/token.schema.json" with { type: "json" };
import colorSchema from "../../../../../packages/design-data-spec/schemas/value-types/color.schema.json" with { type: "json" };
import documentSchema from "../../../../../packages/design-data-spec/schemas/document-block.schema.json" with { type: "json" };
import type { AnalysisInput, AnalysisRecord } from "./comparison";
import { canonicalJson } from "./canonicalJson";

export const STUDIO_MANIFEST_PATH = "platforms/studio/manifest.json";

const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);
for (const schema of [colorSchema, documentSchema, tokenSchema])
  ajv.addSchema(schema);
const validateManifest = ajv.compile(manifestSchema);

/** What the design-data CLI reports for the Studio platform. */
export interface PlatformDiffOutput {
  /** The `diff` object of `platform diff --json`; absent when it failed. */
  diff?: unknown;
  /** Messages from `validate-manifest --format json`. */
  diagnostics: unknown[];
  error?: string;
}

export interface ManifestEntryReview {
  index: number;
  target: string;
  value?: unknown;
  reference?: unknown;
  reason?: string;
  basis?: unknown;
  basisChanged?: boolean;
}

export interface ManifestChange {
  id: string;
  layer: string;
  name: string;
  change: string;
  fields: unknown[];
  provenance: unknown[];
}

export interface ManifestComparisonResult {
  freshness: "current" | "stale";
  source: {
    path: string;
    origin: "local-checkout" | "packaged";
    hash: string;
    foundationVersion?: string;
    reference: AnalysisInput["source"];
    engine: string;
  };
  entries: ManifestEntryReview[];
  entryCount: number;
  changes: ManifestChange[];
  resolvedIds: string[];
  diagnostics: unknown[];
  limitations: string[];
  error?: string;
  records: AnalysisRecord[];
  assessable: boolean;
}

export function jsonObject(
  value: unknown,
): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

export async function contentHash(text: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

export interface ManifestComparisonInput {
  /** The manifest file text exactly as stored. */
  text: string;
  origin: ManifestComparisonResult["source"]["origin"];
  reference: AnalysisInput;
  platform: PlatformDiffOutput;
  /** The tool that produced `platform`, for example `cli:<sha>`. */
  engine: string;
}

/**
 * Builds the review of Studio's manifest from the CLI's platform diff. Pure, so
 * the report script and tests share it. `records` holds the reference tokens;
 * the stored report drops them and the app restores them with
 * `withReferenceRecords`.
 */
export async function buildManifestComparison({
  text,
  origin,
  reference,
  platform,
  engine,
}: ManifestComparisonInput): Promise<ManifestComparisonResult> {
  const manifest: unknown = JSON.parse(text);
  const root = jsonObject(manifest);
  if (!root) throw new Error("Studio manifest must be a JSON object.");
  if (!validateManifest(manifest))
    throw new Error(
      `Invalid Studio manifest: ${ajv.errorsText(validateManifest.errors)}`,
    );
  // The first slice loads one manifest, not a directory of platform extensions.
  if (
    root.extensionsDir !== undefined ||
    root.extensions !== undefined ||
    typeof root.includeNames === "string"
  )
    throw new Error(
      "Manifest extension directories and external names files are not supported by this comparison.",
    );
  const hash = await contentHash(text);
  const diff = jsonObject(platform.diff);
  const changes: ManifestChange[] = [];
  if (diff) {
    if (!Array.isArray(diff.changes) || !Array.isArray(diff.resolved))
      throw new Error("Unreadable SDK platform diff.");
    for (const value of diff.changes) {
      const row = jsonObject(value);
      if (
        !row ||
        typeof row.id !== "string" ||
        typeof row.layer !== "string" ||
        typeof row.name !== "string" ||
        typeof row.change !== "string" ||
        !Array.isArray(row.fields) ||
        (row.provenance !== undefined && !Array.isArray(row.provenance))
      )
        throw new Error("Unreadable SDK platform change.");
      changes.push({
        id: row.id,
        layer: row.layer,
        name: row.name,
        change: row.change,
        fields: row.fields,
        provenance: Array.isArray(row.provenance) ? row.provenance : [],
      });
    }
  }
  const tokens = referenceTokenRecords(reference);
  const byIdentity = new Map(
    tokens.filter((row) => row.identity).map((row) => [row.identity!, row]),
  );
  const entries: ManifestEntryReview[] = [];
  if (Array.isArray(root.overrides))
    root.overrides.forEach((value: unknown, index: number) => {
      const entry = jsonObject(value);
      if (!entry || typeof entry.target !== "string") return;
      const basis = jsonObject(entry.basis)?.value;
      const target = byIdentity.get(entry.target);
      entries.push({
        index,
        target: entry.target,
        value: entry.value ?? entry.$ref,
        reference: target?.reference ?? target?.value,
        ...(typeof entry.reason === "string" && { reason: entry.reason }),
        basis,
        ...(target &&
          basis !== undefined && {
            basisChanged: canonicalJson(basis) !== canonicalJson(target.value),
          }),
      });
    });
  const resolvedIds = (Array.isArray(diff?.resolved) ? diff.resolved : []).map(
    (value: unknown) => {
      const row = jsonObject(value);
      if (!row || typeof row.uuid !== "string")
        throw new Error("Unreadable SDK resolved change.");
      return row.uuid;
    },
  );
  const limitations = [
    "A manifest is a platform delta. Inherited foundation values do not prove Studio can generate them.",
    "This view compares token records and CLI-resolved changes, not complete Studio authoring coverage.",
    "Charts cover token records; changes to components and other catalogs appear only in the change list.",
  ];
  if (root.foundationVersion !== reference.source.version)
    limitations.push(
      `Manifest pin ${String(root.foundationVersion)} differs from reference ${reference.source.version}.`,
    );
  if (
    reference.inventoryStatus !== "complete" ||
    reference.errors.length ||
    reference.valueResolution?.error
  )
    limitations.push(
      "Reference inventory is incomplete; chart totals are unavailable.",
    );
  return {
    freshness: "current",
    source: {
      path: STUDIO_MANIFEST_PATH,
      origin,
      hash,
      ...(typeof root.foundationVersion === "string" && {
        foundationVersion: root.foundationVersion,
      }),
      reference: reference.source,
      engine,
    },
    entries,
    entryCount: Array.isArray(root.overrides) ? root.overrides.length : 0,
    changes,
    resolvedIds,
    diagnostics: platform.diagnostics,
    limitations,
    ...(platform.error && { error: platform.error }),
    records: tokens,
    assessable:
      Boolean(diff) &&
      !platform.error &&
      reference.inventoryStatus === "complete" &&
      !reference.errors.length &&
      !reference.valueResolution?.error,
  };
}

/** Reference token records, which the stored report leaves out. */
export function referenceTokenRecords(reference: AnalysisInput) {
  return reference.records.filter((row) => row.category === "tokens");
}

export function withReferenceRecords(
  result: ManifestComparisonResult,
  reference: AnalysisInput | undefined,
): ManifestComparisonResult {
  return reference
    ? { ...result, records: referenceTokenRecords(reference) }
    : result;
}

export function manifestWithFreshness(
  result: ManifestComparisonResult,
  stale: boolean,
): ManifestComparisonResult {
  if (!stale || result.freshness === "stale") return result;
  return {
    ...result,
    freshness: "stale",
    assessable: false,
    limitations: [
      ...result.limitations,
      "Last-good reference evidence; current totals are unavailable.",
    ],
  };
}

export function manifestMarkdown(result: ManifestComparisonResult) {
  return [
    "# Studio manifest comparison",
    "",
    `Source: ${result.source.path} (${result.source.origin})`,
    `Freshness: ${result.freshness}`,
    `Manifest SHA-256: ${result.source.hash}`,
    `Foundation pin: ${result.source.foundationVersion ?? "Unavailable"}`,
    `Reference: ${result.source.reference.version}, ${result.source.reference.revision}, ${result.source.reference.hash}; dirty: ${String(result.source.reference.dirty)}`,
    "",
    ...result.limitations.map((message) => `- ${message}`),
    ...(result.error ? ["", `Error: ${result.error}`] : []),
    "",
    "## Evidence",
    "",
    "```json",
    JSON.stringify(result, null, 2),
    "```",
  ].join("\n");
}
