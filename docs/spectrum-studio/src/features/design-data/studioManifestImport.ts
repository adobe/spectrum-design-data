// Copyright 2026 Adobe. All rights reserved.
import type { ModeSet } from "../modes/model";
import type { BrowserTokenEdits, TokenValue } from "../tokens/browserEditTypes";
import { tokenIdentity } from "../tokens/canonicalIdentity";
import {
  canonicalTokenModeKey,
  contextTokenModeKey,
  tokenModePairs,
} from "../tokens/colorResolution";
import {
  normalizedOpacity,
  type ColorOpacityConcept,
} from "./colorOpacityAssessment";
import { exportValue, type StudioManifest } from "./studioManifest";

/**
 * Reads `platforms/studio/manifest.json` back into Studio. The manifest is the
 * source of truth, so a value someone changed in it (for example in a pull
 * request review) becomes a hand edit in Studio. Studio then shows it as a
 * manual value, or as a manual override when a formula made the original.
 * Values that equal Studio's own output change nothing.
 */

export interface OpacityLevelRows {
  id: string;
  rows: Readonly<Record<string, string>>;
}

export interface ManifestImportResult {
  edits: BrowserTokenEdits;
  /** Targets whose manifest value is now a Studio hand edit. */
  imported: string[];
  /** Targets whose manifest value equals the formula, so the hand edit was removed. */
  cleared: string[];
  /** Targets that match no Studio token row. */
  unmatched: string[];
  /** Targets of a type Studio cannot import yet. */
  unsupported: string[];
}

type Row = ColorOpacityConcept["rows"][number];

const asTokenValue = (value: unknown): TokenValue | undefined =>
  typeof value === "string" || typeof value === "number" ? value : undefined;

const safeExport = (
  type: ColorOpacityConcept["type"],
  value: unknown,
  basis: unknown,
) => {
  try {
    return exportValue(type, value, basis);
  } catch {
    return undefined;
  }
};

export function importManifestEdits({
  manifest,
  concepts,
  edits,
  modeSets,
  opacityLevels,
}: {
  manifest: Pick<StudioManifest, "overrides">;
  concepts: readonly ColorOpacityConcept[];
  edits: BrowserTokenEdits;
  modeSets: readonly ModeSet[];
  opacityLevels: readonly OpacityLevelRows[];
}): ManifestImportResult {
  const rows = new Map<string, { row: Row; concept: ColorOpacityConcept }>();
  for (const concept of concepts)
    for (const row of concept.rows)
      if (row.app?.identity && !rows.has(row.app.identity))
        rows.set(row.app.identity, { row, concept });
  // Unlinked Studio rows are exported on design-data's uuid instead.
  for (const concept of concepts)
    for (const row of concept.rows)
      if (
        row.app &&
        row.reference?.identity &&
        !rows.has(row.reference.identity)
      )
        rows.set(row.reference.identity, { row, concept });
  const next: BrowserTokenEdits = structuredClone(edits);
  const result: ManifestImportResult = {
    edits: next,
    imported: [],
    cleared: [],
    unmatched: [],
    unsupported: [],
  };
  for (const entry of manifest.overrides) {
    const found = rows.get(entry.target);
    if (!found?.row.app) {
      result.unmatched.push(entry.target);
      continue;
    }
    const { row, concept } = found;
    const app = row.app!;
    if (concept.type !== "color" && concept.type !== "opacity") {
      result.unsupported.push(entry.target);
      continue;
    }
    const basis =
      entry.basis && "value" in entry.basis ? entry.basis.value : undefined;
    const exported = (value: unknown) => safeExport(concept.type, value, basis);
    const manifestValue = exported(entry.value);
    if (manifestValue === undefined) {
      result.unsupported.push(entry.target);
      continue;
    }
    if (manifestValue === exported(row.appValue)) continue;
    const sourceId = app.browserTokenId ?? app.conceptId;
    const modeKeys =
      concept.type === "opacity"
        ? Object.entries(
            opacityLevels.find((level) => level.id === sourceId)?.rows ?? {},
          )
            .filter(([, uuid]) => uuid === entry.target)
            .map(([key]) => key)
            .slice(0, 1)
        : colorRowModeKeys(
            modeSets,
            tokenIdentity(next, sourceId ?? "")?.rows ?? {},
            entry.target,
            app.context ?? {},
          );
    if (!sourceId || !modeKeys.length) {
      result.unmatched.push(entry.target);
      continue;
    }
    const editId = tokenIdentity(next, sourceId)?.conceptId ?? sourceId;
    const edit = (next[editId] ??= { values: {} });
    const generated = app.overrides?.generatedValue ?? row.appValue;
    if (manifestValue === exported(generated)) {
      for (const modeKey of modeKeys) delete edit.values[modeKey];
      result.cleared.push(entry.target);
      continue;
    }
    const value =
      concept.type === "opacity"
        ? normalizedOpacity(manifestValue)
        : String(manifestValue);
    const generatedBaseline = asTokenValue(
      concept.type === "opacity" ? normalizedOpacity(generated) : generated,
    );
    if (value === undefined || generatedBaseline === undefined) {
      result.unsupported.push(entry.target);
      continue;
    }
    for (const modeKey of modeKeys)
      edit.values[modeKey] = {
        value,
        baseline: edit.values[modeKey]?.baseline ?? generatedBaseline,
      };
    result.imported.push(entry.target);
  }
  return result;
}

/**
 * Every full mode key a color row covers. A design-data row names only the
 * mode sets its token varies by (its identity row key), so the value applies
 * in every mode of the other sets. Studio looks hand edits up by full key.
 */
function colorRowModeKeys(
  modeSets: readonly ModeSet[],
  identityRows: Readonly<Record<string, string>>,
  target: string,
  context: Readonly<Record<string, unknown>>,
): string[] {
  const owned = Object.entries(identityRows).find(
    ([, uuid]) => uuid === target,
  )?.[0];
  const fixed = new Map<string, string>(
    owned
      ? tokenModePairs(owned)
      : tokenModePairs(contextTokenModeKey(modeSets, context)),
  );
  let selections: Record<string, string>[] = [{}];
  for (const modeSet of modeSets) {
    const modes = fixed.has(modeSet.id)
      ? [fixed.get(modeSet.id)!]
      : modeSet.modes.map((mode) => mode.id);
    if (!modes.length) continue;
    selections = selections.flatMap((selection) =>
      modes.map((mode) => ({ ...selection, [modeSet.id]: mode })),
    );
  }
  return selections.map(canonicalTokenModeKey);
}
