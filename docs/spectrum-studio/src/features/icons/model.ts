// Copyright 2026 Adobe. All rights reserved.
import type { DimensionScale } from "../scales/foundation";
import { isDimensionScale } from "../scales/dimensionScaleShape";
import { TYPOGRAPHY_SCALE_TYPE_ID } from "../scales/scaleType";
import type { TaxonomyNameReference } from "../taxonomy/naming";
import type { TypographyDocument } from "../typography/model";

/** 2: Registry-named scales take their display name from the Registry instead of storing a typed copy. */
export const ICONS_SCHEMA_VERSION = 2;
/** Workflow publishes the `workflow-icon-size-*` Icons tokens and sizes Typography's ramp icons. */
export const WORKFLOW_ICON_SCALE_ID = "workflow";

export const ICON_SIZE_SOURCES = [
  "follow-typography",
  "formula",
  "line-height",
] as const;
export type IconSizeSource = (typeof ICON_SIZE_SOURCES)[number];

/**
 * `name` is the display name: read from the Registry for scales with a `nameRef`, authored for
 * unregistered helper scales. `nameRef` is the Registry classification a scale publishes its
 * tokens under. Every scale with one publishes Icons tokens, whatever its source;
 * Icons is the only foundation that publishes icon sizes.
 * `componentSizeScaling` applies to Formula scales only.
 */
export interface IconScale extends DimensionScale {
  /** Follow Typography uses the shared Type scale and `base`; Formula uses any formula; Line height uses a Typography line height. */
  source: IconSizeSource;
  lineHeightId?: string;
}

export interface IconsDocument {
  schemaVersion: typeof ICONS_SCHEMA_VERSION;
  /** Every icon scale rounds with this rule, so it is set once in System settings. */
  roundingRuleId: string;
  minIconSize: number;
  maxIconSize: number;
  scales: IconScale[];
}

export interface GeneratedIconValue {
  scaleId: string;
  /** Position relative to the base: negative below it, 0 at the base. */
  index: number;
  /** Step name shared with Typography's type steps, such as 50, 100 and 200. */
  step: number;
  raw: number;
  value: number;
}

/** Workflow and Line height scales share Typography's steps. */
export function iconScaleFollowsTypeSteps(scale: IconScale) {
  return scale.id === WORKFLOW_ICON_SCALE_ID || scale.source === "line-height";
}

/** Registry-named scales other than Workflow publish Formula sizes, so their size source is fixed. */
export function iconScaleSourceIsFixed(
  scale: Pick<IconScale, "id" | "nameRef">,
) {
  return !!scale.nameRef && scale.id !== WORKFLOW_ICON_SCALE_ID;
}

/**
 * Line height and Follow Typography scales read Typography's type scale, so their sizes
 * change with text size as well as text zoom. Formula scales, Workflow included, do not.
 */
export function iconScaleReadsTypeScale(scale: Pick<IconScale, "source">) {
  return scale.source !== "formula";
}

/**
 * The text line height an icon of this scale is sized to at one type step, in
 * pixels, so icon-with-text previews set their label to the same line box.
 * Undefined when the scale isn't sized by a line height.
 */
export function iconTextLineHeight(
  scale: Pick<IconScale, "source" | "lineHeightId">,
  typeStep: { lineHeights: Record<string, { length: number }> },
) {
  if (scale.source !== "line-height" || !scale.lineHeightId) return undefined;
  const length = typeStep.lineHeights[scale.lineHeightId]?.length;
  return typeof length === "number" && Number.isFinite(length) && length > 0
    ? length
    : undefined;
}

export function iconScaleRange(
  scale: IconScale,
  typography: Pick<TypographyDocument, "smallSizes" | "largeSizes">,
) {
  return iconScaleFollowsTypeSteps(scale)
    ? { below: typography.smallSizes, above: typography.largeSizes }
    : { below: scale.below, above: scale.above };
}

const positive = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value > 0;

export function isIconSizeSource(value: unknown): value is IconSizeSource {
  return ICON_SIZE_SOURCES.includes(value as IconSizeSource);
}

const isNameReference = (value: unknown) =>
  !!value &&
  typeof value === "object" &&
  typeof (value as { categoryId?: unknown }).categoryId === "string" &&
  typeof (value as { termId?: unknown }).termId === "string";

export function isIconScale(value: unknown): value is IconScale {
  if (!isDimensionScale(value)) return false;
  const scale = value as Partial<IconScale>;
  return (
    scale.name!.trim().length > 0 &&
    (scale.nameRef === undefined || isNameReference(scale.nameRef)) &&
    (!scale.componentSizeScaling || scale.source === "formula") &&
    isIconSizeSource(scale.source) &&
    (scale.source !== "follow-typography" ||
      scale.scaleTypeId === TYPOGRAPHY_SCALE_TYPE_ID) &&
    (scale.source === "line-height"
      ? typeof scale.lineHeightId === "string" && scale.lineHeightId.length > 0
      : scale.lineHeightId === undefined)
  );
}

export function isIconsDocument(value: unknown): value is IconsDocument {
  if (!value || typeof value !== "object") return false;
  const document = value as Partial<IconsDocument>;
  return (
    document.schemaVersion === ICONS_SCHEMA_VERSION &&
    typeof document.roundingRuleId === "string" &&
    positive(document.minIconSize) &&
    positive(document.maxIconSize) &&
    document.minIconSize <= document.maxIconSize &&
    Array.isArray(document.scales) &&
    document.scales.every(isIconScale) &&
    document.scales.some((scale) => scale.id === WORKFLOW_ICON_SCALE_ID) &&
    new Set(document.scales.map((scale) => scale.id)).size ===
      document.scales.length &&
    new Set(document.scales.map((scale) => scale.name.trim().toLowerCase()))
      .size === document.scales.length &&
    document.scales.every(
      (scale) => scale.roundingRuleId === document.roundingRuleId,
    )
  );
}

/** Scales with a Registry name, including hidden ones, from any source. */
export function publishableIconScales(document: Pick<IconsDocument, "scales">) {
  return document.scales.filter(
    (scale): scale is IconScale & { nameRef: TaxonomyNameReference } =>
      !!scale.nameRef,
  );
}

/** Scales that publish Icons tokens: those with a Registry name that are not hidden from publishing. */
export function publishedIconScales(document: IconsDocument) {
  return publishableIconScales(document).filter(
    (scale) => !scale.hideFromPublishing,
  );
}

/** Line height cards an Icons document depends on, by scale. */
export function iconLineHeightUses(
  document: IconsDocument,
  lineHeightId: string,
) {
  return document.scales.filter(
    (scale) =>
      scale.source === "line-height" && scale.lineHeightId === lineHeightId,
  );
}

/** The document owns icon rounding; every scale mirrors it so shared scale checks agree. */
export function withIconsRoundingRule(
  document: IconsDocument,
  roundingRuleId: string,
): IconsDocument {
  return {
    ...document,
    roundingRuleId,
    scales: document.scales.map((scale) => ({ ...scale, roundingRuleId })),
  };
}
