// Copyright 2026 Adobe. All rights reserved.
import Color from "colorjs.io";
import type { ColorSystemDocument } from "../color-system/model";
import { paletteColorCss } from "../color-system/paletteValue";
import { serializeOutputColor } from "../color-system/outputSerialization";
import type { ColorOutputSettings } from "../color-system/outputSettings";
import { modeCombinationCount } from "../modes/combinations";
import type { Mode } from "../modes/model";
import type { PreviewOverrides } from "../modes/previewState";
import {
  blockingProjectionIssues,
  projectClassification,
  type Classification,
  type TaxonomyDocument,
} from "../taxonomy/model";
import type { BrowserTokenSource } from "../tokens/browserModel";
import { canonicalTokenModeKey } from "../tokens/colorResolution";
import { tokenUuid } from "../tokens/model";
import { swatchIndex } from "../scales/swatchIndices";
import {
  opacityAxes,
  opacityContexts,
  resolveOpacity,
  type OpacitySource,
} from "./generation";
import { isOpacityDocument, type TransparentScale } from "./model";
import { modeContextSelector } from "./output";

export const TRANSPARENT_TERM_ID = "f9edcdcb-7701-45df-84a4-3183c9493b0c";
export const STATIC_TERM_ID = "9e6d07d4-146e-40a1-a752-7bf7e8a0aaa2";
const GROUP_PREFIX = "transparent-scale:";
/** Static scales have one value for every mode. */
export const STATIC_MODE_KEY = canonicalTokenModeKey({});

export const transparentScaleGroupId = (scaleId: string) =>
  `${GROUP_PREFIX}${scaleId}`;
export const isTransparentScaleGroup = (groupId: string) =>
  groupId.startsWith(GROUP_PREFIX);
/** Stable concept identity for one scale at one opacity level. */
export const transparentSwatchId = (scaleId: string, levelId: string) =>
  tokenUuid(`${GROUP_PREFIX}${scaleId}:${levelId}`);
export const transparentRowId = (swatchId: string, modeKey: string) =>
  tokenUuid(`${swatchId}:${modeKey}`);

/** The key color with full opacity; throws a plain-English error when unavailable. */
export function resolveTransparentKeyColor(
  scale: TransparentScale,
  colorSystem: ColorSystemDocument,
): Color {
  let color: Color;
  if ("paletteColorId" in scale.keyColor) {
    const id = scale.keyColor.paletteColorId;
    const linked = colorSystem.palette.find((item) => item.id === id);
    if (!linked)
      throw new Error(
        "The linked Palette color no longer exists. Choose another key color.",
      );
    color = new Color(
      paletteColorCss(linked, colorSystem.settings.colorOutput),
    );
  } else {
    try {
      color = new Color(scale.keyColor.value.trim());
    } catch {
      throw new Error("The key color is not a valid CSS color.");
    }
  }
  color.alpha = 1;
  return color;
}

/** Hex cannot hold every alpha exactly, so inexact alphas fall back to RGB. */
export function transparentColorValue(
  key: Color,
  alpha: number,
  output: ColorOutputSettings,
): string {
  const color = key.clone();
  color.alpha = alpha;
  return serializeOutputColor(
    color,
    output.outputFormat === "hex" && Math.round(alpha * 255) / 255 !== alpha
      ? { ...output, outputFormat: "rgb" }
      : output,
  );
}

export interface TransparentSwatch {
  id: string;
  rowId: string;
  levelId: string;
  scaleIndex: number;
  alpha: number;
  value: string;
}

export interface TransparentScaleResult {
  scale: TransparentScale;
  modeKey: string;
  swatches: TransparentSwatch[];
  issues: string[];
}

/** Mode contexts a scale emits: one for static scales, otherwise opacity's own contexts. */
export function transparentScaleContexts(
  source: OpacitySource,
  scale: TransparentScale,
) {
  return scale.static
    ? [{ modes: [] as Mode[], key: STATIC_MODE_KEY, context: {} }]
    : opacityContexts(source);
}

export function resolveTransparentScale(
  source: OpacitySource,
  scale: TransparentScale,
  modes: readonly Mode[],
  preview?: PreviewOverrides,
): TransparentScaleResult {
  const result: TransparentScaleResult = {
    scale,
    modeKey: STATIC_MODE_KEY,
    swatches: [],
    issues: [],
  };
  if (!isOpacityDocument(source.opacity)) {
    result.issues.push(
      "Opacity data is unavailable. Restore or repair the opacity foundation.",
    );
    return result;
  }
  let key: Color | undefined;
  try {
    key = resolveTransparentKeyColor(scale, source.colorSystem);
  } catch (failure) {
    result.issues.push(
      failure instanceof Error ? failure.message : String(failure),
    );
  }
  let alphas: { id: string; scaleIndex: number; alpha: number }[];
  if (scale.static) {
    alphas = source.opacity.levels.map((level, index) => ({
      id: level.id,
      scaleIndex: swatchIndex(level, index),
      alpha: Math.round(level.value * 100) / 100,
    }));
  } else {
    const opacity = resolveOpacity(source, modes, preview);
    result.modeKey = opacity.modeKey;
    result.issues.push(...opacity.issues);
    alphas = opacity.levels.map((level) => ({
      id: level.id,
      scaleIndex: level.scaleIndex,
      alpha: level.value,
    }));
  }
  const output = source.colorSystem.settings.colorOutput;
  result.swatches = alphas.map(({ id, scaleIndex, alpha }) => {
    const swatchId = transparentSwatchId(scale.id, id);
    return {
      id: swatchId,
      rowId: transparentRowId(swatchId, result.modeKey),
      levelId: id,
      scaleIndex,
      alpha,
      // Without a key color the swatch keeps its identity and reports the issue instead of a value.
      value: key ? transparentColorValue(key, alpha, output) : "",
    };
  });
  return result;
}

/** Registry classification for one swatch; categories are found by key so renamed ids still work. */
export function transparentSwatchClassification(
  registry: TaxonomyDocument,
  scale: TransparentScale,
  scaleIndex: number,
): Classification {
  const category = (key: string) =>
    registry.categories.find((item) => item.key === key);
  const rendering = category("renderingBehavior");
  const mode = category("modeBehavior");
  const index = category("scaleIndex");
  const step = registry.terms.find(
    (term) => term.categoryId === index?.id && term.value === scaleIndex,
  );
  return {
    ...(rendering && { [rendering.id]: TRANSPARENT_TERM_ID }),
    ...(mode && scale.static && { [mode.id]: STATIC_TERM_ID }),
    [scale.nameRef.categoryId]: scale.nameRef.termId,
    ...(index && step && { [index.id]: step.id }),
  };
}

function fallbackName(
  scale: TransparentScale,
  scaleIndex: number,
  registry?: TaxonomyDocument,
) {
  const family = registry?.terms.find(
    (term) => term.id === scale.nameRef.termId,
  )?.value;
  return [
    "transparent",
    ...(scale.static ? ["static"] : []),
    typeof family === "string" ? family : "color",
    String(scaleIndex),
  ].join("-");
}

export type TransparentBrowserSource = BrowserTokenSource & {
  scaleId: string;
  scaleIndex: number;
  flat?: Record<string, unknown>;
};

export function browserTransparentScaleSources(
  source: OpacitySource,
  modes: readonly Mode[],
  registry?: TaxonomyDocument,
  preview?: PreviewOverrides,
): TransparentBrowserSource[] {
  const sources = (source.opacity?.transparentScales ?? []).flatMap((scale) => {
    const result = resolveTransparentScale(source, scale, modes, preview);
    const family = registry?.terms.find(
      (term) => term.id === scale.nameRef.termId,
    );
    const groupLabel = `Transparent ${scale.static ? "static " : ""}${
      typeof family?.value === "string" ? family.value : "color"
    }`;
    return result.swatches.map((swatch): TransparentBrowserSource => {
      const governed = registry
        ? transparentSwatchClassification(registry, scale, swatch.scaleIndex)
        : {};
      const projection = registry
        ? projectClassification(registry, governed, "colors", "primitive")
        : undefined;
      const blocking = blockingProjectionIssues(projection);
      const issues = [...result.issues, ...blocking];
      const name =
        projection && !blocking.length
          ? projection.name
          : fallbackName(scale, swatch.scaleIndex, registry);
      return {
        id: swatch.id,
        rowId: swatch.rowId,
        modeKey: result.modeKey,
        resolvedValue: { overridden: false, stale: false },
        type: "colors",
        tier: "primitive",
        groupId: transparentScaleGroupId(scale.id),
        groupLabel,
        name,
        generatedName: name,
        value: swatch.value,
        generatedValue: swatch.value,
        unit: "",
        scaleId: scale.id,
        scaleIndex: swatch.scaleIndex,
        ...(projection && { flat: projection.flat }),
        taxonomySource: {
          id: transparentScaleGroupId(scale.id),
          stepId: swatch.levelId,
          governed,
        },
        ...(issues.length && { validationError: issues.join(" ") }),
      };
    });
  });
  const counts = new Map<string, number>();
  for (const item of sources)
    counts.set(item.name, (counts.get(item.name) ?? 0) + 1);
  return sources.map((item) =>
    (counts.get(item.name) ?? 0) > 1
      ? {
          ...item,
          validationError: [
            item.validationError,
            `Another transparent color scale also produces ${item.name}. Choose a different Color family or Static setting.`,
          ]
            .filter(Boolean)
            .join(" "),
        }
      : item,
  );
}

/** What a scale's card shows: its family name, swatch colors in level order, and distinct problems. */
export function transparentScaleSummary(
  scale: TransparentScale,
  sources: readonly TransparentBrowserSource[],
  registry: TaxonomyDocument,
) {
  const family = registry.terms.find(
    (term) => term.id === scale.nameRef.termId,
  )?.value;
  const familyName = typeof family === "string" ? family : "color";
  const own = sources.filter((item) => item.scaleId === scale.id);
  return {
    familyName,
    label: `Transparent ${scale.static ? "static " : ""}${familyName}`,
    colors: own.map((item) => String(item.value)).filter(Boolean),
    issues: [
      ...new Set(
        own.flatMap((item) =>
          item.validationError ? [item.validationError] : [],
        ),
      ),
    ],
  };
}

/** Issues that block every transparent output, such as too many mode contexts. */
export function transparentScaleOutputIssues(source: OpacitySource): string[] {
  const scales = source.opacity?.transparentScales ?? [];
  if (
    scales.some((scale) => !scale.static) &&
    modeCombinationCount(opacityAxes(source)) > 256
  )
    return [
      "Transparent color scales require more than 256 mode contexts. No partial output is emitted.",
    ];
  return [];
}

export interface TransparentScaleRow {
  conceptId: string;
  uuid: string;
  scaleId: string;
  scaleIndex: number;
  modeKey: string;
  context: Record<string, string>;
  name: string;
  flat?: Record<string, unknown>;
  type: "colors";
  tier: "primitive";
  value: string;
  issues: string[];
}

/** One row per swatch per emitted mode context. */
export function transparentScaleRows(
  source: OpacitySource,
  registry?: TaxonomyDocument,
): TransparentScaleRow[] {
  if (transparentScaleOutputIssues(source).length) return [];
  const axes = opacityAxes(source);
  return (source.opacity?.transparentScales ?? []).flatMap((scale) =>
    transparentScaleContexts(source, scale).flatMap(({ modes, key, context }) =>
      browserTransparentScaleSources(source, modes, registry)
        .filter((token) => token.scaleId === scale.id)
        .map((token) => ({
          conceptId: token.id,
          uuid: token.rowId!,
          scaleId: scale.id,
          scaleIndex: token.scaleIndex,
          modeKey: key,
          context: Object.fromEntries(
            Object.entries(context as Record<string, string>).filter(
              ([axis]) => {
                const index = axes.findIndex((item) => item.key === axis);
                return modes[index]?.id !== axes[index]?.defaultModeId;
              },
            ),
          ),
          name: token.name,
          ...(token.flat && { flat: token.flat }),
          type: "colors" as const,
          tier: "primitive" as const,
          value: String(token.value),
          issues: token.validationError ? [token.validationError] : [],
        })),
    ),
  );
}

/** CSS for valid swatches; swatches with issues are left out and reported by the editor and output checks. */
export function buildTransparentScaleCss(
  source: OpacitySource,
  registry?: TaxonomyDocument,
): string {
  if (transparentScaleOutputIssues(source).length) return "";
  const axes = opacityAxes(source);
  const blocks = new Map<string, string[]>();
  for (const scale of source.opacity?.transparentScales ?? [])
    for (const { modes } of transparentScaleContexts(source, scale)) {
      const tokens = browserTransparentScaleSources(
        source,
        modes,
        registry,
      ).filter((token) => token.scaleId === scale.id && !token.validationError);
      const selector = scale.static
        ? ":root"
        : modeContextSelector(axes, modes);
      blocks.set(selector, [
        ...(blocks.get(selector) ?? []),
        ...tokens.map((token) => `  --${token.name}: ${token.value};`),
      ]);
    }
  return [...blocks]
    .filter(([, lines]) => lines.length)
    .map(([selector, lines]) => `${selector} {\n${lines.join("\n")}\n}`)
    .join("\n\n");
}
