// Copyright 2026 Adobe. All rights reserved.
import type { StyleKind } from "./styles/model";
import type { PrimitiveReference } from "./tokens/primitiveReferences";

export const FOUNDATION_PAGES = [
  {
    id: "colors",
    label: "Color",
    category: "color",
    description:
      "Color scales and system settings that generate every color token.",
  },
  {
    id: "opacity",
    label: "Opacity",
    category: "opacity",
    description:
      "The opacity scale used for overlays, disabled states and transparency.",
  },
  {
    id: "typography",
    label: "Typography",
    category: "typography",
    description: "Font families, the type scale, line heights and weights.",
  },
  {
    id: "icons",
    label: "Iconography",
    category: "icons",
    description: "Icon sizes generated from the type and size scales.",
  },
  {
    id: "spacing",
    label: "Spacing",
    category: "spacing",
    description: "The spacing scale for gaps and padding.",
  },
  {
    id: "size",
    label: "Sizing",
    category: "size",
    description: "The size scale for components and controls.",
    lengthLayout: "bars",
  },
  {
    id: "radius",
    label: "Corner radius",
    category: "radius",
    description: "The radius scale for rounded corners.",
  },
  {
    id: "elevation",
    label: "Elevation",
    category: "elevation",
    description: "Shadow levels that show how high a surface sits.",
  },
  {
    id: "motion",
    label: "Motion",
    category: "motion",
    description: "Durations and easing curves. Coming soon.",
  },
] as const satisfies readonly {
  id: string;
  label: string;
  category: string;
  description: string;
  lengthLayout?: "bars" | "squares";
}[];

export interface StyleTypePage {
  id: string;
  label: string;
  description: string;
  kind?: StyleKind;
}

/** The Styles card that opens the color roles list instead of a style editor. */
export const COLOR_ROLES_TYPE_ID = "color-roles";
/** The card that opens Styles made of parts, such as Role background. */
export const COMPOSED_STYLES_TYPE_ID = "composed-styles";

export const STYLE_TYPE_PAGES: readonly StyleTypePage[] = [
  {
    id: COLOR_ROLES_TYPE_ID,
    label: "Color roles",
    description:
      "Named roles, such as accent or negative, and the color scale each one uses.",
  },
  {
    id: COMPOSED_STYLES_TYPE_ID,
    label: "Styles",
    description:
      "Combinations of parts, such as a background and its text, linked to existing tokens.",
  },
  {
    id: "backgrounds",
    label: "Backgrounds",
    description: "Background colors for surfaces, containers and controls.",
    kind: "background",
  },
  {
    id: "text",
    label: "Text colors",
    description: "Colors for text in every state and role.",
    kind: "text",
  },
  {
    id: "icons",
    label: "Icon colors",
    description: "Colors for icons in every state and role.",
    kind: "icon",
  },
  {
    id: "borders",
    label: "Borders",
    description: "Border colors and widths.",
    kind: "border",
  },
  {
    id: "shadows",
    label: "Shadows",
    description: "Shadow styles built from the elevation scale.",
    kind: "shadow",
  },
  {
    id: "details",
    label: "Focus and visual details",
    description: "Focus indicators and other visual details.",
    kind: "color",
  },
  {
    id: "gradients",
    label: "Gradient positions",
    description: "Not yet supported by the Styles model.",
  },
];

export function styleTypeForKind(kind: StyleKind) {
  return STYLE_TYPE_PAGES.find((type) => type.kind === kind);
}

export function stylesInType<Recipe extends { kind: StyleKind }>(
  recipes: readonly Recipe[],
  typeId: string,
) {
  const type = STYLE_TYPE_PAGES.find((entry) => entry.id === typeId);
  return type?.kind
    ? recipes.filter((recipe) => recipe.kind === type.kind)
    : [];
}

/** Rows that draw a style's default look in one mode: default variants, no output override and one color family. */
export function defaultStyleRows<
  Row extends {
    recipeId: string;
    modeKey: string;
    outputId?: string;
    optionIds: readonly string[];
    property: string;
    familyId?: string;
  },
>(
  rows: readonly Row[],
  recipe: {
    id: string;
    options: readonly { kind: string; defaultOptionId?: string }[];
  },
  modeKey: string,
) {
  const defaults = new Set(
    recipe.options.flatMap((option) =>
      option.kind === "variant" && option.defaultOptionId
        ? [option.defaultOptionId]
        : [],
    ),
  );
  const matching = rows.filter(
    (row) =>
      row.recipeId === recipe.id &&
      row.modeKey === modeKey &&
      !row.outputId &&
      row.optionIds.every((id) => defaults.has(id)),
  );
  const family = matching.find((row) => row.property === "color")?.familyId;
  return matching.filter((row) => !row.familyId || row.familyId === family);
}

export function foundationSamples(
  references: readonly PrimitiveReference[],
  category: string,
  limit = 3,
) {
  const candidates = references.filter(
    (reference) =>
      reference.family === category &&
      !reference.hidden &&
      (category !== "typography" ||
        (reference.metricId === "font-size" &&
          typeof reference.value === "number")),
  );
  const firstSource = candidates[0]?.sourceId;
  return candidates
    .filter((reference) => reference.sourceId === firstSource)
    .slice(0, limit);
}

export function authoringReferencePage(
  href: string,
  section?: "concepts" | "structures",
) {
  const page = href.replace(/^#/, "");
  return page === "design"
    ? section === "concepts"
      ? "styles"
      : "structures"
    : page;
}
