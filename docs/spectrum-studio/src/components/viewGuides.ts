// Copyright 2026 Adobe. All rights reserved.

/**
 * Geometry for View mode guides: thin lines drawn over a preview to show the
 * structure it was built on. Pure functions, so every area that adds guides
 * computes its lines the same way. See the `view-mode-guides` skill.
 */

/** Font measurements as fractions of the font size (1 = one em). */
export interface FontMetrics {
  /** Height of capital letters above the baseline. */
  capHeight: number;
  /** Height of lowercase letters without ascenders above the baseline. */
  xHeight: number;
  /** Font ascent used by CSS for the content area. */
  ascent: number;
  /** Font descent used by CSS for the content area. */
  descent: number;
}

export type TypeGuideId =
  | "line-top"
  | "cap-height"
  | "x-height"
  | "baseline"
  | "line-bottom";

export interface TypeGuideLine {
  id: TypeGuideId;
  /** Distance in pixels from the top of the line box. */
  y: number;
}

/**
 * Lines for one line of text. CSS centers the font's content area
 * (ascent + descent) in the line box, so the baseline sits half the leading
 * plus the ascent below the top.
 */
export function typeGuideLines({
  metrics,
  fontSize,
  lineHeight,
}: {
  metrics: FontMetrics;
  fontSize: number;
  lineHeight: number;
}): TypeGuideLine[] {
  if (!(fontSize > 0) || !(lineHeight > 0)) return [];
  const contentArea = (metrics.ascent + metrics.descent) * fontSize;
  const baseline = (lineHeight - contentArea) / 2 + metrics.ascent * fontSize;
  return [
    { id: "line-top", y: 0 },
    { id: "cap-height", y: baseline - metrics.capHeight * fontSize },
    { id: "x-height", y: baseline - metrics.xHeight * fontSize },
    { id: "baseline", y: baseline },
    { id: "line-bottom", y: lineHeight },
  ];
}

/**
 * Where type guides start and end: across the text itself, clipped to its
 * box (truncated text stops at the box edge). Distances are from the box's
 * left edge.
 */
export function textGuideSpan(
  textLeft: number,
  textRight: number,
  boxWidth: number,
): { x1: number; x2: number } {
  if (!(boxWidth > 0) || !(textRight > textLeft)) return { x1: 0, x2: 0 };
  const x1 = Math.min(Math.max(textLeft, 0), boxWidth);
  return { x1, x2: Math.min(Math.max(textRight, x1), boxWidth) };
}

export type IconKeylineId =
  | "view-box"
  | "live-area"
  | "square"
  | "circle"
  | "center-vertical"
  | "center-horizontal";

export type IconKeyline =
  | {
      id: "view-box" | "live-area" | "square";
      kind: "rect";
      x: number;
      y: number;
      size: number;
    }
  | { id: "circle"; kind: "circle"; cx: number; cy: number; r: number }
  | {
      id: "center-vertical" | "center-horizontal";
      kind: "line";
      x1: number;
      y1: number;
      x2: number;
      y2: number;
    };

/**
 * Industry-standard keylines (Material system icons, drawn on a 24-unit grid),
 * scaled to the icon size: the viewBox, a 2-unit padding around the live
 * area, a 20-unit circle, an 18-unit square and the center lines.
 * Replace this preset when Spectrum's own icon keylines are available.
 */
export const KEYLINE_GRID = 24;
const LIVE_AREA_INSET = 2;
const CIRCLE_DIAMETER = 20;
const SQUARE_SIZE = 18;

export function iconKeylines(size: number): IconKeyline[] {
  if (!(size > 0)) return [];
  const unit = size / KEYLINE_GRID;
  const center = size / 2;
  const square = SQUARE_SIZE * unit;
  return [
    { id: "view-box", kind: "rect", x: 0, y: 0, size },
    {
      id: "live-area",
      kind: "rect",
      x: LIVE_AREA_INSET * unit,
      y: LIVE_AREA_INSET * unit,
      size: size - 2 * LIVE_AREA_INSET * unit,
    },
    {
      id: "circle",
      kind: "circle",
      cx: center,
      cy: center,
      r: (CIRCLE_DIAMETER * unit) / 2,
    },
    {
      id: "square",
      kind: "rect",
      x: center - square / 2,
      y: center - square / 2,
      size: square,
    },
    {
      id: "center-vertical",
      kind: "line",
      x1: center,
      y1: 0,
      x2: center,
      y2: size,
    },
    {
      id: "center-horizontal",
      kind: "line",
      x1: 0,
      y1: center,
      x2: size,
      y2: center,
    },
  ];
}
