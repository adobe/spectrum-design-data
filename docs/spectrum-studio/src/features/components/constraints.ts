// Copyright 2026 Adobe. All rights reserved.
// Combinations and "Not allowed" rules (E8). Rules use the design-data
// `constraints` meaning: when `when` matches, every `require` property must
// hold one of its listed values. `error` rules block a combination, so the
// Grid dims it; `advisory` rules only warn.
import type { OptionProperty } from "../option-groups/model";
import type { NotAllowedRule, OptionValue, Selection } from "./editorModel";

export const propertyValues = (property: OptionProperty): OptionValue[] =>
  property.kind === "boolean"
    ? [false, true]
    : property.options.map((option) => option.id);

export const defaultSelection = (properties: readonly OptionProperty[]) =>
  Object.fromEntries(
    properties.map((property) => [
      property.id,
      property.kind === "boolean"
        ? property.defaultValue
        : property.defaultOptionId,
    ]),
  ) as Selection;

/** True when every condition in `when` holds for the selection. */
export const matches = (when: Selection, selection: Selection) =>
  Object.entries(when).every(([id, value]) => selection[id] === value);

/** Every combination of property values, in property and option order. */
export function combinations(
  properties: readonly OptionProperty[],
  fixed: Selection = {},
): Selection[] {
  let result: Selection[] = [{ ...fixed }];
  for (const property of properties) {
    if (property.id in fixed) continue;
    const values = propertyValues(property);
    result = result.flatMap((selection) =>
      values.map((value) => ({ ...selection, [property.id]: value })),
    );
  }
  return result;
}

export interface Allowed {
  allowed: boolean;
  blockedBy: NotAllowedRule[];
  advisory: NotAllowedRule[];
}

export function isAllowed(
  rules: readonly NotAllowedRule[],
  selection: Selection,
): Allowed {
  const broken = rules.filter(
    (rule) =>
      matches(rule.when, selection) &&
      Object.entries(rule.require).some(
        ([id, allowed]) => !allowed.includes(selection[id]),
      ),
  );
  const blockedBy = broken.filter((rule) => rule.severity === "error");
  return {
    allowed: !blockedBy.length,
    blockedBy,
    advisory: broken.filter((rule) => rule.severity === "advisory"),
  };
}

/** What the Not allowed form collects: one condition and one limited property. */
export interface NotAllowedDraft {
  whenPropertyId: string;
  whenValue: OptionValue;
  requirePropertyId: string;
  allowed: OptionValue[];
  severity: NotAllowedRule["severity"];
  description: string;
}

/** True when the form can show and edit the rule without hiding any part of it. */
export const isSimpleRule = (rule: NotAllowedRule) =>
  Object.keys(rule.when).length === 1 && Object.keys(rule.require).length === 1;

/** Builds a rule from the form, or throws a message the form can show. */
export function notAllowedRule(
  properties: readonly OptionProperty[],
  draft: NotAllowedDraft,
  id: string,
): NotAllowedRule {
  const when = properties.find((item) => item.id === draft.whenPropertyId);
  const limited = properties.find(
    (item) => item.id === draft.requirePropertyId,
  );
  if (!when || !propertyValues(when).includes(draft.whenValue))
    throw new Error("Choose the option that starts the rule.");
  if (!limited) throw new Error("Choose the property the rule limits.");
  if (limited.id === when.id)
    throw new Error("The rule must limit a different property.");
  const values = propertyValues(limited);
  const allowed = values.filter((value) => draft.allowed.includes(value));
  if (!allowed.length) throw new Error("Allow at least one option.");
  if (allowed.length === values.length)
    throw new Error("Leave out at least one option, or the rule does nothing.");
  const description = draft.description.trim();
  return {
    id,
    when: { [when.id]: draft.whenValue },
    require: { [limited.id]: allowed },
    severity: draft.severity,
    ...(description && { description }),
  };
}

/** Rules that name properties or values that no longer exist. */
export function notAllowedIssues(
  rules: readonly NotAllowedRule[],
  properties: readonly OptionProperty[],
): string[] {
  const byId = new Map(properties.map((property) => [property.id, property]));
  const known = (id: string, value: OptionValue) => {
    const property = byId.get(id);
    return !!property && propertyValues(property).includes(value);
  };
  return rules.flatMap((rule) => {
    const label = rule.description ?? "A not-allowed rule";
    const stale =
      Object.entries(rule.when).some(([id, value]) => !known(id, value)) ||
      Object.entries(rule.require).some(
        ([id, values]) =>
          !byId.has(id) || values.some((value) => !known(id, value)),
      );
    return stale ? [`${label} uses an option that no longer exists.`] : [];
  });
}
