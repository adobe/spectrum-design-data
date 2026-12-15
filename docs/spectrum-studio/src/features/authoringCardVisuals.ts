// Copyright 2026 Adobe. All rights reserved.
import type { CSSProperties } from "react";
import type { PrimitiveReference } from "./tokens/primitiveReferences";
import {
  createValuePreview,
  shadowValuePreview,
  unavailablePreview,
  type ValuePreviewDescriptor,
  type ValuePreviewKind,
} from "./tokens/valuePreview";

/** How a landing-page card draws a handful of generated values. */
export type CardVisualLayout =
  | "bars"
  | "squares"
  | "corners"
  | "elevation"
  | "swatches"
  | "opacity"
  | "specimens"
  | "icons"
  | "borders";

export interface CardVisualItem {
  id: string;
  label: string;
  preview: ValuePreviewDescriptor;
  appearance?: CSSProperties;
  /** The scale's base value, drawn with emphasis. */
  emphasized?: boolean;
}

export interface CardVisualEntry extends CardVisualItem {
  /** Length relative to the largest shown length, from 0 to 1. */
  ratio?: number;
}

export type CardVisual =
  | {
      status: "ready";
      layout: CardVisualLayout;
      /** Grid columns; absent when the layout draws a single row. */
      columns?: number;
      items: CardVisualEntry[];
      /** Messages for values that could not be drawn. */
      unavailable: string[];
    }
  | { status: "unavailable"; message: string }
  | { status: "empty" };

/** One table decides the card layout for every value kind, for Foundations and Styles alike. */
export const CARD_VISUAL_LAYOUTS: Record<ValuePreviewKind, CardVisualLayout> = {
  color: "swatches",
  "shadow-color": "swatches",
  opacity: "opacity",
  "text-color": "specimens",
  "font-size": "specimens",
  "font-weight": "specimens",
  "font-family": "specimens",
  "line-height": "specimens",
  "icon-size": "icons",
  "icon-color": "icons",
  block: "squares",
  radius: "corners",
  shadow: "elevation",
  "shadow-blur": "elevation",
  "shadow-offset-x": "elevation",
  "shadow-offset-y": "elevation",
  "shadow-spread": "elevation",
  "border-color": "borders",
  "border-width": "borders",
};

export const CARD_VISUAL_LIMIT = 6;

/** Layouts drawn as a grid of their own, with their column count and how many values fit. */
export const CARD_VISUAL_GRIDS: Partial<
  Record<CardVisualLayout, { columns: number; limit: number }>
> = {
  swatches: { columns: 6, limit: 18 },
  opacity: { columns: 5, limit: 10 },
  icons: { columns: 5, limit: 15 },
  specimens: { columns: 3, limit: 6 },
  corners: { columns: 4, limit: 8 },
  elevation: { columns: 3, limit: 6 },
};

const LENGTH_LAYOUTS = new Set<CardVisualLayout>([
  "bars",
  "squares",
  "corners",
  "specimens",
  "icons",
]);

function previewLength(preview: ValuePreviewDescriptor) {
  if (preview.kind === "unavailable") return undefined;
  const value =
    typeof preview.value === "number"
      ? preview.value
      : /^\s*\d/.test(preview.value)
        ? Number.parseFloat(preview.value)
        : Number.NaN;
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}

export function cardVisual(
  items: readonly CardVisualItem[],
  options: { lengthLayout?: "bars" | "squares"; limit?: number } = {},
): CardVisual {
  if (!items.length) return { status: "empty" };
  const unavailable = items.flatMap((item) =>
    item.preview.kind === "unavailable" ? [item.preview.message] : [],
  );
  const first = items.find((item) => item.preview.kind !== "unavailable");
  if (!first || first.preview.kind === "unavailable")
    return { status: "unavailable", message: unavailable[0] };
  const kindLayout = CARD_VISUAL_LAYOUTS[first.preview.kind];
  const layout =
    kindLayout === "squares" && options.lengthLayout
      ? options.lengthLayout
      : kindLayout;
  const matching = items.filter(
    (item) =>
      item.preview.kind !== "unavailable" &&
      CARD_VISUAL_LAYOUTS[item.preview.kind] === kindLayout,
  );
  // Keep the emphasized base value in view, centered where the scale allows.
  const grid = CARD_VISUAL_GRIDS[layout];
  const limit = options.limit ?? grid?.limit ?? CARD_VISUAL_LIMIT;
  const base = matching.findIndex((item) => item.emphasized);
  const start = Math.max(
    0,
    Math.min(base - Math.floor(limit / 2), matching.length - limit),
  );
  const shown = matching.slice(start, start + limit);
  const lengths = LENGTH_LAYOUTS.has(layout)
    ? shown.map((item) => previewLength(item.preview))
    : [];
  const max = Math.max(0, ...lengths.filter((length) => length !== undefined));
  return {
    status: "ready",
    layout,
    ...(grid && { columns: Math.min(grid.columns, shown.length) }),
    items: shown.map((item, index) => {
      const length = lengths[index];
      return length !== undefined && max > 0
        ? { ...item, ratio: length / max }
        : { ...item };
    }),
    unavailable,
  };
}

const FAMILY_PREVIEW_KINDS: Partial<
  Record<PrimitiveReference["family"], ValuePreviewKind>
> = {
  color: "color",
  typography: "font-size",
  spacing: "block",
  size: "block",
  radius: "radius",
};

/** A generated foundation value as a card item; the base of a dimension scale is emphasized. */
export function referenceCardItem(
  reference: PrimitiveReference,
): CardVisualItem {
  const kind = FAMILY_PREVIEW_KINDS[reference.family];
  const preview = reference.error
    ? unavailablePreview(reference.error)
    : reference.family === "elevation"
      ? reference.shadows
        ? shadowValuePreview(reference.shadows)
        : unavailablePreview("Shadow output is unavailable.")
      : kind
        ? createValuePreview(
            kind,
            reference.value,
            typeof reference.value === "number" ? "px" : undefined,
          )
        : unavailablePreview("This foundation has no card preview.");
  return {
    id: reference.id,
    label: reference.name,
    preview,
    ...(reference.index === 0 &&
      ["spacing", "size", "radius", "icons"].includes(reference.family) && {
        emphasized: true,
      }),
  };
}

export function opacityCardItems(
  levels: readonly { id: string; value: number; name?: string }[],
  issues: readonly string[] = [],
): CardVisualItem[] {
  if (issues.length)
    return [
      {
        id: "opacity-issues",
        label: "Opacity",
        preview: unavailablePreview(issues.join(" ")),
      },
    ];
  return levels.map((level) => ({
    id: level.id,
    label: level.name ?? `${Math.round(level.value * 100)}%`,
    preview: createValuePreview("opacity", level.value),
  }));
}

/** One swatch per color role, drawn with the middle color of the role's scale. */
export function colorRoleCardItems(
  roles: readonly { id: string; label: string; ramp?: readonly string[] }[],
): CardVisualItem[] {
  return roles.map((role) => {
    const color = role.ramp?.[Math.floor(role.ramp.length / 2)];
    return {
      id: role.id,
      label: role.label,
      preview: color
        ? createValuePreview("color", color)
        : unavailablePreview(`${role.label} uses an unavailable color scale.`),
    };
  });
}

/** A grid of different icons, all drawn at the scale's base size. */
export function iconCardItems(
  scale:
    | { issue?: string; values: readonly { index: number; value: number }[] }
    | undefined,
  count = CARD_VISUAL_GRIDS.icons?.limit ?? CARD_VISUAL_LIMIT,
): CardVisualItem[] {
  if (!scale) return [];
  if (scale.issue)
    return [
      {
        id: "icon-issue",
        label: "Icons",
        preview: unavailablePreview(scale.issue),
      },
    ];
  const base =
    scale.values.find((value) => value.index === 0) ?? scale.values[0];
  if (!base) return [];
  return Array.from({ length: count }, (_, position) => ({
    id: `icon-${position}`,
    label: `${base.value}px icon`,
    preview: createValuePreview("icon-size", base.value, "px"),
  }));
}
