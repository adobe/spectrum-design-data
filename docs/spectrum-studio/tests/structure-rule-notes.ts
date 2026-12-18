// Copyright 2026 Adobe. All rights reserved.
// Structure fields moved by a sizing rule name that rule and show its per-size
// results; fields no rule moves get no note.
import assert from "node:assert/strict";
import { createDefaultSnapshot } from "../src/features/edit-session/state";
import { buildTshirtArtifacts } from "../src/features/design-data/tshirtArtifacts";
import { tshirtFixtureReferences } from "./fixtures/tshirt";
import {
  bindingSizeResultLine,
  bindingSizeResults,
} from "../src/features/structures/bindingSizeResults";
import {
  bindingRuleNotes,
  mergeRuleNotes,
  type BindingRuleNote,
} from "../src/features/structures/bindingRuleNotes";
import {
  appliedStructureBindings,
  ruleMovesSlot,
} from "../src/features/structures/generation";
import { structureSlot } from "../src/features/structures/model";
import { summarizeRule } from "../src/features/logic/registry";

const snapshot = createDefaultSnapshot();
const rules = snapshot.rules!;
const base = snapshot.structures!.structures.find(
  (structure) => structure.name === "Base",
)!;
const bundle = buildTshirtArtifacts(snapshot, "shipped");
const references = tshirtFixtureReferences(snapshot);
const results = (bindingId: string) =>
  bindingSizeResults(bundle, base.conceptId, bindingId, {}, references);
const notes = bindingRuleNotes(base, rules, results);

// Min height is moved by a sizing rule, and its note names that rule.
const applied = appliedStructureBindings(base, rules);
const minHeight = applied.find((item) => item.slot === "minHeight");
assert.ok(minHeight && ruleMovesSlot("minHeight", minHeight.rule));
const note = notes.minHeight!;
assert.equal(note.property, "Minimum height");
assert.equal(note.ruleId, minHeight.rule.id);
assert.equal(note.ruleName, minHeight.rule.name);
assert.equal(note.summary, summarizeRule(minHeight.rule));
assert.deepEqual(
  note.lines,
  results(minHeight.binding.id).map(bindingSizeResultLine),
  "Lines come from the same rows the preview draws",
);
assert.ok(note.lines.length > 1, "Min height has a result per size");

// Every note belongs to a binding a rule moves; nothing else gets one.
for (const binding of base.properties) {
  const slot = structureSlot(binding)!;
  const moved = applied.some(
    (item) => item.binding.id === binding.id && ruleMovesSlot(slot, item.rule),
  );
  assert.equal(!!notes[slot], moved, `${slot} has a note only when moved`);
}
assert.ok(
  base.properties.some((binding) => !notes[structureSlot(binding)!]),
  "Base has at least one property no rule moves",
);

// A structure whose applications cannot be resolved gives no notes, not a crash.
assert.deepEqual(bindingRuleNotes(base, []), {});

// Equal sides collapse into one entry; different results stay apart.
const side = (property: string, lines: string[]): BindingRuleNote => ({
  property,
  ruleId: "rule",
  ruleName: "Rule",
  ruleType: "tshirt-sizing",
  summary: "",
  lines,
});
assert.deepEqual(
  mergeRuleNotes([
    side("Top", ["M  8px"]),
    undefined,
    side("Bottom", ["M  8px"]),
  ]).map((item) => item.property),
  ["Top, Bottom"],
);
assert.equal(
  mergeRuleNotes([side("Top", ["M  8px"]), side("Left", ["M  12px"])]).length,
  2,
);

console.log("structure-rule-notes passed");
