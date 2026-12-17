// Copyright 2026 Adobe. All rights reserved.
// Pure color parsing, WCAG 2.1 contrast, and OKLab perceptual distance helpers.
import type { TokenEntry } from "../types.ts";

export interface RGBA {
  r: number;
  g: number;
  b: number;
  a: number;
}

const HEX_RE = /^#?([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const RGB_COMMA_RE =
  /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(\d*\.?\d+)(%?))?\s*\)$/i;
const RGB_SPACE_RE =
  /^rgba?\(\s*(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})(?:\s*\/\s*(\d*\.?\d+)(%?))?\s*\)$/i;

function parseAlpha(
  raw: string | undefined,
  percent: string | undefined,
): number | null {
  if (raw === undefined) return 1;
  const num = Number(raw);
  if (Number.isNaN(num)) return null;
  const a = percent === "%" ? num / 100 : num;
  return Math.max(0, Math.min(1, a));
}

export function parseColor(input: string | undefined): RGBA | null {
  if (!input) return null;
  const text = input.trim();
  const rgb = RGB_COMMA_RE.exec(text) ?? RGB_SPACE_RE.exec(text);
  if (rgb) {
    const r = Number(rgb[1]);
    const g = Number(rgb[2]);
    const b = Number(rgb[3]);
    const a = parseAlpha(rgb[4], rgb[5]);
    if (r > 255 || g > 255 || b > 255 || a === null) return null;
    return { r, g, b, a };
  }
  const hexMatch = HEX_RE.exec(text);
  if (!hexMatch) return null;
  const raw = hexMatch[1];
  if (raw.length === 3 || raw.length === 4) {
    const r = Number.parseInt(raw[0] + raw[0], 16);
    const g = Number.parseInt(raw[1] + raw[1], 16);
    const b = Number.parseInt(raw[2] + raw[2], 16);
    const a = raw.length === 4 ? Number.parseInt(raw[3] + raw[3], 16) / 255 : 1;
    return { r, g, b, a };
  }
  const r = Number.parseInt(raw.slice(0, 2), 16);
  const g = Number.parseInt(raw.slice(2, 4), 16);
  const b = Number.parseInt(raw.slice(4, 6), 16);
  const a = raw.length === 8 ? Number.parseInt(raw.slice(6, 8), 16) / 255 : 1;
  return { r, g, b, a };
}

// Strict detector for user-typed color queries: accepts rgb/rgba, #hex (3/4/6/8),
// bare 6/8-digit hex, and repeated 3-digit shorthand (000, fff, 111) without matching
// scale steps (100..900) or short English words like "bad".
export function parseColorQuery(query: string): RGBA | null {
  const trimmed = query.trim();
  if (!trimmed) return null;
  if (RGB_COMMA_RE.test(trimmed) || RGB_SPACE_RE.test(trimmed))
    return parseColor(trimmed);
  if (/^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(trimmed))
    return parseColor(trimmed);
  if (/^([0-9a-f]{6}|[0-9a-f]{8})$/i.test(trimmed))
    return parseColor(`#${trimmed}`);
  if (/^([0-9a-f])\1\1$/i.test(trimmed)) return parseColor(`#${trimmed}`);
  return null;
}

// Compares two parsed colors within 8-bit alpha rounding tolerance (1/255 ~= 0.004).
export function colorsEqual(a: RGBA, b: RGBA): boolean {
  return (
    a.r === b.r && a.g === b.g && a.b === b.b && Math.abs(a.a - b.a) <= 0.005
  );
}

export function blendOver(fg: RGBA, bg: RGBA): RGBA {
  const a = fg.a;
  if (a >= 1) return { r: fg.r, g: fg.g, b: fg.b, a: 1 };
  return {
    r: Math.round(fg.r * a + bg.r * (1 - a)),
    g: Math.round(fg.g * a + bg.g * (1 - a)),
    b: Math.round(fg.b * a + bg.b * (1 - a)),
    a: 1,
  };
}

function linearChannel(v: number) {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(c: RGBA): number {
  return (
    0.2126 * linearChannel(c.r) +
    0.7152 * linearChannel(c.g) +
    0.0722 * linearChannel(c.b)
  );
}

export function contrastRatio(fg: RGBA, bg: RGBA): number {
  const flatBg =
    bg.a < 1 ? blendOver(bg, { r: 255, g: 255, b: 255, a: 1 }) : bg;
  const flatFg = fg.a < 1 ? blendOver(fg, flatBg) : fg;
  const l1 = relativeLuminance(flatFg);
  const l2 = relativeLuminance(flatBg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export type ContrastGrade = "AAA" | "AA" | "AA large" | "Below 3:1";

export function contrastGrade(ratio: number): ContrastGrade {
  if (ratio >= 7) return "AAA";
  if (ratio >= 4.5) return "AA";
  if (ratio >= 3) return "AA large";
  return "Below 3:1";
}

export function formatRatio(ratio: number): string {
  return `${ratio.toFixed(1)}:1`;
}

// Converts sRGB (0-255) to Björn Ottosson's OKLab perceptual color space.
export function rgbToOklab(c: RGBA): [number, number, number] {
  const r = linearChannel(c.r);
  const g = linearChannel(c.g);
  const b = linearChannel(c.b);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

export function oklabDistance(a: RGBA, b: RGBA): number {
  const [l1, a1, b1] = rgbToOklab(a);
  const [l2, a2, b2] = rgbToOklab(b);
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}

export interface NearestColorMatch {
  token: TokenEntry;
  hex: string;
  value: string;
  distance: number;
}

export function nearestColors(
  query: RGBA,
  tokens: readonly TokenEntry[],
  colorScheme: "light" | "dark",
  limit = 6,
): NearestColorMatch[] {
  const surface =
    colorScheme === "dark"
      ? { r: 17, g: 17, b: 17, a: 1 }
      : { r: 255, g: 255, b: 255, a: 1 };
  const target = query.a < 1 ? blendOver(query, surface) : query;
  const matches: NearestColorMatch[] = [];
  for (const token of tokens) {
    if (token.deprecated || token.kind !== "color") continue;
    const mode = token.modes[colorScheme] ?? token.modes.any;
    if (!mode) continue;
    const parsed = parseColor(mode.value);
    if (!parsed) continue;
    const flat = parsed.a < 1 ? blendOver(parsed, surface) : parsed;
    const distance = oklabDistance(target, flat);
    matches.push({
      token,
      hex: mode.hex ?? mode.value,
      value: mode.value,
      distance,
    });
  }
  const score = (match: NearestColorMatch) =>
    match.distance + (match.token.private ? 0.002 : 0);
  matches.sort((a, b) => {
    const diff = score(a) - score(b);
    if (diff !== 0) return diff;
    const aPriv = a.token.private ? 1 : 0;
    const bPriv = b.token.private ? 1 : 0;
    if (aPriv !== bPriv) return aPriv - bPriv;
    return a.token.name.localeCompare(b.token.name);
  });
  return matches.slice(0, limit);
}
