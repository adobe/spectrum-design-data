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
