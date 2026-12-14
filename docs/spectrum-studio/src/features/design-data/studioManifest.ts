// Copyright 2026 Adobe. All rights reserved.
import { concreteColor } from "../color-system/data-vis/colors";
import {
  normalizedOpacity,
  type ColorOpacityConcept,
} from "./colorOpacityAssessment";

/**
 * Builds Studio's platform manifest (`platforms/studio/manifest.json`).
 * The manifest records only intentional divergence from design-data, so a
 * generated value that merely misses design-data stays out and is reported.
 * A value is exported when the user edited it by hand, or when its Studio
 * concept is listed as intentional. This first slice covers color and
 * opacity value overrides on tokens that already share design-data's IDs.
 */

/** Studio concept ID -> why Studio deliberately differs from design-data. */
export interface IntentionalDivergence {
  schemaVersion: 1;
  concepts: Record<string, { reason: string }>;
}

export interface ManifestOverride {
  target: string;
  value: string | number;
  reason: string;
  basis: { value: unknown };
}

export interface StudioManifest {
  specVersion: "1.0.0-draft";
  platform: "studio";
  foundationVersion: string;
  platformVersion: string;
  overrides: ManifestOverride[];
}

export type WithheldReason =
  | "generated-difference"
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

export interface StudioManifestReport {
  manifest: StudioManifest;
  withheld: WithheldRow[];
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

function exportValue(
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
  const withheld: WithheldRow[] = [];
  const used = new Set<string>();
  for (const concept of concepts)
    for (const row of concept.rows) {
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
      if (!edited && !intent) {
        if (row.app) hold("generated-difference");
        continue;
      }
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
      overrides.set(target, {
        target,
        value,
        reason: edited
          ? `Edited by hand in Spectrum Studio (${concept.label}).`
          : intent!.reason,
        basis: { value: basis },
      });
    }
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
