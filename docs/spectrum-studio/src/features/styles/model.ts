// Copyright 2026 Adobe. All rights reserved.
import { taxonomyIdPattern, type Classification } from "../taxonomy/model";
import type { TaxonomyNameReference } from "../taxonomy/naming";
import type { OptionProperty, VariantProperty } from "../option-groups/model";

export const STYLE_KINDS = [
  "text",
  "icon",
  "background",
  "border",
  "shadow",
  // A plain color whose name adds no element or attribute, such as bar-color.
  "color",
] as const;
export type StyleKind = (typeof STYLE_KINDS)[number];
export type StyleProperty =
  | "color"
  | "fontFamily"
  | "fontWeight"
  | "lineHeight"
  | "borderWidth"
  | "shadow";
/** Canonical property terms a size token needs before a Style field offers it. */
export const STYLE_SIZE_FIELD_TERMS: Partial<
  Record<StyleProperty, readonly string[]>
> = { borderWidth: ["border-width", "thickness"] };
export function styleSizeField(
  canonicalProperty: unknown,
): StyleProperty | undefined {
  return (
    Object.entries(STYLE_SIZE_FIELD_TERMS) as [StyleProperty, string[]][]
  ).find(([, terms]) => terms.includes(String(canonicalProperty)))?.[0];
}
export type StyleBinding =
  | { $ref: string; value?: never }
  | { value: string | number; $ref?: never };
export type StyleColor =
  | { kind: "single"; binding: StyleBinding }
  | {
      kind: "families";
      familyIds: string[];
      scaleIndex: number;
      indexModes?: {
        modeSetId: string;
        values: { [modeId: string]: number };
        /** Per-mode color family; only valid with exactly one family. */
        families?: { [modeId: string]: string };
        /** Per-family step exceptions that replace `values` for that family. */
        familyValues?: { [familyId: string]: { [modeId: string]: number } };
      };
    };
/** References one Elevation level; shadow values are never copied. */
export interface StyleShadow {
  elevationId: string;
  scaleIndex: number;
}
export interface StyleAppearance {
  /** Required for every kind except shadow. */
  color?: StyleColor;
  fontFamily?: StyleBinding;
  fontWeight?: StyleBinding;
  lineHeight?: { metricId: string };
  borderWidth?: StyleBinding;
  shadow?: StyleShadow;
}
export interface StyleRuleApplication {
  id: string;
  ruleId: string;
  outputIds: string[];
  /** Limits the rule to these chosen colors; absent means every color. */
  familyIds?: string[];
}
export interface StyleRecipe {
  id: string;
  kind: StyleKind;
  name: TaxonomyNameReference;
  description?: string;
  classification: Classification;
  appearance: StyleAppearance;
  options: OptionProperty[];
  differences: { [optionId: string]: Partial<StyleAppearance> };
  applications: StyleRuleApplication[];
}
export interface StylePublication {
  id: string;
  recipeId: string;
  key: string;
  rows: { [modeKey: string]: string };
}
export interface StyleColorRole {
  id: string;
  roleTermId: string;
  scaleId: string;
}
/**
 * One part of a combined Style. It links to tokens other items or foundations
 * already generate; it never makes a token of its own. Link keys are `default`,
 * one option entry id, or several entry ids sorted and joined with `|`.
 */
export interface StylePart {
  id: string;
  kind: StyleKind;
  links: { [key: string]: string };
}
/** A named combination of linked parts, such as Role background. */
export interface ComposedStyle {
  id: string;
  label: string;
  description?: string;
  options: VariantProperty[];
  parts: StylePart[];
}
export interface StylesDocument {
  schemaVersion: 1;
  recipes: StyleRecipe[];
  publications: StylePublication[];
  examples: { [recipeId: string]: { icon: string | null } };
  colorRoles: StyleColorRole[];
  /** Combined Styles; absent in data saved before they existed. */
  composedStyles?: ComposedStyle[];
}
export const EMPTY_STYLES: StylesDocument = {
  schemaVersion: 1,
  recipes: [],
  publications: [],
  examples: {},
  colorRoles: [],
};
export const STYLE_LABELS: Record<StyleKind, string> = {
  text: "Text styles",
  icon: "Icon styles",
  background: "Background styles",
  border: "Border styles",
  shadow: "Shadow styles",
  color: "Other color styles",
};
export const STYLE_PROPERTIES: Record<StyleKind, readonly StyleProperty[]> = {
  text: ["color", "fontFamily", "fontWeight", "lineHeight"],
  icon: ["color"],
  background: ["color"],
  border: ["color", "borderWidth"],
  shadow: ["shadow"],
  color: ["color"],
};

const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const uuid = (value: unknown): value is string =>
  typeof value === "string" && taxonomyIdPattern.test(value);
// Publication IDs may be formula-derived (version 8) or adopted from
// design-data, so any RFC 9562 version is accepted.
const anyUuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const anyUuid = (value: unknown): value is string =>
  typeof value === "string" && anyUuidPattern.test(value);
const binding = (value: unknown): value is StyleBinding =>
  record(value) &&
  ((typeof value.$ref === "string" && Object.keys(value).length === 1) ||
    (Object.keys(value).length === 1 &&
      (typeof value.value === "string" ||
        (typeof value.value === "number" && Number.isFinite(value.value)))));
const classification = (value: unknown): value is Classification =>
  record(value) &&
  Object.values(value).every(
    (entry) =>
      typeof entry === "string" ||
      (Array.isArray(entry) && entry.every((id) => typeof id === "string")),
  );
export function isStyleAppearance(
  value: unknown,
  partial = false,
  kind?: StyleKind,
): boolean {
  if (!record(value)) return false;
  if (
    Object.keys(value).some(
      (key) =>
        ![
          "color",
          "fontFamily",
          "fontWeight",
          "lineHeight",
          "borderWidth",
          "shadow",
        ].includes(key),
    )
  )
    return false;
  const shadow = kind === "shadow";
  if (shadow ? value.color !== undefined : value.shadow !== undefined)
    return false;
  if (shadow && (!partial || value.shadow !== undefined)) {
    const reference = value.shadow;
    if (
      !record(reference) ||
      Object.keys(reference).length !== 2 ||
      typeof reference.elevationId !== "string" ||
      !reference.elevationId ||
      !Number.isSafeInteger(reference.scaleIndex)
    )
      return false;
  }
  if (!shadow && (!partial || value.color !== undefined)) {
    const color = value.color;
    if (!record(color)) return false;
    if (color.kind === "single") {
      if (!binding(color.binding)) return false;
    } else if (color.kind === "families") {
      if (
        !Array.isArray(color.familyIds) ||
        !color.familyIds.every((id) => typeof id === "string") ||
        new Set(color.familyIds).size !== color.familyIds.length ||
        !Number.isSafeInteger(color.scaleIndex) ||
        (color.indexModes !== undefined &&
          (!record(color.indexModes) ||
            typeof color.indexModes.modeSetId !== "string" ||
            !record(color.indexModes.values) ||
            !Object.values(color.indexModes.values).every((index) =>
              Number.isSafeInteger(index),
            ) ||
            (color.indexModes.families !== undefined &&
              (color.familyIds.length !== 1 ||
                !record(color.indexModes.families) ||
                !Object.values(color.indexModes.families).every(
                  (id) => typeof id === "string" && id.length > 0,
                ))) ||
            (color.indexModes.familyValues !== undefined &&
              (!record(color.indexModes.familyValues) ||
                !Object.entries(color.indexModes.familyValues).every(
                  ([familyId, values]) =>
                    (color.familyIds as string[]).includes(familyId) &&
                    record(values) &&
                    Object.values(values).every((index) =>
                      Number.isSafeInteger(index),
                    ),
                )))))
      )
        return false;
    } else return false;
  }
  return (
    ["fontFamily", "fontWeight", "borderWidth"].every(
      (key) => value[key] === undefined || binding(value[key]),
    ) &&
    (value.lineHeight === undefined ||
      (record(value.lineHeight) &&
        typeof value.lineHeight.metricId === "string"))
  );
}
export function isStylesDocument(value: unknown): value is StylesDocument {
  if (
    !record(value) ||
    value.schemaVersion !== 1 ||
    !Array.isArray(value.recipes) ||
    !Array.isArray(value.publications) ||
    !record(value.examples) ||
    !Array.isArray(value.colorRoles)
  )
    return false;
  const ids = new Set<string>();
  const publicationKeys = new Set<string>();
  const roleTermIds = new Set<string>();
  const claim = (value: unknown, valid = uuid) => {
    if (!valid(value) || ids.has(value)) return false;
    ids.add(value);
    return true;
  };
  return (
    value.recipes.every((recipe) => {
      if (
        !record(recipe) ||
        !claim(recipe.id) ||
        !STYLE_KINDS.some((kind) => kind === recipe.kind) ||
        !record(recipe.name) ||
        !uuid(recipe.name.categoryId) ||
        !uuid(recipe.name.termId) ||
        (recipe.description !== undefined &&
          typeof recipe.description !== "string") ||
        !classification(recipe.classification) ||
        !isStyleAppearance(
          recipe.appearance,
          false,
          recipe.kind as StyleKind,
        ) ||
        !Array.isArray(recipe.options) ||
        !record(recipe.differences) ||
        !Object.values(recipe.differences).every((entry) =>
          isStyleAppearance(entry, true, recipe.kind as StyleKind),
        ) ||
        !Array.isArray(recipe.applications)
      )
        return false;
      return (
        recipe.options.every(
          (option) =>
            record(option) &&
            claim(option.id) &&
            typeof option.name === "string" &&
            !!option.name.trim() &&
            (option.kind === "boolean"
              ? typeof option.defaultValue === "boolean"
              : option.kind === "variant" &&
                typeof option.defaultOptionId === "string" &&
                classification(option.classification) &&
                Array.isArray(option.options) &&
                option.options.length > 0 &&
                option.options.some(
                  (entry) =>
                    record(entry) && entry.id === option.defaultOptionId,
                ) &&
                option.options.every(
                  (entry) =>
                    record(entry) &&
                    claim(entry.id) &&
                    typeof entry.name === "string" &&
                    !!entry.name.trim() &&
                    classification(entry.classification),
                )),
        ) &&
        recipe.applications.every(
          (entry) =>
            record(entry) &&
            claim(entry.id) &&
            typeof entry.ruleId === "string" &&
            Array.isArray(entry.outputIds) &&
            new Set(entry.outputIds).size === entry.outputIds.length &&
            entry.outputIds.every((id) => typeof id === "string") &&
            (entry.familyIds === undefined ||
              (Array.isArray(entry.familyIds) &&
                entry.familyIds.length > 0 &&
                new Set(entry.familyIds).size === entry.familyIds.length &&
                entry.familyIds.every((id) => typeof id === "string"))),
        )
      );
    }) &&
    value.publications.every((entry) => {
      if (
        !record(entry) ||
        !claim(entry.id, anyUuid) ||
        !uuid(entry.recipeId) ||
        typeof entry.key !== "string" ||
        !record(entry.rows) ||
        !Object.values(entry.rows).every((id) => claim(id, anyUuid))
      )
        return false;
      const key = JSON.stringify([entry.recipeId, entry.key]);
      if (publicationKeys.has(key)) return false;
      publicationKeys.add(key);
      return true;
    }) &&
    Object.values(value.examples).every(
      (entry) =>
        record(entry) &&
        (entry.icon === null || typeof entry.icon === "string"),
    ) &&
    value.colorRoles.every((entry) => {
      if (
        !record(entry) ||
        Object.keys(entry).length !== 3 ||
        !claim(entry.id) ||
        !uuid(entry.roleTermId) ||
        roleTermIds.has(entry.roleTermId) ||
        typeof entry.scaleId !== "string" ||
        !entry.scaleId
      )
        return false;
      roleTermIds.add(entry.roleTermId);
      return true;
    }) &&
    (value.composedStyles === undefined ||
      (Array.isArray(value.composedStyles) &&
        value.composedStyles.every((style) => {
          if (
            !record(style) ||
            !claim(style.id) ||
            typeof style.label !== "string" ||
            !style.label.trim() ||
            (style.description !== undefined &&
              typeof style.description !== "string") ||
            !Array.isArray(style.options) ||
            !Array.isArray(style.parts) ||
            !style.parts.length
          )
            return false;
          const entryIds = new Set<string>();
          const optionsValid = style.options.every(
            (option) =>
              record(option) &&
              claim(option.id) &&
              option.kind === "variant" &&
              typeof option.name === "string" &&
              !!option.name.trim() &&
              classification(option.classification) &&
              Array.isArray(option.options) &&
              option.options.length > 0 &&
              option.options.some(
                (entry) => record(entry) && entry.id === option.defaultOptionId,
              ) &&
              option.options.every((entry) => {
                if (
                  !record(entry) ||
                  !claim(entry.id) ||
                  typeof entry.name !== "string" ||
                  !entry.name.trim() ||
                  !classification(entry.classification)
                )
                  return false;
                entryIds.add(entry.id as string);
                return true;
              }),
          );
          const kinds = new Set<string>();
          return (
            optionsValid &&
            style.parts.every((part) => {
              if (
                !record(part) ||
                !claim(part.id) ||
                !STYLE_KINDS.some((kind) => kind === part.kind) ||
                kinds.has(part.kind as string) ||
                !record(part.links)
              )
                return false;
              kinds.add(part.kind as string);
              return Object.entries(part.links).every(
                ([key, target]) =>
                  typeof target === "string" &&
                  !!target &&
                  (key === "default" ||
                    key.split("|").every((id) => entryIds.has(id))),
              );
            })
          );
        })))
  );
}
