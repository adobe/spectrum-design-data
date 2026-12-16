// Copyright 2026 Adobe. All rights reserved.
import {
  projectClassification,
  type Classification,
  type TaxonomyDocument,
} from "../taxonomy/model";
import { ORDERED_CATEGORY_IDS } from "../taxonomy/orderedVocabulary";
import { termLabel } from "../taxonomy/termPresentation";
import type { Rule } from "../logic/model";
import type { StyleRecipe } from "./model";
import type { StyleRow } from "./generation";

/** One part of a generated Style token name and where it came from. */
export interface StyleNamePart {
  categoryId: string;
  category: string;
  value: string;
  source: string;
}

const has = (classification: Classification | undefined, id: string) =>
  !!classification && Object.hasOwn(classification, id);

/**
 * Explains a generated Style row's name, part by part, in Registry order.
 * Read-only: it reads the same projection as generation and changes nothing.
 */
export function styleNameParts(
  recipe: StyleRecipe,
  row: Pick<StyleRow, "classification" | "optionIds" | "outputId" | "property">,
  taxonomy: TaxonomyDocument,
  rules: readonly Rule[] = [],
): StyleNamePart[] {
  const output = row.outputId
    ? rules
        .flatMap((rule) =>
          rule.type === "conditional"
            ? (rule.outputs ?? []).map((output) => ({ rule, output }))
            : [],
        )
        .find(({ output }) => output.id === row.outputId)
    : undefined;
  const options = recipe.options.flatMap((property) =>
    property.kind === "variant"
      ? property.options
          .filter((option) => row.optionIds.includes(option.id))
          .map((option) => ({ property, option }))
      : [],
  );
  const category = (id: string) =>
    taxonomy.categories.find((category) => category.id === id);
  const source = (id: string) => {
    if (output && has(output.output.classification, id))
      return `State rule: ${output.rule.name}`;
    const fromOption = options.find(({ option }) =>
      has(option.classification, id),
    );
    if (fromOption)
      return `Option: ${fromOption.property.name} › ${fromOption.option.name}`;
    const fromGroup = options.find(({ property }) =>
      has(property.classification, id),
    );
    if (fromGroup) return `Option group: ${fromGroup.property.name}`;
    if (id === recipe.name.categoryId) return "Style name";
    if (has(recipe.name.classification, id) || has(recipe.classification, id))
      return "Style";
    if (
      id === ORDERED_CATEGORY_IDS.element ||
      id === ORDERED_CATEGORY_IDS.attribute
    )
      return `Style type (${recipe.kind})`;
    const key = category(id)?.key;
    if (key === "property") return "Property";
    if (key === "scaleIndex") return "Line-height step";
    if (key === "colorRole" || key === "colorFamily") return "Color source";
    return "Generated";
  };
  return projectClassification(
    taxonomy,
    row.classification,
    "styles",
    "semantic",
  ).segments.map((segment) => ({
    categoryId: segment.categoryId,
    category: segment.categoryName,
    value: segment.values.map((value) => termLabel(String(value))).join(" + "),
    source: source(segment.categoryId),
  }));
}
