// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import { createStore } from "jotai";
import { roundToFactor } from "../src/features/foundations/rounding";
import {
  applyRoundingRule,
  evaluateConditions,
  lintConditions,
  resolveRule,
  roundingFactorFor,
} from "../src/features/logic/evaluate";
import { RULE_DEFAULTS } from "../src/features/logic/defaults";
import {
  createCondition,
  createRule,
  INTERACTION_COLORS_RULE_ID,
  isRule,
  isRuleList,
  isTshirtRule,
  NO_ROUNDING_RULE_ID,
  SPACING_ROUNDING_RULE_ID,
  TEXT_SIZE_ROUNDING_RULE_ID,
  WHOLE_NUMBERS_RULE_ID,
  type ConditionalRule,
  type RoundingRule,
  type RuleType,
  type TshirtSizingRule,
} from "../src/features/logic/model";
import {
  rulePresentation,
  ruleSectionsForPage,
} from "../src/features/logic/rulePresentation";
import {
  formattingTabAtom,
  rulesTabAtom,
  showRuleTypeAtom,
} from "../src/state/view/logicView";
import { activePageAtom } from "../src/state/view/navigation";
import { summarizeRoundingRule } from "../src/features/logic/registry";
import {
  legacySpacingRounding,
  legacyTextRounding,
} from "../src/features/logic/legacy";
import { consumersOf, draftRuleImpact } from "../src/features/logic/consumers";
import { normalizeRuleState } from "../src/features/logic/integrity";
import {
  addRuleAtom,
  removeRuleAtom,
  replaceRuleAtom,
  restoreRuleAtom,
  ruleConsumersAtom,
  rulesAtom,
  setRuleReferenceAtom,
} from "../src/features/logic/state";
import { TYPOGRAPHY_DEFAULTS } from "../src/features/typography/defaults";
import { typographyDocumentAtom } from "../src/features/typography/state";
import { SPACING_DEFAULTS } from "../src/features/spacing/defaults";
import {
  spacingDocumentAtom,
  generatedSpacingAtom,
} from "../src/features/spacing/state";
import { designSystemDefaults } from "../src/data/defaults";
import { browserTokenEditsAtom } from "../src/features/tokens/browserEdits";
import {
  conditionalCardVisual,
  conditionalPreviewMatrix,
  conditionalPreviewOptions,
  generatorCardVisual,
  generatorPreviewOptions,
  ruleCardGroups,
} from "../src/features/logic/ruleCardVisuals";
import {
  emptyGeneratorEdit,
  isRuleDraftDirty,
} from "../src/features/logic/generatorEdit";
import type { CardVisual } from "../src/features/authoringCardVisuals";
import { conditionSources } from "../src/features/logic/conditional";
import { scaleTypesAtom } from "../src/features/logic/scaleTypeLibrary";
import { authoringSnapshotAtom } from "../src/features/edit-session/state";
import { taxonomyDocumentAtom } from "../src/features/taxonomy/state";
import { primitiveReferencesAtom } from "../src/features/tokens/primitiveReferenceState";

const rule = (id: string) =>
  RULE_DEFAULTS.find((candidate) => candidate.id === id) as RoundingRule;
assert.ok(isRuleList(RULE_DEFAULTS));

// The shipped spacing rule is the reference getRoundingFactor() ladder.
function getRoundingFactor(raw: number) {
  if (raw < 2) return 1;
  if (raw < 10) return 2;
  if (raw < 28) return 4;
  if (raw < 56) return 8;
  if (raw < 96) return 16;
  if (raw < 256) return 24;
  return 32;
}
const spacing = rule(SPACING_ROUNDING_RULE_ID);
for (let raw = -5; raw <= 600; raw += 0.25)
  assert.equal(
    roundingFactorFor(spacing, raw),
    getRoundingFactor(raw),
    `factor at ${raw}`,
  );
for (const [raw, factor] of [
  [1.99, 1],
  [2, 2],
  [9.99, 2],
  [10, 4],
  [27.99, 4],
  [28, 8],
  [55.99, 8],
  [56, 16],
  [95.99, 16],
  [96, 24],
  [255.99, 24],
  [256, 32],
  [10_000, 32],
]) {
  assert.equal(roundingFactorFor(spacing, raw), factor, `boundary ${raw}`);
}

// Comparators at their threshold, first match wins, default otherwise.
const body = (comparator: "lt" | "lte" | "gt" | "gte") => ({
  defaultOutcome: { factor: 9 },
  conditions: [{ id: "c", comparator, threshold: 10, outcome: { factor: 1 } }],
});
assert.equal(evaluateConditions(body("lt"), 10).outcome.factor, 9);
assert.equal(evaluateConditions(body("lte"), 10).outcome.factor, 1);
assert.equal(evaluateConditions(body("gt"), 10).outcome.factor, 9);
assert.equal(evaluateConditions(body("gte"), 10).outcome.factor, 1);
assert.equal(evaluateConditions(body("gt"), 11).conditionId, "c");
assert.equal(
  evaluateConditions(
    {
      defaultOutcome: { factor: 9 },
      conditions: [
        { id: "a", comparator: "lt", threshold: 5, outcome: { factor: 1 } },
        { id: "b", comparator: "lt", threshold: 50, outcome: { factor: 2 } },
      ],
    },
    3,
  ).conditionId,
  "a",
);

// Universal formula with depth; factor 0 is no rounding; depth 1 keeps exact arithmetic.
assert.equal(roundToFactor(3.1, 2, 1), 4);
assert.equal(roundToFactor(0.031, 2, 100), 0.04);
assert.equal(roundToFactor(3.14159, 1, 100), 3.14);
assert.equal(roundToFactor(7.3, 0, 10), 7.3);
assert.equal(applyRoundingRule(rule(NO_ROUNDING_RULE_ID), 7.3), 7.3);
assert.equal(applyRoundingRule(rule(TEXT_SIZE_ROUNDING_RULE_ID), 11.4), 11);
assert.equal(applyRoundingRule(rule(TEXT_SIZE_ROUNDING_RULE_ID), 13.1), 14);
for (const value of [0.1, 3.3, 15.75, 123.456])
  assert.equal(roundToFactor(value, 2), Math.round(value / 2) * 2);

// Lint: shadowed rows and an unreachable default.
const shadowed = lintConditions([
  { id: "wide", comparator: "lt", threshold: 10, outcome: { factor: 1 } },
  { id: "narrow", comparator: "lt", threshold: 2, outcome: { factor: 1 } },
  { id: "equal", comparator: "lt", threshold: 10, outcome: { factor: 1 } },
  { id: "reach", comparator: "lte", threshold: 10, outcome: { factor: 1 } },
]);
assert.deepEqual(shadowed.unreachable, ["narrow", "equal"]);
assert.equal(shadowed.defaultReachable, true);
const covering = lintConditions([
  { id: "low", comparator: "lt", threshold: 5, outcome: { factor: 1 } },
  { id: "high", comparator: "gte", threshold: 5, outcome: { factor: 2 } },
  { id: "dead", comparator: "gt", threshold: 100, outcome: { factor: 3 } },
]);
assert.deepEqual(covering.unreachable, ["dead"]);
assert.equal(covering.defaultReachable, false);
assert.deepEqual(lintConditions(spacing.conditions), {
  unreachable: [],
  defaultReachable: true,
});

assert.equal(
  summarizeRoundingRule(spacing),
  "< 2 → 1 · < 10 → 2 · < 28 → 4 · < 56 → 8 · < 96 → 16 · < 256 → 24 · otherwise 32",
);
assert.equal(summarizeRoundingRule(rule(NO_ROUNDING_RULE_ID)), "always None");
assert.equal(resolveRule(RULE_DEFAULTS, "missing").id, WHOLE_NUMBERS_RULE_ID);
assert.ok(isRule(createRule()));
assert.ok(!isRule({ ...createRule(), depth: 5 }));
assert.ok(!isRule({ ...createRule(), defaultOutcome: { factor: -1 } }));

// Legacy inline settings map to shipped rules, or to equivalent migrated rules.
assert.deepEqual(legacyTextRounding(2, 12, 1), {
  ruleId: TEXT_SIZE_ROUNDING_RULE_ID,
});
const customText = legacyTextRounding(1, 16, 2).pendingRule as RoundingRule;
assert.equal(roundingFactorFor(customText, 15), 2);
assert.equal(roundingFactorFor(customText, 16), 1);
const legacySteps = [
  { below: 2, factor: 1 },
  { below: 10, factor: 2 },
  { below: 28, factor: 4 },
  { below: 56, factor: 8 },
  { below: 96, factor: 16 },
  { below: 256, factor: 24 },
  { below: null, factor: 32 },
];
assert.deepEqual(legacySpacingRounding("s", "Global", legacySteps), {
  ruleId: SPACING_ROUNDING_RULE_ID,
});
const customSpacing = legacySpacingRounding("s", "Tight", [
  { below: 4, factor: 1 },
  { below: null, factor: 4 },
]).pendingRule as RoundingRule;
assert.equal(roundingFactorFor(customSpacing, 3), 1);
assert.equal(roundingFactorFor(customSpacing, 30), 4);

const stagedSpacingRule = {
  ...customSpacing,
  id: "rule-migrated-spacing-custom",
};
const migratedSpacing = {
  ...SPACING_DEFAULTS,
  scales: [
    SPACING_DEFAULTS.scales[0],
    {
      ...SPACING_DEFAULTS.scales[0],
      id: "custom",
      name: "Tight",
      roundingRuleId: stagedSpacingRule.id,
    },
  ],
  pendingRules: [stagedSpacingRule],
};

// Integrity: staged rules join the library, missing references fall back, built-ins are restored.
const normalized = normalizeRuleState({
  rules: RULE_DEFAULTS.filter(
    (candidate) => candidate.id !== WHOLE_NUMBERS_RULE_ID,
  ),
  typography: { ...TYPOGRAPHY_DEFAULTS, textRoundingRuleId: "gone" },
  spacing: migratedSpacing,
});
assert.ok(
  normalized.rules.some((candidate) => candidate.id === WHOLE_NUMBERS_RULE_ID),
);
assert.ok(
  normalized.rules.some(
    (candidate) => candidate.id === "rule-migrated-spacing-custom",
  ),
);
assert.equal(normalized.typography.textRoundingRuleId, WHOLE_NUMBERS_RULE_ID);
assert.equal(normalized.spacing.pendingRules, undefined);
assert.deepEqual(normalizeRuleState(normalized).corrections, [], "idempotent");
assert.deepEqual(
  normalizeRuleState({
    rules: [...RULE_DEFAULTS],
    typography: TYPOGRAPHY_DEFAULTS,
    spacing: SPACING_DEFAULTS,
  }).corrections,
  [],
  "shipped defaults need no correction",
);

// Consumers, impact, CRUD, deletion fallback, and undo.
const documents = {
  typography: TYPOGRAPHY_DEFAULTS,
  spacing: SPACING_DEFAULTS,
};
assert.deepEqual(
  consumersOf(SPACING_ROUNDING_RULE_ID, documents).map(
    (consumer) => consumer.label,
  ),
  ["Spacing › spacing"],
);
const coarse = { ...spacing, conditions: [], defaultOutcome: { factor: 32 } };
const [impact] = draftRuleImpact(coarse, RULE_DEFAULTS, documents);
assert.ok(impact.changed > 0);
assert.ok(
  impact.issues.includes("duplicate"),
  "coarse rounding collapses spacing values",
);

const store = createStore();
const shipped = designSystemDefaults.system;
const shippedConsumerCount =
  2 +
  (shipped.foundations.icons ? 1 : 0) +
  (shipped.styles?.recipes ?? []).reduce(
    (count, style) => count + style.applications.length,
    0,
  ) +
  (["spacing", "size", "radius"] as const).reduce(
    (count, domain) => count + shipped.foundations[domain].scales.length,
    0,
  ) +
  shipped.foundations.color.scales.filter((scale) => scale.customContrasts)
    .length +
  shipped.structures.structures.reduce(
    (count, structure) =>
      count + (structure.generation?.applications.length ?? 0),
    0,
  );
assert.equal(store.get(ruleConsumersAtom).length, shippedConsumerCount);
const custom = {
  ...createRule(),
  name: "Quarters",
  depth: 100 as const,
  defaultOutcome: { factor: 25 },
};
store.set(addRuleAtom, custom);
const globalConsumer = store
  .get(ruleConsumersAtom)
  .find((consumer) => consumer.label === "Spacing › spacing")!;
store.set(setRuleReferenceAtom, {
  consumer: globalConsumer,
  ruleId: custom.id,
});
assert.equal(
  store.get(spacingDocumentAtom).scales[0].roundingRuleId,
  custom.id,
);
store.set(replaceRuleAtom, { ...custom, defaultOutcome: { factor: 50 } });
assert.ok(
  store
    .get(generatedSpacingAtom)[0]
    .values.every(
      (value) => Math.abs(value.value * 2 - Math.round(value.value * 2)) < 1e-9,
    ),
);
store.set(replaceRuleAtom, {
  ...rule(WHOLE_NUMBERS_RULE_ID),
  defaultOutcome: { factor: 5 },
});
assert.equal(
  (
    store
      .get(rulesAtom)
      .find(
        (candidate) => candidate.id === WHOLE_NUMBERS_RULE_ID,
      ) as RoundingRule
  ).defaultOutcome.factor,
  1,
  "locked rules are read-only",
);
assert.equal(store.set(removeRuleAtom, WHOLE_NUMBERS_RULE_ID), null);
const otherConsumers = (["size", "radius"] as const).map((foundation) => {
  const consumer = store
    .get(ruleConsumersAtom)
    .find((candidate) => candidate.slot.foundation === foundation);
  assert.ok(consumer);
  store.set(setRuleReferenceAtom, { consumer, ruleId: custom.id });
  return consumer;
});
const publicationIdentities = structuredClone(store.get(browserTokenEditsAtom));
const removed = store.set(removeRuleAtom, custom.id)!;
assert.equal(
  store.get(spacingDocumentAtom).scales[0].roundingRuleId,
  WHOLE_NUMBERS_RULE_ID,
);
for (const consumer of otherConsumers)
  assert.equal(
    store
      .get(ruleConsumersAtom)
      .find((candidate) => candidate.id === consumer.id)!.ruleId,
    WHOLE_NUMBERS_RULE_ID,
    "Rule removal updates every consuming foundation together.",
  );
store.set(restoreRuleAtom, removed);
assert.equal(
  store.get(spacingDocumentAtom).scales[0].roundingRuleId,
  custom.id,
);
assert.ok(store.get(rulesAtom).some((candidate) => candidate.id === custom.id));
for (const consumer of otherConsumers)
  assert.equal(
    store
      .get(ruleConsumersAtom)
      .find((candidate) => candidate.id === consumer.id)!.ruleId,
    custom.id,
  );
const removedAgain = store.set(removeRuleAtom, custom.id)!;
store.set(setRuleReferenceAtom, {
  consumer: otherConsumers[0],
  ruleId: NO_ROUNDING_RULE_ID,
});
store.set(restoreRuleAtom, removedAgain);
assert.equal(
  store
    .get(ruleConsumersAtom)
    .find((candidate) => candidate.id === otherConsumers[0].id)!.ruleId,
  NO_ROUNDING_RULE_ID,
  "Undo preserves a consumer changed after deletion.",
);
assert.deepEqual(
  store.get(browserTokenEditsAtom),
  publicationIdentities,
  "Deleting and restoring a rule retains publication metadata.",
);
const textConsumer = store
  .get(ruleConsumersAtom)
  .find((consumer) => consumer.id === "typography/text-size")!;
store.set(setRuleReferenceAtom, {
  consumer: textConsumer,
  ruleId: "not-a-rule",
});
assert.equal(
  store.get(typographyDocumentAtom).textRoundingRuleId,
  TEXT_SIZE_ROUNDING_RULE_ID,
  "unknown rule ids are rejected",
);
assert.ok(createCondition(5, 2).id.startsWith("condition-"));

// Design rules show on Rules; output formatting rules show on Formatting.
const ruleTypes: RuleType[] = [
  "rounding",
  "tshirt-sizing",
  "generator",
  "scale-naming",
  "conditional",
];
const pages = Object.fromEntries(
  ruleTypes.map((type) => [type, rulePresentation(type).page]),
);
assert.deepEqual(pages, {
  rounding: "formatting",
  "tshirt-sizing": "rules",
  generator: "rules",
  "scale-naming": "formatting",
  conditional: "rules",
});
assert.deepEqual(
  ruleSectionsForPage("rules").map((section) => section.tabLabel),
  ["Generators", "Conditions"],
);
assert.deepEqual(
  ruleSectionsForPage("formatting").map((section) => section.tabLabel),
  ["Rounding", "Naming"],
);
const navStore = createStore();
assert.equal(navStore.get(rulesTabAtom), "generator");
assert.equal(navStore.get(formattingTabAtom), "rounding");
navStore.set(showRuleTypeAtom, "scale-naming");
assert.equal(navStore.get(activePageAtom), "formatting");
assert.equal(navStore.get(formattingTabAtom), "scale-naming");
navStore.set(showRuleTypeAtom, "conditional");
assert.equal(navStore.get(activePageAtom), "rules");
assert.equal(navStore.get(rulesTabAtom), "conditional");

// Rule cards draw what each rule does, through the same rule functions.
const cardStore = createStore();
const cardRules = () => cardStore.get(rulesAtom);
const cardContext = () => {
  const snapshot = cardStore.get(authoringSnapshotAtom);
  return {
    color: snapshot.colorSystem,
    modeSets: snapshot.modeSets,
    sources: conditionSources(
      cardStore.get(taxonomyDocumentAtom),
      snapshot.modeSets,
    ),
    rules: cardRules(),
  };
};
const generatorVisual = (id: string) =>
  generatorCardVisual(
    cardRules().find((rule) => rule.id === id) as TshirtSizingRule,
    cardStore.get(primitiveReferencesAtom),
    { rules: cardRules(), scaleTypes: cardStore.get(scaleTypesAtom) },
  );
const conditionalVisual = (id: string) =>
  conditionalCardVisual(
    cardRules().find((rule) => rule.id === id) as ConditionalRule,
    cardContext(),
  );
const labels = (visual: CardVisual) =>
  visual.status === "ready" ? visual.items.map((item) => item.label) : [];

const sizing = generatorVisual("rule-tshirt-sizing");
assert.equal(sizing.status, "ready");
assert.equal(labels(sizing).length, 5);
assert.equal(
  sizing.status === "ready" &&
    sizing.items.filter((item) => item.emphasized).length,
  1,
);
const unrelatedGenerator = cardRules().find(
  (rule) => isTshirtRule(rule) && rule.id !== "rule-tshirt-sizing",
)!;
const unrelatedBefore = generatorVisual(unrelatedGenerator.id);
const sizingRule = cardRules().find(
  (rule) => rule.id === "rule-tshirt-sizing",
) as TshirtSizingRule;
cardStore.set(replaceRuleAtom, {
  ...sizingRule,
  mappings: sizingRule.mappings.map((mapping) =>
    mapping.offset === 2 ? { ...mapping, offset: 3 } : mapping,
  ),
});
const resized = labels(generatorVisual("rule-tshirt-sizing"));
assert.deepEqual(resized.slice(0, 4), labels(sizing).slice(0, 4));
assert.notEqual(resized[4], labels(sizing)[4], "the edited size moves");
assert.deepEqual(generatorVisual(unrelatedGenerator.id), unrelatedBefore);

const interaction = conditionalVisual(INTERACTION_COLORS_RULE_ID);
assert.equal(interaction.status, "ready");
assert.equal(interaction.status === "ready" && interaction.columns, 3);
// One row per color-scheme mode: the default color, then hover and focus.
const rowsOf = (items: string[]) =>
  Array.from({ length: items.length / 3 }, (_, row) =>
    items.slice(row * 3, row * 3 + 3),
  );
const interactionRows = rowsOf(labels(interaction));
assert.ok(interactionRows.length >= 2);
assert.notEqual(interactionRows[0][1], interactionRows[0][0]);
const disabledBefore = cardRules()
  .filter((rule) => rule.type === "conditional")
  .filter((rule) => rule.id !== INTERACTION_COLORS_RULE_ID)
  .map((rule) => conditionalVisual(rule.id));
const interactionRule = cardRules().find(
  (rule) => rule.id === INTERACTION_COLORS_RULE_ID,
) as ConditionalRule;
cardStore.set(replaceRuleAtom, {
  ...interactionRule,
  otherwise: { offset: 2 },
});
const shiftedRows = rowsOf(
  labels(conditionalVisual(INTERACTION_COLORS_RULE_ID)),
);
const moved = shiftedRows.filter(
  (row, index) => row.join() !== interactionRows[index].join(),
);
assert.ok(moved.length > 0, "modes using the otherwise step move");
assert.ok(moved.length < shiftedRows.length, "the dark mode branch keeps");
assert.ok(
  moved.every((row) => row[0] === interactionRows[shiftedRows.indexOf(row)][0]),
  "default colors stay; only results move",
);
assert.deepEqual(
  cardRules()
    .filter((rule) => rule.type === "conditional")
    .filter((rule) => rule.id !== INTERACTION_COLORS_RULE_ID)
    .map((rule) => conditionalVisual(rule.id)),
  disabledBefore,
);

const cardGroups = ruleCardGroups(cardRules());
assert.deepEqual(
  cardGroups.flatMap((group) => group.rules.map((rule) => rule.id)).sort(),
  cardRules()
    .map((rule) => rule.id)
    .sort(),
  "every rule appears in exactly one group",
);
assert.equal(
  ruleCardGroups([{ ...interactionRule, applicability: { kind: "all" } }])[0]
    .label,
  "All value types",
);

// Detail-page previews: a view-only "Preview with" choice, labeled rows and columns.
const currentSizing = cardRules().find(
  (rule) => rule.id === "rule-tshirt-sizing",
) as TshirtSizingRule;
const sizingOptions = generatorPreviewOptions(
  currentSizing,
  cardStore.get(primitiveReferencesAtom),
);
assert.ok(sizingOptions.length > 0);
const previewWith = (anchorId: string | null) =>
  generatorCardVisual(
    currentSizing,
    cardStore.get(primitiveReferencesAtom),
    { rules: cardRules(), scaleTypes: cardStore.get(scaleTypesAtom) },
    anchorId,
  );
assert.deepEqual(previewWith(sizingOptions[0].id), previewWith(null));
assert.deepEqual(previewWith("not-a-scale"), previewWith(null));
if (sizingOptions.length > 1)
  assert.notDeepEqual(
    labels(previewWith(sizingOptions[1].id)),
    labels(previewWith(null)),
    "another scale changes the preview",
  );

const currentInteraction = cardRules().find(
  (rule) => rule.id === INTERACTION_COLORS_RULE_ID,
) as ConditionalRule;
const matrix = conditionalPreviewMatrix(currentInteraction, cardContext());
assert.equal(matrix.status, "ready");
if (matrix.status === "ready") {
  assert.equal(matrix.columns[0].label, "Default");
  assert.equal(matrix.columns.length, 3);
  assert.ok(
    matrix.columns.slice(1).every((column) => column.label !== column.id),
    "output columns use Registry labels",
  );
  const schemeSet = cardContext().modeSets.find((set) =>
    set.modes.some((mode) => mode.id === matrix.rows[0].id),
  )!;
  assert.deepEqual(
    matrix.rows.map((row) => row.label),
    schemeSet.modes.map((mode) => mode.name),
  );
  assert.deepEqual(
    matrix.rows.flatMap((row) => row.cells.map((cell) => cell.label)),
    labels(conditionalVisual(INTERACTION_COLORS_RULE_ID)),
    "the card and the detail preview agree",
  );
  const scales = conditionalPreviewOptions(cardContext().color);
  if (scales.length > 1) {
    const other = conditionalPreviewMatrix(
      currentInteraction,
      cardContext(),
      scales[1].id,
    );
    assert.ok(other.status === "ready");
    assert.notEqual(
      other.status === "ready" && other.rows[0].cells[0].label,
      matrix.rows[0].cells[0].label,
      "another color scale changes the preview",
    );
  }
}

// Leaving the detail page asks first only when something changed.
assert.equal(
  isRuleDraftDirty(
    currentSizing,
    structuredClone(currentSizing),
    emptyGeneratorEdit(),
  ),
  false,
);
assert.equal(
  isRuleDraftDirty(
    currentSizing,
    { ...currentSizing, name: `${currentSizing.name} 2` },
    emptyGeneratorEdit(),
  ),
  true,
);
assert.equal(
  isRuleDraftDirty(currentSizing, currentSizing, {
    terms: [],
    replacements: { a: "b" },
  }),
  true,
);

console.log("Rules checks passed.");
