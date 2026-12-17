// Copyright 2026 Adobe. All rights reserved.
// What each token tier means. Each entry cites its canonical token source.
import type { TokenTier } from "../types";
import type { Explainer } from "./explainers";

const SRC = "packages/design-data/tokens/";

export const TIER_EXPLAINERS: Record<TokenTier, Explainer> = {
  palette: {
    title: "Palette tier",
    body: "Raw color steps such as blue-900. Product UI rarely uses them directly; semantic and alias tokens point at them.",
    source: `${SRC}color-palette.tokens.json`,
  },
  semantic: {
    title: "Semantic tier",
    body: "Colors named for a meaning, such as accent or negative, that point at palette steps.",
    source: `${SRC}semantic-color-palette.tokens.json`,
  },
  alias: {
    title: "Alias tier",
    body: "Colors named for where they go, such as a background or a border. They resolve through semantic and palette tokens and change between light and dark.",
    source: `${SRC}color-aliases.tokens.json`,
  },
  layout: {
    title: "Layout tier",
    body: "Sizes, spacing, corner radii, and border widths, often with separate desktop and mobile values.",
    source: `${SRC}layout.tokens.json`,
  },
  typography: {
    title: "Typography tier",
    body: "Font families, sizes, weights, line heights, and composite type styles.",
    source: `${SRC}typography.tokens.json`,
  },
  icons: {
    title: "Icons tier",
    body: "Icon colors and sizes.",
    source: `${SRC}icons.tokens.json`,
  },
  component: {
    title: "Component tier",
    body: "Values scoped to one component, used only when no shared token fits.",
    source: `${SRC}*-component.tokens.json`,
  },
};
