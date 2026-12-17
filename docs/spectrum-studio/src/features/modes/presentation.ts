// Copyright 2026 Adobe. All rights reserved.
import type { FoundationDocuments, FoundationId } from "./parameters";
import {
  AUTHORING_CAPABILITY_OPTIONS,
  effectiveParameterValue,
  formatParameterValue,
  FOUNDATION_PARAMETERS,
  FOUNDATIONS,
} from "./parameters";
import type { Mode, ModeSet } from "./model";
import { paletteColorCss, paletteColorHex } from "../color-system/paletteValue";
import {
  DEFAULT_COLOR_OUTPUT,
  outputGamut,
  type ColorOutputSettings,
} from "../color-system/outputSettings";
import {
  NEUTRAL_ADJUSTMENT_VALUES,
  normalizedAdjustment,
} from "../color-system/scaleAdjustment";

export function modeSetFoundationSelection(
  modeSet: ModeSet | undefined,
  attachedFoundations: readonly FoundationId[],
  pendingFoundation?: FoundationId | null,
): FoundationId[] {
  const capabilityFoundations = (modeSet?.authoringCapabilities ?? [])
    .map(
      (capability) =>
        AUTHORING_CAPABILITY_OPTIONS.find((option) => option.id === capability)
          ?.foundation,
    )
    .filter((foundation): foundation is FoundationId => !!foundation);
  return [
    ...new Set([
      ...attachedFoundations,
      ...(pendingFoundation ? [pendingFoundation] : []),
      ...capabilityFoundations,
    ]),
  ];
}

export interface ModeSetDraftState {
  modeSet: ModeSet | null | undefined;
  foundations: readonly FoundationId[];
  adaptiveParameterIds: readonly string[];
  polarityCompensation: number;
}

export function modeSetDraftHasChanges(
  original: ModeSetDraftState,
  current: ModeSetDraftState,
): boolean {
  if (!original.modeSet) return true;
  const normalize = (state: ModeSetDraftState) =>
    JSON.stringify([
      state.modeSet,
      [...state.foundations].sort(),
      [...state.adaptiveParameterIds].sort(),
      state.polarityCompensation,
    ]);
  return normalize(original) !== normalize(current);
}

export function modeSetPreviewFoundation(
  modeSet: ModeSet,
  attachedFoundations: readonly FoundationId[] = [],
): FoundationId | undefined {
  const capabilities = modeSet.authoringCapabilities ?? [];
  const foundations = new Set([
    ...AUTHORING_CAPABILITY_OPTIONS.filter((option) =>
      capabilities.includes(option.id),
    ).map((option) => option.foundation),
    ...attachedFoundations,
  ]);
  return (["color", "typography", "elevation"] as const).find((foundation) =>
    foundations.has(foundation),
  );
}

export function previewContrastIndices(length: number) {
  if (length < 3) return [];
  const middle = Math.floor(length / 2);
  const start = Math.min(length - 3, Math.max(0, middle - 1));
  return [start, start + 1, start + 2];
}

export function typographyPreviewPositions(positions: readonly number[]) {
  const available = new Set(positions);
  return [-1, 0, 1].filter((position) => available.has(position));
}

export function modeAdjustmentRows(
  mode: Mode,
  modeSet: ModeSet,
  output?: ColorOutputSettings,
) {
  const stored = mode.foundations.color?.scaleAdjustment;
  const adjustment = stored?.enabled === false ? undefined : stored;
  const adjustments = modeSet.modes.map((candidate) => {
    const value = candidate.foundations.color?.scaleAdjustment;
    return value?.enabled === false ? undefined : value;
  });
  if (new Set(adjustments.map((value) => JSON.stringify(value))).size < 2)
    return [];
  if (adjustment?.method === "absolute")
    return [
      {
        id: "color",
        label: "Color",
        value: paletteColorCss(adjustment.color, output ?? "srgb"),
      },
    ];
  const channels = ["hue", "chroma"] as const;
  const different = new Set(
    channels.filter((channel) => {
      const values = adjustments.map((value) =>
        value?.method === "relative" ? (value[channel] ?? null) : null,
      );
      return new Set(values.map((value) => JSON.stringify(value))).size > 1;
    }),
  );
  const rows: { id: string; label: string; value: string }[] = [];
  if (different.has("hue"))
    rows.push({
      id: "hue",
      label: "Hue",
      value: adjustment?.hue
        ? `${adjustment.hue > 0 ? "+" : ""}${adjustment.hue}°`
        : "0°",
    });
  if (different.has("chroma"))
    rows.push({
      id: "chroma",
      label: "Saturation",
      value:
        adjustment?.chroma !== undefined ? `${adjustment.chroma}%` : "100%",
    });
  return rows;
}

export interface ModeChangeRow {
  id: string;
  label: string;
  value: string;
  foundation: FoundationId;
}

/** Parameters this set controls whose values differ between its modes. */
function differingParameters(
  modeSet: ModeSet,
  documents: FoundationDocuments,
  owners: Record<string, string | undefined>,
) {
  return FOUNDATION_PARAMETERS.filter((parameter) => {
    if (owners[parameter.id] !== modeSet.id) return false;
    const values = modeSet.modes.map((mode) =>
      formatParameterValue(
        parameter,
        effectiveParameterValue(mode, parameter.id, documents),
        documents,
      ),
    );
    return new Set(values).size > 1;
  });
}

/** What a mode changes, as label and value rows, in parameter order. */
export function modeChangeRows(
  modeSet: ModeSet,
  mode: Mode,
  documents: FoundationDocuments,
  owners: Record<string, string | undefined>,
): ModeChangeRow[] {
  const parameters = differingParameters(modeSet, documents, owners)
    .map((parameter) => ({
      id: parameter.id,
      label: parameter.label,
      value: formatParameterValue(
        parameter,
        effectiveParameterValue(mode, parameter.id, documents),
        documents,
      ),
      foundation: parameter.foundation,
    }))
    .filter((row) => row.value !== "");
  const adjustments = modeAdjustmentRows(
    mode,
    modeSet,
    documents.color?.settings.colorOutput,
  ).map((row) => ({ ...row, foundation: "color" as const }));
  return [...parameters, ...adjustments];
}

/** One documented change: a plain sentence, with an optional color swatch or list. */
export interface ModeChange {
  id: string;
  foundation: FoundationId;
  text: string;
  swatch?: string;
  items?: string[];
}

interface ModeFact extends Omit<ModeChange, "text"> {
  /** Compared between modes to decide whether this fact is a change. */
  key: string;
  text: (isDefault: boolean) => string;
}

const DOCS_NOUNS: Readonly<Record<string, string>> = {
  "color.backgroundScaleId": "background color scale",
  "elevation.depth": "shadow depth",
};

const capitalize = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);
const ratioText = (value: number) => `${Number(value.toFixed(2))}:1`;

function adjustmentFact(mode: Mode, output: ColorOutputSettings): ModeFact {
  const stored = mode.foundations.color?.scaleAdjustment;
  const adjustment =
    stored && stored.enabled !== false
      ? normalizedAdjustment(stored)
      : undefined;
  if (adjustment?.method === "absolute") {
    const color = paletteColorCss(adjustment.color, output);
    return {
      id: "color.scaleAdjustment.absolute",
      key: color,
      foundation: "color",
      swatch: paletteColorHex(adjustment.color, outputGamut(output)),
      text: () =>
        `Builds every color scale from one color, ${color}, instead of each scale's own colors.`,
    };
  }
  const hue = adjustment?.hue ?? NEUTRAL_ADJUSTMENT_VALUES.hue;
  const chroma = adjustment?.chroma ?? NEUTRAL_ADJUSTMENT_VALUES.chroma;
  const parts = [
    hue !== NEUTRAL_ADJUSTMENT_VALUES.hue &&
      `shifts the hue of every color scale by ${hue > 0 ? "+" : ""}${hue}°`,
    chroma !== NEUTRAL_ADJUSTMENT_VALUES.chroma &&
      (hue !== NEUTRAL_ADJUSTMENT_VALUES.hue
        ? `sets its saturation to ${chroma}% of the original`
        : `sets the saturation of every color scale to ${chroma}% of the original`),
  ].filter((part): part is string => !!part);
  return {
    id: "color.scaleAdjustment.relative",
    key: `${hue}|${chroma}`,
    foundation: "color",
    text: () =>
      parts.length
        ? `${capitalize(parts.join(" and "))}.`
        : "Keeps each color scale's own hue and saturation.",
  };
}

function contrastOverrideItems(mode: Mode, documents: FoundationDocuments) {
  const color = mode.foundations.color;
  const scales = documents.color?.scales ?? [];
  const dataVisScales = documents.color?.dataVisScales ?? [];
  const scaleItems = Object.entries(color?.scaleContrasts ?? {}).flatMap(
    ([scaleId, steps]) => {
      const scale = scales.find((item) => item.id === scaleId);
      const named = scale?.customContrasts?.steps ?? documents.color?.contrasts;
      return Object.entries(steps).map(([stepId, value]) => {
        const index = named?.findIndex((step) => step.id === stepId) ?? -1;
        const step = named?.[index]?.scaleIndex ?? `step ${index + 1}`;
        return `${scale?.name ?? scaleId} ${step}: ${ratioText(value)}`;
      });
    },
  );
  const dataVisItems = Object.entries(color?.dataVisContrasts ?? {}).flatMap(
    ([scaleId, points]) => {
      const scale = dataVisScales.find((item) => item.id === scaleId);
      const ordered = scale && scale.kind !== "categorical" ? scale.points : [];
      return Object.entries(points).map(
        ([pointId, value]) =>
          `${scale?.name ?? scaleId} point ${
            ordered.findIndex((point) => point.id === pointId) + 1
          }: ${ratioText(value)}`,
      );
    },
  );
  return [...scaleItems, ...dataVisItems];
}

/** Everything a mode sets that the docs can describe, before comparing modes. */
function modeFacts(
  modeSet: ModeSet,
  mode: Mode,
  documents: FoundationDocuments,
  owners: Record<string, string | undefined>,
): ModeFact[] {
  const parameters = FOUNDATION_PARAMETERS.flatMap((parameter): ModeFact[] => {
    if (owners[parameter.id] !== modeSet.id) return [];
    const raw = effectiveParameterValue(mode, parameter.id, documents);
    const value = formatParameterValue(parameter, raw, documents);
    if (value === "") return [];
    const noun = DOCS_NOUNS[parameter.id] ?? parameter.label.toLowerCase();
    return [
      {
        id: parameter.id,
        key: value,
        foundation: parameter.foundation,
        ...(parameter.control === "shadowColor" && { swatch: value }),
        text: (isDefault) =>
          isDefault
            ? `${capitalize(noun)} is ${value}.`
            : `Sets ${noun} to ${value}.`,
      },
    ];
  });
  const items =
    owners["color.contrastMultiplier"] === modeSet.id
      ? contrastOverrideItems(mode, documents)
      : [];
  return [
    ...parameters,
    adjustmentFact(
      mode,
      documents.color?.settings.colorOutput ?? DEFAULT_COLOR_OUTPUT,
    ),
    ...(items.length
      ? [
          {
            id: "color.contrastOverrides",
            key: JSON.stringify(items),
            foundation: "color" as const,
            items,
            text: () => "Uses its own contrast ratios for these steps:",
          },
        ]
      : []),
  ];
}

/**
 * What a mode changes from the set's default mode, as plain sentences. The
 * default mode lists its starting values for whatever the other modes change.
 */
export function modeChanges(
  modeSet: ModeSet,
  mode: Mode,
  documents: FoundationDocuments,
  owners: Record<string, string | undefined>,
): ModeChange[] {
  const isDefault = mode.id === modeSet.defaultModeId;
  const keys = (candidate: Mode) =>
    new Map(
      modeFacts(modeSet, candidate, documents, owners).map((fact) => [
        fact.id,
        fact.key,
      ]),
    );
  const compared = isDefault
    ? modeSet.modes.filter((item) => item.id !== mode.id).map(keys)
    : [
        keys(
          modeSet.modes.find((item) => item.id === modeSet.defaultModeId) ?? {
            ...mode,
            foundations: {},
          },
        ),
      ];
  return modeFacts(modeSet, mode, documents, owners)
    .filter((fact) => compared.some((other) => other.get(fact.id) !== fact.key))
    .map((fact) => ({
      id: fact.id,
      foundation: fact.foundation,
      text: fact.text(isDefault),
      ...(fact.swatch && { swatch: fact.swatch }),
      ...(fact.items && { items: fact.items }),
    }));
}

export const listText = (items: readonly string[]) =>
  new Intl.ListFormat("en", { type: "conjunction" }).format(items);

/** The labels of the foundations a mode's changes belong to, in foundation order. */
export function changedFoundationLabels(
  rows: readonly Pick<ModeChange, "foundation">[],
) {
  const changed = new Set(rows.map((row) => row.foundation));
  return FOUNDATIONS.filter((foundation) => changed.has(foundation.id)).map(
    (foundation) => foundation.label,
  );
}

/**
 * The set's description, or a summary of what it controls when it has none:
 * "Changes Size (Component size) and Typography (Base text size)."
 */
export function modeSetSummary(modeSet: ModeSet): string {
  if (modeSet.description.trim()) return modeSet.description;
  const capabilities = AUTHORING_CAPABILITY_OPTIONS.filter((option) =>
    modeSet.authoringCapabilities?.includes(option.id),
  );
  const groups = FOUNDATIONS.map((foundation) => ({
    label: foundation.label,
    parameters: capabilities
      .filter((option) => option.foundation === foundation.id)
      .map((option) => option.label),
  })).filter((group) => group.parameters.length > 0);
  if (groups.length === 0) return "";
  return `Changes ${listText(
    groups.map((group) => `${group.label} (${group.parameters.join(", ")})`),
  )}.`;
}
