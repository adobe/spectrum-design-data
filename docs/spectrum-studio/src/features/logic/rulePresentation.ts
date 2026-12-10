// Copyright 2026 Adobe. All rights reserved.
import type { Rule, RuleType } from "./model";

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
