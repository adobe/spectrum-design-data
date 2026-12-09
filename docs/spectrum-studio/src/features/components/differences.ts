// Copyright 2026 Adobe. All rights reserved.
// Where a difference applies and how specific it is. Exceptions are named
// combinations with a reason; they are counted, and flagged when they cannot
// happen or when two of them disagree about the same field.
import type { OptionProperty } from "../option-groups/model";
import {
  combinations,
  isAllowed,
  matches,
  propertyValues,
} from "./constraints";
import type {
  ComponentEditorData,
  ComponentException,
  Difference,
  DifferenceTarget,
  Selection,
} from "./editorModel";

/** Studio suggests a simpler design above this many conditions. */ // D25
export const EXCEPTION_NUDGE_CONDITIONS = 3;
/** An exception names at least two conditions; one is an option. */ // D2
export const EXCEPTION_MIN_CONDITIONS = 2;

export const exceptionsById = (
  editor: Pick<ComponentEditorData, "exceptions">,
) => new Map(editor.exceptions.map((exception) => [exception.id, exception]));

export function targetSelection(
  target: DifferenceTarget,
  exceptions: ReadonlyMap<string, ComponentException>,
): Selection | undefined {
  if (target.kind === "all") return {};
  if (target.kind === "option") return { [target.propertyId]: target.value };
  return exceptions.get(target.exceptionId)?.when;
}

/** Number of conditions; more conditions is more specific. */ // D4
export function specificity(
  target: DifferenceTarget,
  exceptions: ReadonlyMap<string, ComponentException>,
) {
  const when = targetSelection(target, exceptions);
  return when ? Object.keys(when).length : -1;
}

export function targetApplies(
  target: DifferenceTarget,
  selection: Selection,
  exceptions: ReadonlyMap<string, ComponentException>,
) {
  const when = targetSelection(target, exceptions);
  return !!when && matches(when, selection);
}

const sameValue = (left: unknown, right: unknown) =>
  JSON.stringify(left) === JSON.stringify(right);

/** Problems with exceptions. Reported, never thrown. */
export function exceptionIssues(
  editor: ComponentEditorData,
  properties: readonly OptionProperty[],
): string[] {
  const issues: string[] = [];
  const byId = new Map(properties.map((property) => [property.id, property]));
  const reachable = new Map<string, Selection[]>();
  for (const exception of editor.exceptions) {
    const name = exception.name.trim() || "An exception";
    const conditions = Object.entries(exception.when);
    if (!exception.name.trim()) issues.push("An exception needs a name.");
    if (!exception.reason.trim()) issues.push(`${name} needs a reason.`);
    if (conditions.length < EXCEPTION_MIN_CONDITIONS)
      issues.push(
        `${name} needs at least two conditions; use an option instead.`,
      );
    else if (conditions.length > EXCEPTION_NUDGE_CONDITIONS)
      issues.push(
        `${name} has ${conditions.length} conditions; check whether a simpler design covers it.`,
      );
    if (
      conditions.some(
        ([id, value]) =>
          !byId.has(id) || !propertyValues(byId.get(id)!).includes(value),
      )
    ) {
      issues.push(`${name} uses an option that no longer exists.`);
      continue;
    }
    const allowed = combinations(properties, exception.when).filter(
      (selection) => isAllowed(editor.notAllowed, selection).allowed,
    );
    if (!allowed.length)
      issues.push(`${name} can no longer happen; every match is not allowed.`);
    reachable.set(exception.id, allowed);
  }
  const fields = (exceptionId: string) =>
    editor.differences.filter(
      (difference) =>
        difference.target.kind === "exception" &&
        difference.target.exceptionId === exceptionId,
    );
  const list = editor.exceptions.filter(
    (exception) => reachable.get(exception.id)?.length,
  );
  for (let left = 0; left < list.length; left += 1)
    for (let right = left + 1; right < list.length; right += 1) {
      const a = list[left];
      const b = list[right];
      if (Object.keys(a.when).length !== Object.keys(b.when).length) continue;
      const overlaps = reachable
        .get(a.id)!
        .some((selection) => matches(b.when, selection));
      if (!overlaps) continue;
      const clash = fields(a.id).some((one: Difference) =>
        fields(b.id).some(
          (two) =>
            one.layer === two.layer &&
            one.field === two.field &&
            (one.priority ?? 0) === (two.priority ?? 0) &&
            !sameValue(one.value, two.value),
        ),
      );
      if (clash)
        issues.push(
          `${a.name} and ${b.name} overlap and change the same thing differently.`,
        );
    }
  return issues;
}
