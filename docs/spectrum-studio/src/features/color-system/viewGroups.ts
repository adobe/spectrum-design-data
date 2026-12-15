// Copyright 2026 Adobe. All rights reserved.
import Color from "colorjs.io";
import {
  isPaletteToken,
  tokenDisplayName,
  type ResolvedToken,
} from "../tokens/model";
import type { ColorScale } from "./model";
import { isNeutralColorScale } from "./scaleGeneration";
import { measureOutputContrast } from "./outputContrast";
import type { RgbGamut } from "./colorMath";

export interface ColorViewSwatch {
  id: string;
  name: string;
  step: string;
  value: string;
}

export interface ColorViewRamp {
  id: string;
  label: string;
  swatches: ColorViewSwatch[];
}

export type ColorViewGroupId = "neutral" | "chromatic" | "static";

export interface ColorViewGroup {
  id: ColorViewGroupId;
  title: string;
  ramps: ColorViewRamp[];
}

const GROUP_TITLES: Record<ColorViewGroupId, string> = {
  neutral: "Neutral ramps",
  chromatic: "Chromatic ramps",
  static: "Static colors",
};

type ViewToken = Pick<ResolvedToken, "uuid" | "name" | "value"> & {
  source: Pick<ResolvedToken["source"], "scaleId">;
};

function swatch(token: ViewToken): ColorViewSwatch {
  return {
    id: token.uuid,
    name: tokenDisplayName(token.name),
    step: token.name.contrastValue || token.name.colorName,
    value: token.value,
  };
}

/**
 * Sorts generated color tokens into the view-mode groups. Groups come from the
 * data: palette colors do not change by mode, and a scale is neutral when all of
 * its key colors have near-zero chroma. Empty groups are left out.
 */
export function colorViewGroups(
  tokens: readonly ViewToken[],
  scales: readonly Pick<ColorScale, "id" | "name" | "stops">[],
): ColorViewGroup[] {
  const byScale = new Map<string, ViewToken[]>();
  for (const token of tokens) {
    const list = byScale.get(token.source.scaleId) ?? [];
    list.push(token);
    byScale.set(token.source.scaleId, list);
  }
  const ramps: Record<ColorViewGroupId, ColorViewRamp[]> = {
    neutral: [],
    chromatic: [],
    static: [],
  };
  for (const scale of scales) {
    const list = byScale.get(scale.id);
    if (!list?.length) continue;
    ramps[isNeutralColorScale(scale) ? "neutral" : "chromatic"].push({
      id: scale.id,
      label: scale.name,
      swatches: list.map(swatch),
    });
  }
  const palette = tokens.filter(isPaletteToken);
  if (palette.length)
    ramps.static.push({
      id: "palette",
      label: "",
      swatches: palette.map(swatch),
    });
  return (["neutral", "chromatic", "static"] as const)
    .filter((id) => ramps[id].length)
    .map((id) => ({ id, title: GROUP_TITLES[id], ramps: ramps[id] }));
}

/** Columns a long ramp wraps to in a narrow column, so rows stay even (at most 8 per row). */
export function rampColumns(count: number) {
  return count <= 8 ? count : Math.ceil(count / Math.ceil(count / 8));
}

/** Swatches shown in a family chip: fixed positions along the ramp, clamped to its end. */
export function chipSamples<T>(
  items: readonly T[],
  positions: readonly number[] = [2, 5, 8, 11],
): T[] {
  if (!items.length) return [];
  return positions.map((index) => items[Math.min(index, items.length - 1)]);
}

/** Hex for display; colors outside sRGB are mapped into it first. */
export function displayHex(css: string) {
  return new Color(css)
    .to("srgb")
    .toGamut()
    .toString({ format: "hex", collapse: false });
}

/** Black or white text, whichever contrasts more with an opaque color. */
export function textOnColor(css: string, gamut: RgbGamut = "srgb") {
  return measureOutputContrast("#000000", css, gamut) >=
    measureOutputContrast("#ffffff", css, gamut)
    ? "#000000"
    : "#ffffff";
}
