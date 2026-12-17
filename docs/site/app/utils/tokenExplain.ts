// Copyright 2026 Adobe. All rights reserved.
// Registry-backed token name decoding, plain-English summaries, and specimen classification.
import type { TokenEntry, TokenTerm, TokenTerms } from "../types.ts";

export interface DecodedPart {
  text: string;
  roleLabel: string;
  term?: TokenTerm;
}

const CATEGORY_LABEL: Record<TokenTerm["category"], string> = {
  role: "Meaning",
  family: "Color family",
  object: "Where",
  property: "Property",
  state: "When",
  size: "Size",
  structure: "Structure",
  concept: "Concept",
};

const EXTRA_PHRASES: Record<string, { roleLabel: string; note: string }> = {
  "background-color": {
    roleLabel: "Property",
    note: "Fill color applied behind an element.",
  },
  "content-color": {
    roleLabel: "Property",
    note: "Foreground color for text or icons.",
  },
  "border-color": {
    roleLabel: "Property",
    note: "Color of an outline or stroke.",
  },
  "icon-color": { roleLabel: "Property", note: "Foreground color of an icon." },
  "font-size": {
    roleLabel: "Property",
    note: "Text size for a type role or scale step.",
  },
  "font-weight": { roleLabel: "Property", note: "Thickness of letterforms." },
  "font-family": {
    roleLabel: "Property",
    note: "Typeface stack used to render text.",
  },
  "font-style": {
    roleLabel: "Property",
    note: "Normal or italic text posture.",
  },
  "line-height": {
    roleLabel: "Property",
    note: "Vertical rhythm between lines of text.",
  },
  "letter-spacing": {
    roleLabel: "Property",
    note: "Horizontal tracking between characters.",
  },
  "corner-radius": {
    roleLabel: "Property",
    note: "Corner roundness in pixels or ratio.",
  },
  "border-width": {
    roleLabel: "Property",
    note: "Stroke thickness for borders and frames.",
  },
  "drop-shadow": {
    roleLabel: "Effect",
    note: "Layered shadow that lifts floating surfaces.",
  },
  "focus-indicator": {
    roleLabel: "Where",
    note: "Visible keyboard focus ring for accessibility.",
  },
  "workflow-icon": {
    roleLabel: "Where",
    note: "Standard Spectrum UI icon sizing.",
  },
  static: {
    roleLabel: "Modifier",
    note: "Stays the same color in both light and dark themes.",
  },
  subtle: {
    roleLabel: "Modifier",
    note: "Low-emphasis tinted surface or accent.",
  },
  cjk: {
    roleLabel: "Script",
    note: "Adjusted sizing or rhythm for Chinese, Japanese, and Korean text.",
  },
  emphasized: {
    roleLabel: "Modifier",
    note: "Higher visual prominence than the standard variant.",
  },
  compact: {
    roleLabel: "Modifier",
    note: "Tighter spacing for dense layouts.",
  },
  quiet: {
    roleLabel: "Modifier",
    note: "Low-chrome appearance without a resting background fill.",
  },
  transparent: {
    roleLabel: "Modifier",
    note: "Semi-transparent color using alpha blending.",
  },
  layer: {
    roleLabel: "Surface",
    note: "Named elevation surface in Spectrum background layering.",
  },
  pasteboard: {
    roleLabel: "Surface",
    note: "Deepest canvas background behind document pages.",
  },
  elevated: {
    roleLabel: "Surface",
    note: "Floating layer such as a popover, menu, or dialog.",
  },
  full: {
    roleLabel: "Scale step",
    note: "Full pill rounding (50 percent radius).",
  },
};

const KNOWN_COMPOUNDS = [
  "transparent-static-black",
  "transparent-static-white",
  "transparent-neutral-inverse",
  "transparent-neutral",
  "transparent-black",
  "transparent-white",
  "padding-horizontal",
  "padding-vertical",
  "background-color",
  "content-color",
  "border-color",
  "icon-color",
  "corner-radius",
  "border-width",
  "drop-shadow",
  "focus-indicator",
  "workflow-icon",
  "line-height",
  "letter-spacing",
  "font-family",
  "font-weight",
  "font-style",
  "font-size",
  "minimum-width",
  "maximum-width",
  "minimum-height",
  "maximum-height",
  "keyboard-focus",
  "key-focus",
  "extra-small",
  "extra-large",
  "2x-small",
  "3x-small",
  "2x-large",
  "3x-large",
  "4x-large",
  "static-blue",
  "static-chartreuse",
  "static-cyan",
  "static-fuchsia",
  "static-green",
  "static-indigo",
  "static-magenta",
  "static-orange",
  "static-purple",
  "static-red",
  "static-turquoise",
  "aspect-ratio",
  "text-transform",
  "text-align",
  "drop-target",
];

// Splits a Spectrum token name left-to-right into labeled anatomy parts backed by registry terms.
export function decodeTokenName(
  token: TokenEntry,
  terms: TokenTerms,
): DecodedPart[] {
  const words = token.name.split("-");
  const parts: DecodedPart[] = [];
  let i = 0;

  // Match the component prefix first when this token is scoped to a specific component.
  if (token.component) {
    const compWords = token.component.split("-");
    if (words.slice(0, compWords.length).join("-") === token.component) {
      parts.push({
        text: token.component,
        roleLabel: "Component",
        term: {
          label: token.component.replace(/-/g, " "),
          description: `Scoped specifically to the ${token.component.replace(/-/g, " ")} component.`,
          category: "concept",
          source: "token component scope",
        },
      });
      i = compWords.length;
    }
  }

  while (i < words.length) {
    let matched = false;
    for (let len = Math.min(4, words.length - i); len >= 2; len--) {
      const candidate = words.slice(i, i + len).join("-");
      const reg = terms[candidate];
      const extra = EXTRA_PHRASES[candidate];
      if (KNOWN_COMPOUNDS.includes(candidate) && (reg || extra)) {
        parts.push({
          text: candidate,
          roleLabel: reg ? CATEGORY_LABEL[reg.category] : extra!.roleLabel,
          term:
            reg ??
            (extra
              ? {
                  label: candidate.replace(/-/g, " "),
                  description: extra.note,
                  category: "concept",
                  source: "Spectrum naming taxonomy",
                }
              : undefined),
        });
        i += len;
        matched = true;
        break;
      }
    }
    if (matched) continue;

    const word = words[i];
    if (/^\d+$/.test(word)) {
      parts.push({
        text: word,
        roleLabel: "Scale step",
        term: {
          label: `Step ${word}`,
          description:
            "Numeric position along a graduated Spectrum ramp. Higher numbers indicate stronger contrast, larger spacing, or bigger sizes.",
          category: "size",
          source: "registry/scale-values.json",
        },
      });
      i++;
      continue;
    }

    const reg = terms[word];
    const extra = EXTRA_PHRASES[word];
    if (reg) {
      parts.push({
        text: word,
        roleLabel: CATEGORY_LABEL[reg.category],
        term: reg,
      });
    } else if (extra) {
      parts.push({
        text: word,
        roleLabel: extra.roleLabel,
        term: {
          label: word,
          description: extra.note,
          category: "concept",
          source: "Spectrum naming taxonomy",
        },
      });
    } else {
      parts.push({ text: word, roleLabel: "Qualifier" });
    }
    i++;
  }
  return parts;
}

const SURFACE_LAYERS = new Set([
  "background-pasteboard-color",
  "background-base-color",
  "background-layer-1-color",
  "background-layer-2-color",
  "background-elevated-color",
]);

export type SpecimenKind =
  | "surface-layer"
  | "background-color"
  | "content-color"
  | "border-color"
  | "palette-color"
  | "shadow"
  | "typography"
  | "radius"
  | "stroke"
  | "opacity"
  | "dimension"
  | "number";

export function specimenKindOf(token: TokenEntry): SpecimenKind {
  if (token.kind === "shadow") return "shadow";
  if (token.kind === "typography") return "typography";
  if (token.kind === "color") {
    if (SURFACE_LAYERS.has(token.name)) return "surface-layer";
    if (token.tier === "palette") return "palette-color";
    if (
      token.name.includes("background") ||
      token.name.includes("well") ||
      token.name.includes("fill")
    )
      return "background-color";
    if (
      token.name.includes("border") ||
      token.name.includes("outline") ||
      token.name.includes("focus-indicator")
    )
      return "border-color";
    if (
      token.name.includes("content") ||
      token.name.includes("icon") ||
      token.name.includes("text") ||
      token.name.includes("label")
    )
      return "content-color";
    return "palette-color";
  }
  if (token.name.includes("corner-radius") || token.name.includes("rounding"))
    return "radius";
  if (
    token.name.includes("border-width") ||
    token.name.includes("thickness") ||
    token.name.includes("outline-width")
  )
    return "stroke";
  if (token.name.includes("opacity")) return "opacity";
  if (token.kind === "dimension") return "dimension";
  return "number";
}

function modeDeltaSentence(token: TokenEntry): string {
  if (token.modes.light && token.modes.dark) {
    const l = token.modes.light.hex ?? token.modes.light.value;
    const d = token.modes.dark.hex ?? token.modes.dark.value;
    if (token.kind === "shadow") {
      return "Shadow layers darken automatically in dark mode so elevation stays visible on dark surfaces.";
    }
    return l === d
      ? `Resolves to ${l} in both light and dark modes.`
      : `Adapts from ${l} in light mode to ${d} in dark mode.`;
  }
  if (token.modes.desktop && token.modes.mobile) {
    const d = token.modes.desktop.typeStyle
      ? token.modes.desktop.typeStyle.fontSize.value
      : token.modes.desktop.value;
    const m = token.modes.mobile.typeStyle
      ? token.modes.mobile.typeStyle.fontSize.value
      : token.modes.mobile.value;
    return d === m
      ? `Resolves to ${d} on both desktop and mobile.`
      : `Adapts from ${d} on desktop to ${m} on mobile for touch comfort.`;
  }
  const anyVal = token.modes.any?.hex ?? token.modes.any?.value;
  return anyVal
    ? `Stays fixed at ${anyVal} across themes and device scales.`
    : "";
}

// Generates a factual plain-English summary when upstream provides no `description`.
export function explainToken(token: TokenEntry, terms: TokenTerms): string {
  if (token.description) return token.description;
  const parts = decodeTokenName(token, terms);
  const delta = modeDeltaSentence(token);
  const sk = specimenKindOf(token);

  if (sk === "surface-layer") {
    const label = token.name
      .replace(/^background-/, "")
      .replace(/-color$/, "")
      .replace(/-/g, " ");
    return `Background surface for the ${label} elevation layer. ${delta}`;
  }
  if (sk === "shadow") {
    const layers = token.modes.light?.shadow?.length ?? 3;
    return `${layers}-layer drop shadow for elevated or dragged UI surfaces. ${delta}`;
  }
  if (sk === "typography") {
    if (token.modes.desktop?.typeStyle || token.modes.any?.typeStyle) {
      return `Composite text style bundling font family, size, weight, tracking, and line height. ${delta}`;
    }
    if (token.name.includes("font-size") || token.name.includes("-size-")) {
      return `Typography size token controlling text height. ${delta}`;
    }
    return `Typography token defining text appearance. ${delta}`;
  }
  if (sk === "palette-color") {
    const family = parts
      .find((p) => p.roleLabel === "Color family")
      ?.text.replace(/-/g, " ");
    const step = parts.find((p) => p.roleLabel === "Scale step")?.text;
    if (family && step) {
      const scope = token.private ? "Internal palette swatch" : "Color swatch";
      return `${scope} at step ${step} of the ${family} ramp. ${delta}`;
    }
    return `Color token in Spectrum's ${token.tier} layer. ${delta}`;
  }
  if (
    sk === "background-color" ||
    sk === "content-color" ||
    sk === "border-color"
  ) {
    const role = parts.find((p) => p.roleLabel === "Meaning")?.text;
    const state = parts
      .find((p) => p.roleLabel === "When")
      ?.text?.replace(/-/g, " ");
    const surface =
      sk === "background-color"
        ? "Background color"
        : sk === "content-color"
          ? "Text and icon color"
          : "Border color";
    const roleClause = role
      ? ` for ${role} elements`
      : token.component
        ? ` for ${token.component.replace(/-/g, " ")}`
        : "";
    const stateClause =
      state && state !== "default" ? ` in the ${state} state` : "";
    return `${surface}${roleClause}${stateClause}. ${delta}`;
  }
  if (sk === "radius")
    return `Corner rounding token shaping element edges. ${delta}`;
  if (sk === "stroke")
    return `Stroke thickness token for borders, dividers, or focus rings. ${delta}`;
  if (sk === "opacity")
    return `Transparency level token controlling how much background shows through. ${delta}`;
  if (token.component) {
    return `Dimension token scoped to ${token.component.replace(/-/g, " ")}. ${delta}`;
  }
  return `Shared ${token.tier} token in Spectrum 2. ${delta}`;
}
