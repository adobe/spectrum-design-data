// Copyright 2026 Adobe. All rights reserved.
import { concreteColor } from "../color-system/data-vis/colors";
import {
  normalizedOpacity,
  type ColorOpacityConcept,
} from "./colorOpacityAssessment";

/**
 * Builds Studio's platform manifest (`platforms/studio/manifest.json`).
 * The manifest is the source of truth for every value Studio holds that
 * differs from design-data, whether a formula generated it or a person typed
 * it. Each entry's reason says which. Near-misses are exported too and listed
 * in the report so reviewers can see them. This first slice covers color and
 * opacity value overrides on tokens that already share design-data's IDs.
 */

/** Studio concept ID -> why Studio deliberately differs from design-data. */
export interface IntentionalDivergence {
  schemaVersion: 1;
  concepts: Record<string, { reason: string }>;
}

/** Reverse-DNS key for Studio's labels in a record's `$extensions`. */
export const STUDIO_EXTENSION_KEY = "com.adobe.spectrum-studio";

/**
 * Studio's label on an override: where the value came from, the formula
 * family that made it and, for a hand edit, the value the formula gives.
 * design-data never reads it.
 */
export interface StudioOverrideExtension {
  source: Provenance;
  recipe: string;
  generatedValue?: string | number;
}

export interface ManifestOverride {
  target: string;
  value: string | number;
  reason: string;
  basis: { value: unknown };
  $extensions?: { [STUDIO_EXTENSION_KEY]: StudioOverrideExtension };
}

export interface StudioManifest {
  specVersion: "1.0.0-draft";
  platform: "studio";
  foundationVersion: string;
  platformVersion: string;
  overrides: ManifestOverride[];
}

export type WithheldReason =
  | "not-linked"
  | "alias-in-design-data"
  | "unassessable";

export interface WithheldRow {
  conceptId?: string;
  label: string;
  context: Record<string, string>;
  reason: WithheldReason;
  verdict: string;
}

export type OverrideSource = "generated" | "manual" | "intentional";

/**
 * Where a Studio value comes from: a formula as generated, a person's edit
 * on top of a formula value, or a person's value with no formula behind it.
 */
export type Provenance = "formula" | "manual-override" | "manual";

export function classifyProvenance(
  hasFormula: boolean,
  handEdited: boolean,
): Provenance {
  if (!hasFormula) return "manual";
  return handEdited ? "manual-override" : "formula";
}

export interface StudioManifestReport {
  manifest: StudioManifest;
  /** Differing rows that cannot be written as an override yet. */
  withheld: WithheldRow[];
  /** Exported overrides by where the value came from. */
  exported: Record<OverrideSource, number>;
  /** Every Studio color and opacity row (exported or not) by provenance. */
  provenance: Record<Provenance, number>;
  /** Exported overrides within design-data's tolerance (target IDs). */
  nearMisses: string[];
  /** Intentional concepts that matched no exportable row. */
  unusedIntentional: string[];
}

export const STUDIO_PLATFORM_VERSION = "Spectrum Studio export";

const handEdited = (row: ColorOpacityConcept["rows"][number]) =>
  row.app?.overrides?.generatedValue !== undefined;

const channel = (value: number) =>
  Math.round(Math.min(1, Math.max(0, value)) * 255);

/** Writes a color the way design-data does: `rgb(r, g, b)` or `rgba(r, g, b, a)`. */
export function designDataColor(value: string): string {
  const color = concreteColor(value).to("srgb");
  const [r, g, b] = color.coords.map((coord) => channel(Number(coord)));
  const alpha = Math.round(Number(color.alpha) * 1000) / 1000;
  return alpha >= 1
    ? `rgb(${r}, ${g}, ${b})`
    : `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function exportValue(
  type: ColorOpacityConcept["type"],
  value: unknown,
  basis: unknown,
): string | number | undefined {
  if (type === "color")
    return typeof value === "string" ? designDataColor(value) : undefined;
  if (type === "opacity") return designDataOpacity(value);
  if (typeof value === "number") return value;
  if (typeof value === "string" && typeof basis === "number") {
    const number = Number(value);
    return Number.isFinite(number) ? number : undefined;
  }
  return typeof value === "string" ? value : undefined;
}

/**
 * Writes an opacity the way design-data does: a string such as "0.4".
 * Studio computes with numbers; `normalizedOpacity` is the matching reader.
 */
export function designDataOpacity(value: unknown): string | undefined {
  const number = normalizedOpacity(value);
  return number === undefined ? undefined : String(number);
}

const sameValue = (
  type: ColorOpacityConcept["type"],
  value: string | number,
  basis: unknown,
) => {
  if (type === "opacity") return value === designDataOpacity(basis);
  if (type !== "color" || typeof basis !== "string") return value === basis;
  try {
    return value === designDataColor(basis);
  } catch {
    return false;
  }
};

export function buildStudioManifest(
  concepts: readonly ColorOpacityConcept[],
  intentional: IntentionalDivergence,
  foundationVersion: string,
): StudioManifestReport {
  const overrides = new Map<string, ManifestOverride>();
  const sources = new Map<string, OverrideSource>();
  const nearMisses = new Set<string>();
  const withheld: WithheldRow[] = [];
  const used = new Set<string>();
  const provenance: Record<Provenance, number> = {
    formula: 0,
    "manual-override": 0,
    manual: 0,
  };
  for (const concept of concepts)
    for (const row of concept.rows) {
      // Color and opacity rows all come from Studio's color formulas.
      if (row.app) provenance[classifyProvenance(true, handEdited(row))] += 1;
      if (row.verdict === "pass") continue;
      const conceptId = row.app?.conceptId;
      const edited = handEdited(row);
      const intent = conceptId ? intentional.concepts[conceptId] : undefined;
      const hold = (reason: WithheldReason) =>
        withheld.push({
          ...(conceptId ? { conceptId } : {}),
          label: concept.label,
          context: row.context,
          reason,
          verdict: row.verdict,
        });
      if (!row.app) continue;
      if (conceptId && intent) used.add(conceptId);
      const target = row.reference.identity;
      if (!target || row.app?.identity !== target) {
        hold("not-linked");
        continue;
      }
      if (row.reference.reference !== undefined) {
        hold("alias-in-design-data");
        continue;
      }
      const basis = row.reference.value;
      let value: string | number | undefined;
      try {
        value = exportValue(concept.type, row.appValue, basis);
      } catch {
        value = undefined;
      }
      if (value === undefined) {
        hold("unassessable");
        continue;
      }
      if (sameValue(concept.type, value, basis)) continue;
      const source: OverrideSource = edited
        ? "manual"
        : intent
          ? "intentional"
          : "generated";
      let generatedValue: string | number | undefined;
      if (edited)
        try {
          generatedValue = exportValue(
            concept.type,
            row.app.overrides?.generatedValue,
            basis,
          );
        } catch {
          generatedValue = undefined;
        }
      const label: StudioOverrideExtension = {
        // Color and opacity rows all come from Studio's color formulas.
        source: classifyProvenance(true, edited),
        recipe: concept.family ?? concept.label,
        ...(generatedValue !== undefined ? { generatedValue } : {}),
      };
      overrides.set(target, {
        target,
        value,
        reason:
          source === "manual"
            ? `Edited by hand in Spectrum Studio (${concept.label}).`
            : source === "intentional"
              ? intent!.reason
              : `Generated by a Spectrum Studio formula (${concept.family ?? concept.label}).`,
        basis: { value: basis },
        $extensions: { [STUDIO_EXTENSION_KEY]: label },
      });
      sources.set(target, source);
      if (row.verdict === "acceptable") nearMisses.add(target);
      else nearMisses.delete(target);
    }
  const exported: Record<OverrideSource, number> = {
    generated: 0,
    manual: 0,
    intentional: 0,
  };
  for (const source of sources.values()) exported[source] += 1;
  const byText = (a: string, b: string) => a.localeCompare(b, "en");
  return {
    manifest: {
      specVersion: "1.0.0-draft",
      platform: "studio",
      foundationVersion,
      platformVersion: STUDIO_PLATFORM_VERSION,
      overrides: [...overrides.values()].sort((a, b) =>
        byText(a.target, b.target),
      ),
    },
    withheld: withheld.sort(
      (a, b) =>
        byText(a.label, b.label) ||
        byText(JSON.stringify(a.context), JSON.stringify(b.context)),
    ),
    exported,
    provenance,
    nearMisses: [...nearMisses].sort(byText),
    unusedIntentional: Object.keys(intentional.concepts)
      .filter((id) => !used.has(id))
      .sort(byText),
  };
}

export function parseIntentionalDivergence(
  value: unknown,
): IntentionalDivergence {
  const record = value as Partial<IntentionalDivergence> | null;
  if (
    !record ||
    record.schemaVersion !== 1 ||
    typeof record.concepts !== "object" ||
    record.concepts === null
  )
    throw new Error(
      "Intentional divergence must be { schemaVersion: 1, concepts: {} }.",
    );
  for (const [id, entry] of Object.entries(record.concepts))
    if (typeof entry?.reason !== "string" || !entry.reason.trim())
      throw new Error(`Intentional divergence ${id} needs a reason.`);
  return record as IntentionalDivergence;
}

/** Stable JSON text, so exporting twice gives identical bytes. */
export function manifestText(manifest: StudioManifest): string {
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

/**
 * Reads `design-data validate-manifest --format json` output. Errors make the
 * manifest invalid; warnings and notes are reported but do not fail it.
 */
export function readManifestValidation(output: string): {
  valid: boolean;
  errors: string[];
  warnings: string[];
  infos: string[];
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(output);
  } catch {
    return {
      valid: false,
      errors: [`Unreadable validate-manifest output: ${output.trim()}`],
      warnings: [],
      infos: [],
    };
  }
  const record =
    parsed && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : {};
  const strings = (value: unknown) =>
    Array.isArray(value)
      ? value.filter((item): item is string => typeof item === "string")
      : [];
  const valid = record.valid === true;
  return {
    valid,
    errors:
      typeof record.error === "string"
        ? record.error.split("\n").filter(Boolean)
        : valid
          ? []
          : ["validate-manifest reported the manifest as invalid."],
    warnings: [
      ...(typeof record.warning === "string" ? [record.warning] : []),
      ...strings(record.warnings),
    ],
    infos: strings(record.infos),
  };
}
