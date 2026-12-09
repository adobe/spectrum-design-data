// Copyright 2026 Adobe. All rights reserved.
// Resolves the component's differences for one selection. Order matches the
// design-data renderer (component-visuals.md): highest priority first, then
// the most conditions, then the later entry. Priority defaults to 0, so in
// practice the most specific edit wins (D4). Base values (from structures and
// styles) are supplied by the caller, so this stays pure.
import type { JsonValue } from "./model";
import { exceptionsById, specificity, targetApplies } from "./differences";
import type { ComponentEditorData, Selection } from "./editorModel";

export const fieldKey = (layer: string, field: string) => `${layer}|${field}`;

export interface ResolvedField {
  value: JsonValue;
  /** The winning difference, or undefined when the base value stands. */
  differenceId?: string;
  /** Other differences that applied and lost, best first. */
  overridden: string[];
}

export interface Resolution {
  fields: Map<string, ResolvedField>;
  issues: string[];
}

export function resolveDifferences(
  editor: ComponentEditorData,
  selection: Selection,
  base: ReadonlyMap<string, JsonValue> = new Map(),
): Resolution {
  const exceptions = exceptionsById(editor);
  const candidates = new Map<
    string,
    {
      id: string;
      value: JsonValue;
      priority: number;
      rank: number;
      order: number;
    }[]
  >();
  editor.differences.forEach((difference, order) => {
    if (!targetApplies(difference.target, selection, exceptions)) return;
    const key = fieldKey(difference.layer, difference.field);
    const list = candidates.get(key) ?? [];
    list.push({
      id: difference.id,
      value: difference.value,
      priority: difference.priority ?? 0,
      rank: specificity(difference.target, exceptions),
      order,
    });
    candidates.set(key, list);
  });
  const fields = new Map<string, ResolvedField>();
  for (const [key, value] of base) fields.set(key, { value, overridden: [] });
  const issues: string[] = [];
  for (const [key, list] of candidates) {
    list.sort(
      (a, b) => b.priority - a.priority || b.rank - a.rank || b.order - a.order, // D4
    );
    const [winner, runnerUp] = list;
    if (
      runnerUp &&
      runnerUp.priority === winner.priority &&
      runnerUp.rank === winner.rank &&
      JSON.stringify(runnerUp.value) !== JSON.stringify(winner.value)
    )
      issues.push(`Two equally specific changes disagree about ${key}.`);
    fields.set(key, {
      value: winner.value,
      differenceId: winner.id,
      overridden: list.slice(1).map((entry) => entry.id),
    });
  }
  return { fields, issues };
}
