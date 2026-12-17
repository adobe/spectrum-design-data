// Copyright 2026 Adobe. All rights reserved.
// Pure filters and groupings over generated/tokens.json for the Tokens sheet and search.
import type {
  ModeValue,
  TokenEntry,
  TokenJob,
  TokenMode,
  TokenTier,
  UsageIndex,
} from "../types.ts";
import {
  colorsEqual,
  parseColor,
  parseColorQuery,
  type RGBA,
} from "./colorMath.ts";

// Semantic and alias tokens appear first; internal palette tokens appear last.
export const TIER_ORDER: TokenTier[] = [
  "alias",
  "semantic",
  "layout",
  "typography",
  "icons",
  "component",
  "palette",
];

export const TIER_LABEL: Record<TokenTier, string> = {
  palette: "Palette",
  semantic: "Semantic",
  alias: "Alias",
  layout: "Layout",
  typography: "Typography",
  icons: "Icons",
  component: "Component",
};

export const JOB_ORDER: TokenJob[] = [
  "color",
  "typography",
  "space",
  "shape",
  "shadow",
  "opacity",
];

export const JOB_LABEL: Record<TokenJob, string> = {
  color: "Colors",
  typography: "Typography",
  space: "Space & size",
  shape: "Corners & borders",
  shadow: "Shadows",
  opacity: "Opacity",
};

export const KIND_LABEL: Record<string, string> = {
  color: "Color",
  dimension: "Dimension",
  number: "Number",
  typography: "Type",
  shadow: "Shadow",
};

export const MODE_LABEL: Record<TokenMode, string> = {
  light: "Light",
  dark: "Dark",
  desktop: "Desktop",
  mobile: "Mobile",
  any: "Value",
};

// Plain-English design synonyms so newcomers can search "error text" or "rounded" and find Spectrum terms.
export const SEARCH_SYNONYMS: Record<string, readonly string[]> = {
  error: ["negative"],
  danger: ["negative"],
  destructive: ["negative"],
  success: ["positive"],
  valid: ["positive"],
  warning: ["notice"],
  caution: ["notice"],
  info: ["informative"],
  rounded: ["corner-radius"],
  radius: ["corner-radius"],
  roundness: ["corner-radius"],
  stroke: ["border-width", "thickness"],
  text: ["content", "font", "body", "heading", "title"],
  elevation: ["drop-shadow", "elevated", "layer"],
  shadow: ["drop-shadow"],
  space: ["spacing", "gap", "padding"],
  surface: ["background", "layer"],
};

export const modesOf = (t: TokenEntry) => Object.keys(t.modes) as TokenMode[];

// The mode a token shows first: the page theme for colors, desktop for sizes.
export function primaryMode(
  t: TokenEntry,
  colorScheme: "light" | "dark",
): TokenMode {
  if (t.modes[colorScheme]) return colorScheme;
  if (t.modes.desktop) return "desktop";
  return modesOf(t)[0];
}

export function fontWeightToCss(
  weight: string | undefined,
): number | string | undefined {
  if (!weight) return undefined;
  const map: Record<string, number> = {
    light: 300,
    regular: 400,
    medium: 500,
    "semi-bold": 600,
    bold: 700,
    "extra-bold": 800,
    black: 900,
  };
  return map[weight.toLowerCase()] ?? weight;
}

// Short single-line label for list rows, search hits, and sibling chips so composite values never crush names.
export function compactModeLabel(
  mode: ModeValue,
  format: "hex" | "rgb" = "hex",
): string {
  if (mode.shadow) return `${mode.shadow.length} layers`;
  if (mode.typeStyle)
    return `${mode.typeStyle.fontSize.value} · ${mode.typeStyle.fontWeight.value}`;
  return format === "hex" && mode.hex ? mode.hex : mode.value;
}

// Keep rgb()/rgba() intact as one term and preserve `#` on hex queries so all-digit colors
// like #000000 and #111111 are never mistaken for numbers.
export function normalizeQuery(query: string) {
  return (query.toLowerCase().match(/rgba?\([^)]*\)|[^\s,]+/g) ?? [])
    .map((term) =>
      /^rgba?\(/.test(term) ? term.replace(/\s+/g, " ").trim() : term,
    )
    .filter(Boolean);
}

function allModeValues(t: TokenEntry): ModeValue[] {
  const list = Object.values(t.modes);
  if (t.wireframe) list.push(t.wireframe);
  return list;
}

const haystacks = new WeakMap<TokenEntry, string>();
const parsedColors = new WeakMap<TokenEntry, RGBA[]>();

function tokenColors(t: TokenEntry): RGBA[] {
  let list = parsedColors.get(t);
  if (list === undefined) {
    list = [];
    if (t.kind === "color") {
      for (const m of allModeValues(t)) {
        const parsed = parseColor(m.value) ?? parseColor(m.hex);
        if (parsed) list.push(parsed);
      }
    }
    parsedColors.set(t, list);
  }
  return list;
}

export function haystack(t: TokenEntry) {
  let text = haystacks.get(t);
  if (text === undefined) {
    const values = allModeValues(t).flatMap((m) => [
      m.value.toLowerCase(),
      m.value.replace(/\s+/g, "").toLowerCase(),
      m.hex ? m.hex.toLowerCase() : "",
      m.hex ? m.hex.slice(1).toLowerCase() : "",
      /^-?[\d.]+px$/.test(m.value) ? m.value.slice(0, -2) : "",
      ...m.chain,
    ]);
    text = [
      t.name,
      t.tier,
      t.kind,
      t.component ?? "",
      t.description ?? "",
      t.deprecated?.renamed ?? "",
      ...values,
    ]
      .join(" ")
      .toLowerCase();
    haystacks.set(t, text);
  }
  return text;
}

// Match colors by parsed RGBA, explicit px values strictly as px, bare numbers by exact value
// or whole hyphen-delimited name segment, and keywords against the token haystack and synonyms.
export function termMatches(t: TokenEntry, term: string) {
  const color = parseColorQuery(term);
  if (color) {
    return tokenColors(t).some((candidate) => colorsEqual(candidate, color));
  }
  if (/^#[0-9a-f]{1,8}$/.test(term)) {
    return allModeValues(t).some((m) => m.hex?.toLowerCase().startsWith(term));
  }
  if (/^-?[\d.]+px$/.test(term)) {
    return allModeValues(t).some((m) => m.value.toLowerCase() === term);
  }
  if (/^-?[\d.]+$/.test(term)) {
    return (
      allModeValues(t).some(
        (m) => m.value === `${term}px` || m.value === term,
      ) || t.name.split("-").includes(term)
    );
  }
  const text = haystack(t);
  if (text.includes(term)) return true;
  const aliases = SEARCH_SYNONYMS[term];
  return aliases ? aliases.some((alt) => text.includes(alt)) : false;
}

export interface Filter {
  query?: string;
  job?: string;
  kind?: string;
  tier?: string;
  component?: string;
  hidePrivate?: boolean;
  deprecated?: boolean;
}

export function filterTokens(
  tokens: readonly TokenEntry[],
  filter: Filter,
  usage?: UsageIndex,
) {
  const terms = normalizeQuery(filter.query ?? "");
  return tokens.filter((t) => {
    if (t.deprecated && !filter.deprecated) return false;
    if (t.private && filter.hidePrivate && filter.tier !== "palette")
      return false;
    if (filter.job && t.job !== filter.job) return false;
    if (filter.kind && t.kind !== filter.kind) return false;
    if (filter.tier && t.tier !== filter.tier) return false;
    if (
      filter.component &&
      t.component !== filter.component &&
      !usage?.[t.name]?.usedBy.some((u) => u.component === filter.component)
    )
      return false;
    return terms.every((term) => termMatches(t, term));
  });
}

export function groupByTier(tokens: readonly TokenEntry[]) {
  return TIER_ORDER.map((tier) => ({
    tier,
    tokens: tokens.filter((t) => t.tier === tier),
  })).filter((g) => g.tokens.length > 0);
}

const STEP = /^(.*?)-(\d+)$/;

// Color families from the palette tier, each in scale order (blue-100 to blue-1600).
export function ramps(tokens: readonly TokenEntry[]) {
  const families = new Map<string, TokenEntry[]>();
  for (const t of tokens) {
    if (t.tier !== "palette" || t.kind !== "color" || t.deprecated) continue;
    const match = STEP.exec(t.name);
    if (!match) continue;
    const list = families.get(match[1]) ?? [];
    list.push(t);
    families.set(match[1], list);
  }
  return [...families.entries()]
    .filter(([, list]) => list.length >= 3)
    .map(([family, list]) => ({
      family,
      steps: list.sort(
        (a, b) => Number(STEP.exec(a.name)![2]) - Number(STEP.exec(b.name)![2]),
      ),
    }))
    .sort((a, b) => a.family.localeCompare(b.family));
}

export const rampOf = (tokens: readonly TokenEntry[], family: string) =>
  ramps(tokens).find((r) => r.family === family)?.steps ?? [];

const LAYER_ORDER = [
  "background-pasteboard-color",
  "background-base-color",
  "background-layer-1-color",
  "background-layer-2-color",
  "background-elevated-color",
];

export interface ColorGalleryData {
  layers: TokenEntry[];
  semanticRamps: { family: string; steps: TokenEntry[] }[];
  semanticSingles: TokenEntry[];
  adaptiveRamps: { family: string; steps: TokenEntry[] }[];
  staticRamps: { family: string; steps: TokenEntry[] }[];
}

// Organizes any filtered slice of color tokens into layers, semantic roles, adaptive ramps, and static ramps.
export function colorGallery(tokens: readonly TokenEntry[]): ColorGalleryData {
  const colors = tokens.filter((t) => t.kind === "color");
  const byName = new Map(colors.map((t) => [t.name, t]));
  const layers = LAYER_ORDER.map((n) => byName.get(n)).filter(
    (t): t is TokenEntry => Boolean(t),
  );

  const semMap = new Map<string, TokenEntry[]>();
  const semanticSingles: TokenEntry[] = [];
  for (const t of colors) {
    if (t.tier !== "semantic") continue;
    const match = STEP.exec(t.name);
    if (match) {
      let bucket = semMap.get(match[1]);
      if (!bucket) {
        bucket = [];
        semMap.set(match[1], bucket);
      }
      bucket.push(t);
    } else semanticSingles.push(t);
  }
  const semanticRamps = [...semMap.entries()]
    .map(([family, list]) => ({
      family,
      steps: list.sort(
        (a, b) => Number(STEP.exec(a.name)![2]) - Number(STEP.exec(b.name)![2]),
      ),
    }))
    .sort((a, b) => a.family.localeCompare(b.family));

  const palMap = new Map<string, TokenEntry[]>();
  for (const t of colors) {
    if (t.tier !== "palette") continue;
    const match = STEP.exec(t.name);
    if (!match) continue;
    let bucket = palMap.get(match[1]);
    if (!bucket) {
      bucket = [];
      palMap.set(match[1], bucket);
    }
    bucket.push(t);
  }
  const adaptiveRamps: { family: string; steps: TokenEntry[] }[] = [];
  const staticRamps: { family: string; steps: TokenEntry[] }[] = [];
  for (const [family, list] of [...palMap.entries()].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    const steps = list.sort(
      (a, b) => Number(STEP.exec(a.name)![2]) - Number(STEP.exec(b.name)![2]),
    );
    if (steps.every((s) => s.modes.light && s.modes.dark))
      adaptiveRamps.push({ family, steps });
    else staticRamps.push({ family, steps });
  }
  return { layers, semanticRamps, semanticSingles, adaptiveRamps, staticRamps };
}

export interface SizeGalleryData {
  radii: TokenEntry[];
  strokes: TokenEntry[];
  icons: TokenEntry[];
  spacing: TokenEntry[];
  heights: TokenEntry[];
  widths: TokenEntry[];
  maxWidthPx: number;
}

// Organizes foundation dimensions (plus matched component dimensions when filtered) into shape-faithful bands.
export function sizeGallery(
  tokens: readonly TokenEntry[],
  includeComponent = false,
): SizeGalleryData {
  const radii: TokenEntry[] = [];
  const strokes: TokenEntry[] = [];
  const icons: TokenEntry[] = [];
  const spacing: TokenEntry[] = [];
  const heights: TokenEntry[] = [];
  const widths: TokenEntry[] = [];

  const pxValue = (t: TokenEntry) =>
    pxOf((t.modes.desktop ?? t.modes.any)?.value);
  const sortByPx = (list: TokenEntry[]) =>
    list.sort(
      (a, b) =>
        (pxValue(a) ?? 9999) - (pxValue(b) ?? 9999) ||
        a.name.localeCompare(b.name),
    );

  for (const t of tokens) {
    if (!includeComponent && t.tier === "component") continue;
    if (t.name.includes("corner-radius") || t.name.includes("rounding")) {
      radii.push(t);
      continue;
    }
    if (t.kind !== "dimension") continue;
    const px = pxValue(t);
    if (px === undefined) continue;
    if (
      t.name.includes("border-width") ||
      t.name.includes("thickness") ||
      t.name.includes("outline-width")
    ) {
      strokes.push(t);
    } else if (
      t.name.includes("workflow-icon") ||
      t.name.includes("icon-size")
    ) {
      icons.push(t);
    } else if (
      t.name.includes("spacing") ||
      t.name.includes("gap") ||
      t.name.includes("padding") ||
      t.name.includes("-to-")
    ) {
      spacing.push(t);
    } else if (t.name.includes("height") && !t.name.includes("line-height")) {
      heights.push(t);
    } else {
      widths.push(t);
    }
  }

  sortByPx(radii);
  sortByPx(strokes);
  sortByPx(icons);
  sortByPx(spacing);
  sortByPx(heights);
  sortByPx(widths);

  const maxWidthPx = Math.max(
    160,
    ...widths.map((t) => Math.abs(pxValue(t) ?? 0)),
  );
  return { radii, strokes, icons, spacing, heights, widths, maxWidthPx };
}

export interface TypeGalleryData {
  scale: TokenEntry[];
  roles: { role: string; latin: TokenEntry[]; cjk: TokenEntry[] }[];
  composites: TokenEntry[];
  weightsAndLines: TokenEntry[];
}

const ROLE_PREFIXES = [
  ["heading", "Heading"],
  ["title", "Title"],
  ["body", "Body"],
  ["detail", "Detail"],
  ["code", "Code"],
] as const;

export function typeGallery(tokens: readonly TokenEntry[]): TypeGalleryData {
  const typeTokens = tokens.filter(
    (t) => t.kind === "typography" || t.job === "typography",
  );
  const pxVal = (t: TokenEntry) =>
    pxOf((t.modes.desktop ?? t.modes.any)?.value) ?? 0;
  const scale = typeTokens
    .filter((t) => /^font-size-\d+$/.test(t.name))
    .sort((a, b) => pxVal(a) - pxVal(b));
  const compositePxVal = (t: TokenEntry) =>
    pxOf((t.modes.desktop ?? t.modes.any)?.typeStyle?.fontSize.value) ??
    pxVal(t);
  const composites = typeTokens
    .filter((t) => Boolean((t.modes.desktop ?? t.modes.any)?.typeStyle))
    .sort(
      (a, b) =>
        compositePxVal(a) - compositePxVal(b) || a.name.localeCompare(b.name),
    );
  const roles = ROLE_PREFIXES.map(([prefix, label]) => {
    const latin = typeTokens
      .filter(
        (t) =>
          t.name.startsWith(`${prefix}-size-`) && !t.name.includes("-cjk-"),
      )
      .sort((a, b) => pxVal(a) - pxVal(b));
    const cjk = typeTokens
      .filter((t) => t.name.startsWith(`${prefix}-cjk-size-`))
      .sort((a, b) => pxVal(a) - pxVal(b));
    return { role: label, latin, cjk };
  }).filter((r) => r.latin.length > 0 || r.cjk.length > 0);

  const weightsAndLines = typeTokens
    .filter(
      (t) =>
        t.name.includes("font-weight") ||
        t.name.includes("font-family") ||
        t.name.includes("line-height") ||
        t.name.includes("font-style"),
    )
    .filter((t) => t.tier !== "component" || t.name.endsWith("-line-height"))
    .sort((a, b) => a.name.localeCompare(b.name));

  return { scale, roles, composites, weightsAndLines };
}

export const pxOf = (value: string | undefined) => {
  const match = /^(-?[\d.]+)px$/.exec(value ?? "");
  return match ? Number(match[1]) : undefined;
};

// Dimension families from the foundation tiers, for the to-scale view.
export function scales(tokens: readonly TokenEntry[]) {
  const families = new Map<string, TokenEntry[]>();
  for (const t of tokens) {
    if (t.kind !== "dimension" || t.tier === "component" || t.deprecated)
      continue;
    const desktop = pxOf((t.modes.desktop ?? t.modes.any)?.value);
    if (desktop === undefined) continue;
    const family =
      STEP.exec(t.name)?.[1] ??
      t.name.replace(
        /-(2x-small|extra-small|small|medium|large|extra-large|2x-large|3x-large)$/,
        "",
      );
    const list = families.get(family) ?? [];
    list.push(t);
    families.set(family, list);
  }
  const value = (t: TokenEntry) =>
    pxOf((t.modes.desktop ?? t.modes.any)?.value) ?? 0;
  return [...families.entries()]
    .filter(([, list]) => list.length >= 3)
    .map(([family, list]) => ({
      family,
      steps: list.sort(
        (a, b) => value(a) - value(b) || a.name.localeCompare(b.name),
      ),
    }))
    .sort((a, b) => a.family.localeCompare(b.family));
}

const STATE_ORDER = [
  "default",
  "hover",
  "down",
  "key-focus",
  "keyboard-focus",
  "focus",
  "disabled",
] as const;
const STATE_LABELS: Record<string, string> = {
  default: "Default",
  hover: "Hover",
  down: "Down",
  "key-focus": "Key focus",
  "keyboard-focus": "Key focus",
  focus: "Focus",
  disabled: "Disabled",
};
const STATE_RE =
  /^(.+?)-(key-focus|keyboard-focus|default|hover|down|focus|disabled)$/;

const SIZE_ORDER = [
  "3x-small",
  "2x-small",
  "extra-small",
  "small",
  "medium",
  "large",
  "extra-large",
  "2x-large",
  "3x-large",
  "4x-large",
  "xxxs",
  "xxs",
  "xs",
  "s",
  "m",
  "l",
  "xl",
  "xxl",
  "xxxl",
  "xxxxl",
] as const;
const SIZE_RE =
  /^(.+?)-(3x-small|2x-small|extra-small|small|medium|large|extra-large|2x-large|3x-large|4x-large|xxxs|xxs|xs|s|m|l|xl|xxl|xxxl|xxxxl)$/;

export interface SiblingGroup {
  kind: "state" | "size" | "ramp";
  label: string;
  items: { label: string; token: TokenEntry }[];
}

// Finds sibling states (default/hover/down/key-focus), sizes (small..3x-large), or ramp steps.
export function siblingGroup(
  token: TokenEntry,
  tokens: readonly TokenEntry[],
): SiblingGroup | null {
  const live = tokens.filter((t) => !t.deprecated);
  const stateMatch = STATE_RE.exec(token.name);
  if (stateMatch) {
    const stem = stateMatch[1];
    const items = live
      .map((t) => {
        const m = STATE_RE.exec(t.name);
        return m && m[1] === stem ? { key: m[2], token: t } : null;
      })
      .filter((x): x is { key: string; token: TokenEntry } => Boolean(x))
      .sort(
        (a, b) =>
          STATE_ORDER.indexOf(a.key as (typeof STATE_ORDER)[number]) -
          STATE_ORDER.indexOf(b.key as (typeof STATE_ORDER)[number]),
      )
      .map((x) => ({ label: STATE_LABELS[x.key] ?? x.key, token: x.token }));
    if (items.length >= 2)
      return { kind: "state", label: "Sibling states", items };
  }

  const sizeMatch = SIZE_RE.exec(token.name);
  if (sizeMatch) {
    const stem = sizeMatch[1];
    const items = live
      .map((t) => {
        const m = SIZE_RE.exec(t.name);
        return m && m[1] === stem ? { key: m[2], token: t } : null;
      })
      .filter((x): x is { key: string; token: TokenEntry } => Boolean(x))
      .sort(
        (a, b) =>
          SIZE_ORDER.indexOf(a.key as (typeof SIZE_ORDER)[number]) -
          SIZE_ORDER.indexOf(b.key as (typeof SIZE_ORDER)[number]),
      )
      .map((x) => ({ label: x.key.replace(/-/g, " "), token: x.token }));
    if (items.length >= 2)
      return { kind: "size", label: "Sibling sizes", items };
  }

  const stepMatch = STEP.exec(token.name);
  if (stepMatch) {
    const stem = stepMatch[1];
    const items = live
      .map((t) => {
        const m = STEP.exec(t.name);
        return m && m[1] === stem
          ? { step: Number(m[2]), label: m[2], token: t }
          : null;
      })
      .filter((x): x is { step: number; label: string; token: TokenEntry } =>
        Boolean(x),
      )
      .sort((a, b) => a.step - b.step)
      .map((x) => ({ label: x.label, token: x.token }));
    if (items.length >= 2)
      return { kind: "ramp", label: `Scale steps in ${stem}`, items };
  }

  return null;
}
