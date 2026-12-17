// Copyright 2026 Adobe. All rights reserved.
import type { Rule, RuleType } from "./model";
import type { Structure } from "../structures/model";
import { structureEditor } from "../structures/variants";
import type { StyleColor, StyleRecipe } from "../styles/model";

/**
 * Where each rule type is shown. Design rules (generators, conditions) live on
 * the Rules page in the Design section; output formatting rules (rounding,
 * naming) live on the Formatting page in the Logic section.
 */
export const RULE_SECTIONS = [
  {
    type: "generator",
    page: "rules",
    label: "Generators",
    tabLabel: "Generators",
  },
  {
    type: "conditional",
    page: "rules",
    label: "Conditional rules",
    tabLabel: "Conditions",
  },
  {
    type: "rounding",
    page: "formatting",
    label: "Rounding rules",
    tabLabel: "Rounding",
  },
  {
    type: "scale-naming",
    page: "formatting",
    label: "Naming rules",
    tabLabel: "Naming",
  },
] as const;

export type RuleSection = (typeof RULE_SECTIONS)[number];
export type RulePage = RuleSection["page"];

export function rulePresentation(type: RuleType) {
  const sectionType = type === "tshirt-sizing" ? "generator" : type;
  return RULE_SECTIONS.find((section) => section.type === sectionType)!;
}

export function ruleSectionsForPage(page: RulePage) {
  return RULE_SECTIONS.filter((section) => section.page === page);
}

export function groupRulesByType(
  rules: readonly Rule[],
  sections: readonly RuleSection[] = RULE_SECTIONS,
) {
  return sections.map((section) => ({
    ...section,
    rules: rules.filter(
      (rule) => rulePresentation(rule.type).type === section.type,
    ),
  }));
}

/**
 * The Rules page tab for rules owned by one Structure or Style rather than the
 * shared library. They are stored on their owner and editable in both places.
 */
export const LOCAL_RULES_TAB = {
  type: "local",
  label: "Local rules",
  tabLabel: "Local rules",
} as const;

/**
 * Where a Style's color exceptions live: the base appearance plus each option
 * that sets its own color families. `preview` targets that appearance for
 * edits; `color` is the stored color the exceptions belong to.
 */
export function styleRuleTargets(recipe: StyleRecipe) {
  const targets: {
    key: string;
    label: string;
    preview: {
      options: Record<string, string>;
      activePropertyId: string | null;
    };
    color: StyleColor;
  }[] = [];
  if (recipe.appearance.color?.kind === "families")
    targets.push({
      key: "base",
      label: "the base Style",
      preview: { options: {}, activePropertyId: null },
      color: recipe.appearance.color,
    });
  for (const property of recipe.options)
    if (property.kind === "variant")
      for (const option of property.options) {
        const color = recipe.differences[option.id]?.color;
        if (color?.kind === "families")
          targets.push({
            key: option.id,
            label: `${property.name}: ${option.name}`,
            preview: {
              options: { [property.id]: option.id },
              activePropertyId: property.id,
            },
            color,
          });
      }
  return targets;
}

/** Structures and Styles that own at least one local rule, by name. */
export function localRuleOwners<S extends Structure & { name: string }>(
  structures: readonly S[],
  recipes: readonly StyleRecipe[],
  styleName: (recipe: StyleRecipe) => string,
) {
  return {
    structures: structures
      .filter((structure) => structureEditor(structure).rules?.length)
      .sort((a, b) => a.name.localeCompare(b.name)),
    styles: recipes
      .filter((recipe) =>
        styleRuleTargets(recipe).some(
          (target) =>
            target.color.kind === "families" &&
            Object.keys(target.color.indexModes?.familyValues ?? {}).length,
        ),
      )
      .map((recipe) => ({ recipe, name: styleName(recipe) }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}
