// Copyright 2026 Adobe. All rights reserved.
import { SIZE_TERM_IDS } from "../taxonomy/variantVocabulary";
import { leafElements } from "../structures/children";
import { structureSlot, type Structure } from "../structures/model";
import type { ModeSet } from "./model";

/** A product preset: a default component size plus mode defaults and support. */
export interface Preset {
  id: string;
  name: string;
  description?: string;
  /** T-shirt size term id; Medium is the system baseline. */
  sizeTermId: string;
  /** Default mode per mode set id. Missing entries use the set's default. */
  defaultModeIds: Record<string, string>;
  /** Supported mode ids per mode set id. Missing entries support every mode. */
  supportedModeIds: Record<string, string[]>;
  excludedModeSetIds: string[];
}
export interface PresetsDocument {
  schemaVersion: 1;
  /** Structure whose t-shirt rows define the size steps. */
  sizeReferenceStructureId?: string;
  presets: Preset[];
}
export const PRESETS_SCHEMA_VERSION = 1;
export const DEFAULT_PRESET_ID = "spectrum-default";
export const DEFAULT_PRESET: Preset = {
  id: DEFAULT_PRESET_ID,
  name: "DVA",
  sizeTermId: SIZE_TERM_IDS.s,
  defaultModeIds: {
    "mode-set-color-scheme": "mode-dark",
    "mode-set-contrast": "mode-contrast-regular",
    "mode-set-text-scaling": "mode-text-scaling-default",
  },
  supportedModeIds: {
    "mode-set-color-scheme": ["mode-light", "mode-dark"],
    "mode-set-contrast": ["mode-contrast-regular", "mode-contrast-high"],
    "mode-set-text-scaling": [
      "mode-text-scaling-default",
      "mode-text-scaling-larger",
      "mode-text-scaling-largest",
    ],
  },
  excludedModeSetIds: ["mode-set-platform-scale"],
};
export const PRESETS_DEFAULTS: PresetsDocument = {
  schemaVersion: PRESETS_SCHEMA_VERSION,
  presets: [DEFAULT_PRESET],
};

const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const strings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

export function isPreset(value: unknown): value is Preset {
  return (
    record(value) &&
    typeof value.id === "string" &&
    !!value.id &&
    typeof value.name === "string" &&
    (value.description === undefined ||
      typeof value.description === "string") &&
    typeof value.sizeTermId === "string" &&
    record(value.defaultModeIds) &&
    Object.values(value.defaultModeIds).every((id) => typeof id === "string") &&
    record(value.supportedModeIds) &&
    Object.values(value.supportedModeIds).every(strings) &&
    strings(value.excludedModeSetIds)
  );
}
export function isPresetsDocument(value: unknown): value is PresetsDocument {
  return (
    record(value) &&
    value.schemaVersion === PRESETS_SCHEMA_VERSION &&
    (value.sizeReferenceStructureId === undefined ||
      typeof value.sizeReferenceStructureId === "string") &&
    Array.isArray(value.presets) &&
    value.presets.every(isPreset) &&
    new Set(value.presets.map((preset) => preset.id)).size ===
      value.presets.length
  );
}

export function supportedModes(preset: Preset, modeSet: ModeSet) {
  if (preset.excludedModeSetIds.includes(modeSet.id)) return [];
  const ids = preset.supportedModeIds[modeSet.id];
  return ids
    ? modeSet.modes.filter((mode) => ids.includes(mode.id))
    : modeSet.modes;
}
export function isModeSupported(
  preset: Preset | undefined,
  modeSet: ModeSet,
  modeId: string,
) {
  if (!preset) return true;
  if (preset.excludedModeSetIds.includes(modeSet.id))
    return modeId === modeSet.defaultModeId;
  return supportedModes(preset, modeSet).some((mode) => mode.id === modeId);
}
/** The preset's default mode for a set, falling back to a supported mode. */
export function presetDefaultModeId(preset: Preset, modeSet: ModeSet) {
  if (preset.excludedModeSetIds.includes(modeSet.id))
    return modeSet.defaultModeId;
  const supported = supportedModes(preset, modeSet);
  const wanted = preset.defaultModeIds[modeSet.id] ?? modeSet.defaultModeId;
  return (
    supported.find((mode) => mode.id === wanted)?.id ??
    supported[0]?.id ??
    modeSet.defaultModeId
  );
}
/** Mode selection keyed by mode set key, as the preview stores it. */
export function presetModeSelection(
  preset: Preset,
  modeSets: readonly ModeSet[],
): Record<string, string> {
  return Object.fromEntries(
    modeSets.map((set) => [set.key, presetDefaultModeId(preset, set)]),
  );
}

/** Plain-English notes for references that no longer resolve. Never throws. */
export function presetDiagnostics(
  document: PresetsDocument,
  modeSets: readonly ModeSet[],
  sizeTermIds: readonly string[],
): string[] {
  const sets = new Map(modeSets.map((set) => [set.id, set]));
  const out: string[] = [];
  for (const preset of document.presets) {
    if (!sizeTermIds.includes(preset.sizeTermId))
      out.push(`${preset.name}: its component size is not available.`);
    for (const [setId, modeId] of Object.entries(preset.defaultModeIds)) {
      const set = sets.get(setId);
      if (!set) out.push(`${preset.name}: a mode set no longer exists.`);
      else if (!set.modes.some((mode) => mode.id === modeId))
        out.push(`${preset.name}: the default ${set.name} mode is missing.`);
      else if (!isModeSupported(preset, set, modeId))
        out.push(
          `${preset.name}: the default ${set.name} mode is not supported.`,
        );
    }
    for (const set of modeSets)
      if (
        !preset.excludedModeSetIds.includes(set.id) &&
        supportedModes(preset, set).length === 0
      )
        out.push(`${preset.name}: ${set.name} has no supported modes.`);
  }
  return out;
}

export interface SizeStep {
  termId: string;
  label: string;
  minHeight?: number;
  fontSize?: number;
}
/** The fields of a generated t-shirt row that size steps read. */
export interface SizeStepRow {
  structureId: string;
  kind: string;
  context: Record<string, string>;
  bindingIds: string[];
  mapping: { termId: string };
  target: { value: unknown };
}
const numeric = (value: unknown) => {
  const parsed = typeof value === "number" ? value : parseFloat(String(value));
  return Number.isFinite(parsed) ? parsed : undefined;
};
/**
 * Reads min height from generated rows and font size per t-shirt size.
 * Font sizes come from the shared element resolver (`fontSizes`, keyed by
 * term id) because element typography is not generated for every structure.
 * Only the requested `sizes` are returned, in their order.
 */
export function sizeSteps(
  structure: Structure | undefined,
  rows: readonly SizeStepRow[],
  sizes: readonly { id: string; label: string }[],
  fontSizes: Readonly<Record<string, number | undefined>> = {},
): SizeStep[] {
  if (!structure) return [];
  const minHeightIds = new Set(
    structure.properties
      .filter((binding) => structureSlot(binding) === "minHeight")
      .map((binding) => binding.id),
  );
  const fontIds = new Set(
    leafElements(structure).flatMap((element) =>
      element.bindings
        .filter((binding) => binding.slot === "fontSize")
        .map((binding) => binding.id),
    ),
  );
  const steps = new Map<string, SizeStep>(
    sizes.map((size) => [size.id, { termId: size.id, label: size.label }]),
  );
  for (const row of rows) {
    const step = steps.get(row.mapping.termId);
    if (
      !step ||
      row.structureId !== structure.conceptId ||
      row.kind !== "baseline" ||
      Object.keys(row.context).length
    )
      continue;
    const value = numeric(row.target.value);
    if (row.bindingIds.some((id) => minHeightIds.has(id)))
      step.minHeight ??= value;
    if (row.bindingIds.some((id) => fontIds.has(id))) step.fontSize ??= value;
  }
  for (const step of steps.values()) step.fontSize ??= fontSizes[step.termId];
  return [...steps.values()].filter(
    (step) => step.minHeight !== undefined || step.fontSize !== undefined,
  );
}

/** The parts of a resolved composition that the font size lookup reads. */
export interface FontSizeComposition {
  children: readonly (
    | { composition: FontSizeComposition }
    | {
        targets: readonly {
          binding: { slot: string };
          reference: { value?: unknown };
        }[];
      }
  )[];
}
/** First bound text font size in a composition, including nested structures. */
export function compositionFontSize(
  composition: FontSizeComposition,
): number | undefined {
  for (const child of composition.children) {
    const value =
      "composition" in child
        ? compositionFontSize(child.composition)
        : child.targets.find((target) => target.binding.slot === "fontSize")
            ?.reference.value;
    if (typeof value === "number" && Number.isFinite(value)) return value;
  }
  return undefined;
}

export interface PresetSizing {
  componentSize: number;
  textSize: number;
}
export const NEUTRAL_SIZING: PresetSizing = { componentSize: 1, textSize: 1 };
/** Ratios of a size step to Medium. Missing values fall back to 1. */
export function presetSizing(
  steps: readonly SizeStep[],
  sizeTermId: string,
): { sizing: PresetSizing; diagnostics: string[] } {
  if (sizeTermId === SIZE_TERM_IDS.m)
    return { sizing: NEUTRAL_SIZING, diagnostics: [] };
  const base = steps.find((step) => step.termId === SIZE_TERM_IDS.m);
  const step = steps.find((candidate) => candidate.termId === sizeTermId);
  const diagnostics: string[] = [];
  const ratio = (key: "minHeight" | "fontSize", label: string) => {
    const from = base?.[key],
      to = step?.[key];
    if (!from || to === undefined) {
      diagnostics.push(
        `No ${label} was found for this size, so Medium is used.`,
      );
      return 1;
    }
    return to / from;
  };
  return {
    sizing: {
      componentSize: ratio("minHeight", "minimum height"),
      textSize: ratio("fontSize", "font size"),
    },
    diagnostics,
  };
}
