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

/** The Appearance tab that lists color roles instead of a card grid. */
export const COLOR_ROLES_TYPE_ID = "color-roles";
/** The Appearance tab that lists Styles made of parts, such as Role background. */
export const COMPOSED_STYLES_TYPE_ID = "composed-styles";
/** Registry category "Style" and its term "text style", which mark a text bundle such as Body. */
export const STYLE_CATEGORY_ID = "6248662b-d1a7-45e1-b89d-521c08eea9b5";
export const TEXT_STYLE_TERM_ID = "6cf4a527-1290-4860-91eb-6599eda973ed";

export const APPEARANCE_TABS = [
  {
    id: COLOR_ROLES_TYPE_ID,
    label: "Color roles",
    description:
      "Named roles, such as accent or negative, and the color scale each one uses.",
  },
  {
    id: "attributes",
    label: "Attributes",
    description:
      "Styles that set one value, such as a background color, a border or a shadow.",
  },
  {
    id: "elements",
    label: "Elements",
    description:
      "Named text styles, such as Body or Heading, that set color, font and line height together.",
  },
  {
    id: COMPOSED_STYLES_TYPE_ID,
    label: "Styles",
    description:
      "Combinations of attributes and elements, such as a background and its text, linked to existing tokens.",
  },
] as const;
export type AppearanceTabId = (typeof APPEARANCE_TABS)[number]["id"];

export interface StyleTypePage {
  id: string;
  label: string;
  description: string;
  /** The Appearance tab the card or list belongs to. */
  tab: AppearanceTabId;
  kind?: StyleKind;
  /** Text only: true keeps text styles (Body, Heading), false keeps text colors. */
  textStyle?: boolean;
}

interface ClassifiedRecipe {
  kind: StyleKind;
  classification?: Readonly<Record<string, string | readonly string[]>>;
}

function isTextStyle(recipe: ClassifiedRecipe) {
  const value = recipe.classification?.[STYLE_CATEGORY_ID];
  return Array.isArray(value)
    ? value.includes(TEXT_STYLE_TERM_ID)
    : value === TEXT_STYLE_TERM_ID;
}

export const STYLE_TYPE_PAGES: readonly StyleTypePage[] = [
  {
    id: COLOR_ROLES_TYPE_ID,
    label: "Color roles",
    description:
      "Named roles, such as accent or negative, and the color scale each one uses.",
    tab: COLOR_ROLES_TYPE_ID,
  },
  {
    id: COMPOSED_STYLES_TYPE_ID,
    label: "Styles",
    description:
      "Combinations of parts, such as a background and its text, linked to existing tokens.",
    tab: COMPOSED_STYLES_TYPE_ID,
  },
  {
    id: "backgrounds",
    label: "Backgrounds",
    description: "Background colors for surfaces, containers and controls.",
    kind: "background",
    tab: "attributes",
  },
  {
    id: "borders",
    label: "Borders",
    description: "Border colors and widths.",
    kind: "border",
    tab: "attributes",
  },
  {
    id: "shadows",
    label: "Shadows",
    description: "Shadow styles built from the elevation scale.",
    kind: "shadow",
    tab: "attributes",
  },
  {
    id: "text",
    label: "Text colors",
    description: "Colors for text in every state and role.",
    kind: "text",
    textStyle: false,
    tab: "attributes",
  },
  {
    id: "icons",
    label: "Icon colors",
    description: "Colors for icons in every state and role.",
    kind: "icon",
    tab: "attributes",
  },
  {
    id: "details",
    label: "Focus and visual details",
    description: "Focus indicators and other visual details.",
    kind: "color",
    tab: "attributes",
  },
  {
    id: "text-elements",
    label: "Text elements",
    description:
      "Text styles such as Body and Heading, each with its color, font weight and line height.",
    kind: "text",
    textStyle: true,
    tab: "elements",
  },
];

/** Whether a Style belongs on a card: same kind, and for text, the same text-style classification. */
export function styleInType(recipe: ClassifiedRecipe, type: StyleTypePage) {
  if (!type.kind || recipe.kind !== type.kind) return false;
  return type.textStyle === undefined || isTextStyle(recipe) === type.textStyle;
}

/** The card a Style is listed on, for links that open it. */
export function styleTypeForRecipe(recipe: ClassifiedRecipe) {
  return STYLE_TYPE_PAGES.find((type) => styleInType(recipe, type));
}

/** The Appearance tab that holds a card or tab id. */
export function appearanceTabFor(typeId: string): AppearanceTabId | undefined {
  return STYLE_TYPE_PAGES.find((type) => type.id === typeId)?.tab;
}

export function stylesInType<Recipe extends ClassifiedRecipe>(
  recipes: readonly Recipe[],
  typeId: string,
) {
  const type = STYLE_TYPE_PAGES.find((entry) => entry.id === typeId);
  return type ? recipes.filter((recipe) => styleInType(recipe, type)) : [];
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
