// Copyright 2026 Adobe. All rights reserved.
import type { Rule, RuleType } from "../logic/model";
import { summarizeRule } from "../logic/registry";
import { appliedStructureBindings, ruleMovesSlot } from "./generation";
import {
  structureSlotDefinition,
  type Structure,
  type StructureSlot,
} from "./model";
import {
  bindingSizeResultLine,
  type BindingSizeResult,
} from "./bindingSizeResults";

/** Which rule changes a structure property from size to size, and what it gives. */
export interface BindingRuleNote {
  property: string;
  ruleId: string;
  ruleName: string;
  ruleType: RuleType;
  summary: string;
  /** One line per size, read from the generated rows the preview draws. */
  lines: string[];
}

/**
 * Notes for every property an applied rule actually moves. Properties no
 * rule moves get no note. `results` reads the per-size results for a binding.
 */
export function bindingRuleNotes(
  structure: Structure,
  rules: readonly Rule[],
  results: (bindingId: string) => readonly BindingSizeResult[] = () => [],
): Partial<Record<StructureSlot, BindingRuleNote>> {
  let applied;
  try {
    applied = appliedStructureBindings(structure, rules);
  } catch {
    return {};
  }
  const notes: Partial<Record<StructureSlot, BindingRuleNote>> = {};
  for (const { binding, slot, rule } of applied) {
    if (!ruleMovesSlot(slot, rule)) continue;
    notes[slot] = {
      property: structureSlotDefinition(slot).label,
      ruleId: rule.id,
      ruleName: rule.name,
      ruleType: rule.type,
      summary: summarizeRule(rule),
      lines: results(binding.id).map(bindingSizeResultLine),
    };
  }
  return notes;
}

/** Joins notes that share a rule and results, for example four equal paddings. */
export function mergeRuleNotes(
  notes: readonly (BindingRuleNote | undefined)[],
): BindingRuleNote[] {
  const merged = new Map<string, BindingRuleNote>();
  for (const note of notes) {
    if (!note) continue;
    const key = JSON.stringify([note.ruleId, note.lines]);
    const previous = merged.get(key);
    merged.set(
      key,
      previous
        ? { ...previous, property: `${previous.property}, ${note.property}` }
        : note,
    );
  }
  return [...merged.values()];
}
