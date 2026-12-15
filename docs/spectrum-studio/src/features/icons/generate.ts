// Copyright 2026 Adobe. All rights reserved.
import type { Rule } from "../logic/model";
import { RULE_DEFAULTS } from "../logic/defaults";
import { resolveRule } from "../logic/evaluate";
import {
  generateScale,
  resolveScaleInputs,
  type GeneratedScaleValue,
  type ModeParameterValues,
} from "../scales/generate";
import {
  dimensionRawMultiplier,
  dimensionTokenName,
  type GeneratedDimensionValue,
} from "../scales/foundation";
import {
  explainFormula,
  roundingRuleLines,
  type FormulaExplanation,
} from "../scales/formulaExplain";
import type { Interpolation } from "../scales/interpolationDefinition";
import {
  resolveScaleType,
  SCALE_TYPE_DEFAULTS,
  type ScaleType,
} from "../scales/scaleType";
import {
  requireTypographyInterpolation,
  TYPOGRAPHY_INTERPOLATIONS,
} from "../typography/lineHeightInterpolations";
import type { TypographyDocument } from "../typography/model";
import { TEXT_ZOOM_MAX, TEXT_ZOOM_MIN } from "../typography/model";
import {
  explainTypeScale,
  generateLineHeight,
  lineHeightMultiplier,
  TEXT_ZOOM_PARAMETER_ID,
  textZoomMultiplier,
  typographyFontSizes,
  typographyScaleSettings,
} from "../typography/typeScale";
import {
  publishableIconScales,
  WORKFLOW_ICON_SCALE_ID,
  iconScaleFollowsTypeSteps,
  iconScaleRange,
  type GeneratedIconValue,
  type IconScale,
  type IconsDocument,
} from "./model";

export { iconScaleFollowsTypeSteps, iconScaleRange } from "./model";

export interface IconGenerationLibrary {
  rules?: readonly Rule[];
  scaleTypes?: readonly ScaleType[];
  interpolations?: readonly Interpolation[];
  /** Active mode values; Formula scales that follow component size read `size.componentSize`. */
  modeValues?: ModeParameterValues;
}

/** Formula scales follow text zoom, and component size when they opt in. */
function formulaMultiplier(
  scale: IconScale,
  sizing: Pick<TypographyDocument, "componentSize">,
  textZoom: number,
  modeValues: ModeParameterValues,
) {
  return (
    textZoomMultiplier(sizing, textZoom) *
    dimensionRawMultiplier("icons", scale, modeValues)
  );
}

/** A Formula scale reads only its own inputs, text zoom and component size, never the type scale. */
function rawFormulaIconScale(
  icons: Pick<IconsDocument, "roundingRuleId">,
  scale: IconScale,
  sizing: Pick<TypographyDocument, "componentSize">,
  textZoom: number,
  rules: readonly Rule[],
  scaleTypes: readonly ScaleType[],
  modeValues: ModeParameterValues,
): GeneratedScaleValue[] {
  return generateScale(
    {
      ...scale,
      below: scale.below,
      above: scale.above,
      roundingRuleId: icons.roundingRuleId,
    },
    {
      rules,
      scaleTypes,
      valueType: "workflow-icon-size",
      rawValueMultiplier: formulaMultiplier(
        scale,
        sizing,
        textZoom,
        modeValues,
      ),
    },
    { ...modeValues, [TEXT_ZOOM_PARAMETER_ID]: textZoom },
  );
}

const clampIconValues = (
  icons: Pick<IconsDocument, "minIconSize" | "maxIconSize">,
  values: GeneratedScaleValue[],
) =>
  values.map((value) => ({
    ...value,
    value: Math.min(
      icons.maxIconSize,
      Math.max(icons.minIconSize, value.value),
    ),
  }));

export const MISSING_ICON_LINE_HEIGHT = "Choose an available icon line height.";

function rawIconScale(
  icons: IconsDocument,
  scale: IconScale,
  typography: TypographyDocument,
  textZoom: number,
  rules: readonly Rule[],
  scaleTypes: readonly ScaleType[],
  interpolations: readonly Interpolation[],
  modeValues: ModeParameterValues,
): GeneratedScaleValue[] {
  const range = iconScaleRange(scale, typography);
  if (scale.source === "line-height") {
    const card = typography.lineHeights.find(
      (candidate) => candidate.id === scale.lineHeightId,
    );
    const { sizes } = typographyFontSizes(
      typography,
      textZoom,
      rules,
      scaleTypes,
      interpolations,
    );
    return sizes.map((size) => {
      const length = card
        ? generateLineHeight(
            card,
            size.value,
            rules,
            typography.lineHeightRoundingRuleId,
            interpolations,
          ).length
        : Number.NaN;
      return { ...size, raw: length, factor: 1, value: length };
    });
  }
  const library = {
    rules,
    scaleTypes,
    valueType: "workflow-icon-size" as const,
  };
  if (scale.source === "follow-typography")
    return generateScale(
      {
        ...typographyScaleSettings(
          typography,
          scaleTypes,
          interpolations,
          textZoom,
          scale.base,
        ),
        ...range,
        startStep: scale.startStep,
        roundingRuleId: icons.roundingRuleId,
      },
      library,
    );
  if (iconScaleFollowsTypeSteps(scale))
    return generateScale(
      { ...scale, ...range, roundingRuleId: icons.roundingRuleId },
      {
        ...library,
        rawValueMultiplier: formulaMultiplier(
          scale,
          typography,
          textZoom,
          modeValues,
        ),
      },
      { [TEXT_ZOOM_PARAMETER_ID]: textZoom },
    );
  return rawFormulaIconScale(
    icons,
    scale,
    typography,
    textZoom,
    rules,
    scaleTypes,
    modeValues,
  );
}

/** Single generation path for icon sizes: Elements, Analysis, tokens and change tracking all call this. */
export function generateIconScale(
  icons: IconsDocument,
  scale: IconScale,
  typography: TypographyDocument,
  textZoom = typography.textZoom,
  library: IconGenerationLibrary = {},
): GeneratedIconValue[] {
  return clampedIconScale(icons, scale, typography, textZoom, library).map(
    ({ index, step, raw, value }) => ({
      scaleId: scale.id,
      index,
      step,
      raw,
      value,
    }),
  );
}

function clampedIconScale(
  icons: IconsDocument,
  scale: IconScale,
  typography: TypographyDocument,
  textZoom: number,
  {
    rules = RULE_DEFAULTS,
    scaleTypes = SCALE_TYPE_DEFAULTS,
    interpolations = TYPOGRAPHY_INTERPOLATIONS,
    modeValues = {},
  }: IconGenerationLibrary,
): GeneratedScaleValue[] {
  return clampIconValues(
    icons,
    rawIconScale(
      icons,
      scale,
      typography,
      textZoom,
      rules,
      scaleTypes,
      interpolations,
      modeValues,
    ),
  );
}

/**
 * Published sizes for one named Formula scale. The token pipeline calls this with the Icons
 * settings, the document's component size and the active text zoom; it matches `generateIconScale`.
 */
export function iconTokenValues(
  icons: Pick<IconsDocument, "roundingRuleId" | "minIconSize" | "maxIconSize">,
  scale: IconScale,
  sizing: Pick<TypographyDocument, "componentSize">,
  textZoom: number,
  {
    rules = RULE_DEFAULTS,
    scaleTypes = SCALE_TYPE_DEFAULTS,
    modeValues = {},
  }: IconGenerationLibrary = {},
): GeneratedDimensionValue[] {
  if (scale.source !== "formula" || iconScaleFollowsTypeSteps(scale))
    throw new Error(
      `Icons publishes only Formula scales. "${scale.name}" follows Typography.`,
    );
  return clampIconValues(
    icons,
    rawFormulaIconScale(
      icons,
      scale,
      sizing,
      textZoom,
      rules,
      scaleTypes,
      modeValues,
    ),
  ).map((value) => ({
    ...value,
    name: dimensionTokenName("icons", scale.name, value.step),
    scaleId: scale.id,
  }));
}

/** Token outputs for icon scales with a Registry name, shaped like dimension scales so they share the token pipeline. */
export function iconTokenScales(
  icons: IconsDocument,
  typography: Pick<TypographyDocument, "componentSize" | "textZoom">,
  textZoom = typography.textZoom,
  library: IconGenerationLibrary = {},
): { scale: IconScale; values: GeneratedDimensionValue[] }[] {
  return publishableIconScales(icons).map((scale) => ({
    scale,
    values: iconTokenValues(icons, scale, typography, textZoom, library),
  }));
}

/**
 * How an icon scale makes its sizes, for the View mode "How it works" section. Matches
 * `rawIconScale`; null for Line height scales, which copy line heights instead of using a formula.
 */
export function explainIconScale(
  icons: IconsDocument,
  scale: IconScale,
  typography: TypographyDocument,
  textZoom = typography.textZoom,
  {
    rules = RULE_DEFAULTS,
    scaleTypes = SCALE_TYPE_DEFAULTS,
    interpolations = TYPOGRAPHY_INTERPOLATIONS,
    modeValues = {},
  }: IconGenerationLibrary = {},
): FormulaExplanation | null {
  if (scale.source === "line-height") return null;
  const range = {
    ...iconScaleRange(scale, typography),
    startStep: scale.startStep,
  };
  const rule = resolveRule(rules, icons.roundingRuleId);
  if (scale.source === "follow-typography") {
    const settings = typographyScaleSettings(
      typography,
      scaleTypes,
      interpolations,
      textZoom,
      scale.base,
    );
    return explainFormula({
      scaleType: resolveScaleType(scaleTypes, settings.scaleTypeId),
      inputs: { base: settings.base ?? 0, parameters: settings.parameters },
      range,
      rule,
    });
  }
  const scaleType = resolveScaleType(scaleTypes, scale.scaleTypeId);
  return explainFormula({
    scaleType,
    inputs: resolveScaleInputs(scaleType, scale, {
      [TEXT_ZOOM_PARAMETER_ID]: textZoom,
    }),
    range,
    rule,
    multiplier: formulaMultiplier(scale, typography, textZoom, modeValues),
  });
}

/** One type step of a Line height icon scale, from font size to icon size. */
export interface LineHeightIconStep {
  index: number;
  step: number;
  /** Font size before rounding. */
  fontSizeRaw: number;
  fontSize: number;
  multiplier: number;
  /** Font size × multiplier, before rounding. */
  product: number;
  lineHeight: number;
  /** Line height kept within the minimum and maximum icon size. */
  value: number;
}

export type LineHeightMultiplierSource =
  | { kind: "fixed"; value: number }
  | {
      kind: "adaptive";
      interpolationName: string;
      from: number;
      to: number;
      outputAtFrom: number;
      outputAtTo: number;
    };

/** How a Line height icon scale makes its sizes: the type scale's font sizes, then each step's line height. */
export interface LineHeightIconExplanation {
  typeScale: FormulaExplanation;
  multiplier: LineHeightMultiplierSource;
  steps: LineHeightIconStep[];
  roundingName: string;
  roundingLines: string[];
}

/** Matches `rawIconScale` and `generateIconScale` for Line height scales; null for other sources or a missing line height. */
export function explainLineHeightIconScale(
  icons: IconsDocument,
  scale: IconScale,
  typography: TypographyDocument,
  textZoom = typography.textZoom,
  {
    rules = RULE_DEFAULTS,
    scaleTypes = SCALE_TYPE_DEFAULTS,
    interpolations = TYPOGRAPHY_INTERPOLATIONS,
  }: IconGenerationLibrary = {},
): LineHeightIconExplanation | null {
  if (scale.source !== "line-height") return null;
  const card = typography.lineHeights.find(
    (candidate) => candidate.id === scale.lineHeightId,
  );
  if (!card) return null;
  const { sizes } = typographyFontSizes(
    typography,
    textZoom,
    rules,
    scaleTypes,
    interpolations,
  );
  const rule = resolveRule(rules, typography.lineHeightRoundingRuleId);
  return {
    typeScale: explainTypeScale(
      typography,
      rules,
      scaleTypes,
      interpolations,
      textZoom,
    ),
    multiplier: card.isAdaptive
      ? {
          kind: "adaptive",
          interpolationName: requireTypographyInterpolation(
            interpolations,
            card.adaptive.interpolationId,
          ).name,
          from: card.adaptive.from,
          to: card.adaptive.to,
          outputAtFrom: card.adaptive.outputAtFrom,
          outputAtTo: card.adaptive.outputAtTo,
        }
      : { kind: "fixed", value: card.defaultValue },
    steps: sizes.map((size) => {
      const multiplier = lineHeightMultiplier(card, size.value, interpolations);
      const { length } = generateLineHeight(
        card,
        size.value,
        rules,
        typography.lineHeightRoundingRuleId,
        interpolations,
      );
      return {
        index: size.index,
        step: size.step,
        fontSizeRaw: size.raw,
        fontSize: size.value,
        multiplier,
        product: size.value * multiplier,
        lineHeight: length,
        value: Math.min(icons.maxIconSize, Math.max(icons.minIconSize, length)),
      };
    }),
    roundingName: rule.name,
    roundingLines: roundingRuleLines(rule),
  };
}

export function workflowIconScale(icons: IconsDocument) {
  const scale = icons.scales.find(
    (candidate) => candidate.id === WORKFLOW_ICON_SCALE_ID,
  );
  if (!scale) throw new Error("Icons needs its Workflow scale.");
  return scale;
}

/** Workflow icon size for each Typography type step, in type step order. */
export function workflowIconSizes(
  icons: IconsDocument,
  typography: TypographyDocument,
  textZoom = typography.textZoom,
  library: IconGenerationLibrary = {},
): number[] {
  const values = generateIconScale(
    icons,
    workflowIconScale(icons),
    typography,
    textZoom,
    library,
  ).map((value) => value.value);
  if (values.some((value) => !Number.isFinite(value)))
    throw new Error(MISSING_ICON_LINE_HEIGHT);
  return values;
}

/** Problems that would stop icon sizes from generating at any text zoom. */
export function iconsGenerationIssues(
  icons: IconsDocument,
  typography: TypographyDocument,
  library: IconGenerationLibrary = {},
): string[] {
  const issues = new Set<string>();
  for (const scale of icons.scales) {
    if (
      scale.source === "line-height" &&
      !typography.lineHeights.some((card) => card.id === scale.lineHeightId)
    ) {
      issues.add(`${scale.name}: ${MISSING_ICON_LINE_HEIGHT}`);
      continue;
    }
    for (let textZoom = TEXT_ZOOM_MIN; textZoom <= TEXT_ZOOM_MAX; textZoom++) {
      try {
        const values = generateIconScale(
          icons,
          scale,
          typography,
          textZoom,
          library,
        );
        if (values.some((value) => !Number.isFinite(value.value))) {
          issues.add(`${scale.name}: Some icon sizes could not be calculated.`);
          break;
        }
      } catch (failure) {
        issues.add(
          `${scale.name}: ${failure instanceof Error ? failure.message : String(failure)}`,
        );
        break;
      }
    }
  }
  return [...issues];
}

export function validateIconsGeneration(
  icons: IconsDocument,
  typography: TypographyDocument,
  library: IconGenerationLibrary = {},
) {
  const issues = iconsGenerationIssues(icons, typography, library);
  if (issues.length) throw new Error(issues.join(" "));
}
