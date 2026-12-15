// Copyright 2026 Adobe. All rights reserved.
import Color from "colorjs.io";
import {
  textOnColor,
  type ColorViewGroup,
  type ColorViewSwatch,
} from "../color-system/viewGroups";
import { measureOutputContrast } from "../color-system/outputContrast";
import type { RgbGamut } from "../color-system/colorMath";

export interface OpacityViewSwatch {
  id: string;
  name: string;
  step: string;
  alpha: number;
  value: string;
}

export interface OpacityViewRamp {
  id: string;
  label: string;
  swatches: OpacityViewSwatch[];
  /** The backdrop, from the candidates, that contrasts most with the ramp's solid color. */
  backdrop: string;
}

export type OpacityViewGroupId = "adaptive" | "static";

export interface OpacityViewGroup {
  id: OpacityViewGroupId;
  title: string;
  ramps: OpacityViewRamp[];
}

const GROUP_TITLES: Record<OpacityViewGroupId, string> = {
  adaptive: "Adaptive ramps",
  static: "Static ramps",
};

const alphaOf = (color: Color) => {
  const alpha = Number(color.alpha);
  return Number.isFinite(alpha) ? alpha : 1;
};

/** The color with full opacity. */
export function opaque(css: string) {
  const color = new Color(css).to("srgb");
  color.alpha = 1;
  return color.toString({ format: "hex", collapse: false });
}

/** What a see-through color looks like over an opaque backdrop. */
export function compositeOver(css: string, backdrop: string) {
  const top = new Color(css).to("srgb");
  const bottom = new Color(backdrop).to("srgb");
  const alpha = alphaOf(top);
  const coords = top.coords.map(
    (value, index) =>
      Number(value) * alpha + Number(bottom.coords[index]) * (1 - alpha),
  ) as [number, number, number];
  return new Color("srgb", coords).toString({ format: "hex", collapse: false });
}

/** Label color for a swatch: black or white, chosen from what is actually shown behind it. */
export function labelOnBackdrop(
  css: string,
  backdrop: string,
  gamut: RgbGamut = "srgb",
) {
  return textOnColor(compositeOver(css, backdrop), gamut);
}

/** The candidate that contrasts most with a solid color; the first candidate wins a tie. */
export function intendedBackdrop(
  solid: string,
  candidates: readonly string[],
  gamut: RgbGamut = "srgb",
) {
  let best = candidates[0];
  let bestContrast = -1;
  for (const candidate of candidates) {
    const contrast = measureOutputContrast(solid, candidate, gamut);
    if (contrast > bestContrast) {
      best = candidate;
      bestContrast = contrast;
    }
  }
  return best;
}

/**
 * The opacity scale applied to one solid color: one swatch per level, with
 * the level's opacity as the color's alpha.
 */
export function opacityScaleSwatches(
  levels: readonly {
    id: string;
    name: string;
    scaleIndex: number;
    value: number;
  }[],
  color: string,
): OpacityViewSwatch[] {
  return levels.map((level) => {
    const tinted = new Color(color).to("srgb");
    tinted.alpha = level.value;
    return {
      id: level.id,
      name: level.name,
      step: String(level.scaleIndex),
      alpha: level.value,
      value: tinted.toString(),
    };
  });
}

/**
 * The default color for the opacity scale preview: `neutral-1000`, otherwise
 * step 1000 of the first neutral ramp, otherwise the first color.
 */
export function defaultScaleColor(
  groups: readonly ColorViewGroup[],
): ColorViewSwatch | undefined {
  const swatches = groups.flatMap((group) =>
    group.ramps.flatMap((ramp) => ramp.swatches),
  );
  const neutral = groups.find((group) => group.id === "neutral")?.ramps[0];
  return (
    swatches.find((swatch) => swatch.name === "neutral-1000") ??
    neutral?.swatches.find((swatch) => swatch.step === "1000") ??
    swatches[0]
  );
}

/**
 * Sorts transparent swatches into ramps, grouped by the scale's Static setting.
 * Scales without swatches and empty groups are left out.
 */
export function opacityViewGroups(
  sources: readonly {
    id: string;
    name: string;
    value: string;
    scaleId: string;
    scaleIndex: number;
  }[],
  scales: readonly { id: string; static: boolean; label: string }[],
  backdrops: readonly string[],
  gamut: RgbGamut = "srgb",
): OpacityViewGroup[] {
  const ramps: Record<OpacityViewGroupId, OpacityViewRamp[]> = {
    adaptive: [],
    static: [],
  };
  for (const scale of scales) {
    const swatches = sources
      .filter((source) => source.scaleId === scale.id)
      .map((source) => ({
        id: source.id,
        name: source.name,
        step: String(source.scaleIndex),
        alpha: alphaOf(new Color(source.value)),
        value: source.value,
      }));
    if (!swatches.length) continue;
    const solid = swatches.reduce((most, swatch) =>
      swatch.alpha > most.alpha ? swatch : most,
    );
    ramps[scale.static ? "static" : "adaptive"].push({
      id: scale.id,
      label: scale.label,
      swatches,
      backdrop: backdrops.length
        ? intendedBackdrop(opaque(solid.value), backdrops, gamut)
        : "#ffffff",
    });
  }
  return (["adaptive", "static"] as const)
    .filter((id) => ramps[id].length)
    .map((id) => ({ id, title: GROUP_TITLES[id], ramps: ramps[id] }));
}
