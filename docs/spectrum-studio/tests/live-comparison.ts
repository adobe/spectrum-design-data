// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import {
  compareDesignData,
  type AnalysisInput,
} from "../src/features/design-data/comparison";
import {
  authoringSummary,
  selectComparisonGroup,
} from "../src/features/insights/comparisonSummary";
import { summarizeModeResults } from "../src/features/design-data/modeResults";
import { computeAnalysisComparison } from "../src/features/design-data/analysisWork";
import { createStore } from "jotai";
import { comparisonSelectionAtom } from "../src/features/design-data/comparisonSelection";

const input: AnalysisInput = {
  source: {
    kind: "reference",
    root: "fixture",
    hash: "fixture",
    version: "1.0.0",
    revision: "fixture",
    dirty: false,
    validator: "fixture",
  },
  records: [],
  categories: [],
  schemas: [],
  errors: [],
  limitations: [],
  inventoryStatus: "complete",
};
const report = compareDesignData(input, input);
assert(report.colorOpacity);
const assessment = report.colorOpacity;
assessment.exactPercent = 50;
assessment.resolution = {};
const row = (
  id: string,
  verdict: "pass" | "acceptable" | "fail" | "unassessable",
) => ({
  id,
  verdict,
  context: { colorScheme: "light", contrast: "regular" },
  reference: {
    id,
    identity: id,
    category: "tokens",
    name: id,
    source: "fixture",
    pointer: "",
    classification: "authored" as const,
  },
  issues: [],
  appChain: [],
  referenceChain: [],
});
assessment.concepts = [
  {
    id: "color",
    type: "color",
    label: "color",
    verdict: "fail",
    differences: [],
    rows: [
      row("exact", "pass"),
      row("near", "acceptable"),
      row("different", "fail"),
      row("unknown", "unassessable"),
    ],
  },
  {
    id: "opacity",
    type: "opacity",
    label: "opacity",
    verdict: "pass",
    differences: [],
    rows: [row("opacity", "pass")],
  },
];
const groups = authoringSummary(report);
assert.deepEqual(
  selectComparisonGroup(groups, { foundation: "color" })!.counts,
  { pass: 1, acceptable: 1, fail: 1, unassessable: 1 },
);
const light = selectComparisonGroup(groups, {
  modes: { colorScheme: "light" },
})!;
assert.equal(light.total, 5);
assert.deepEqual(
  light.counts,
  summarizeModeResults(assessment.concepts).find(
    (group) => group.axis === "colorScheme",
  )!.counts,
);
assert.equal(
  selectComparisonGroup(groups, { modes: { contrast: "regular" } })!.total,
  5,
  "Independent axes each count required values; they are not a Cartesian denominator.",
);
const updated = structuredClone(report);
updated.colorOpacity!.concepts[0].rows[2].verdict = "pass";
assert.deepEqual(
  selectComparisonGroup(authoringSummary(updated), { foundation: "color" })!
    .counts,
  { pass: 2, acceptable: 1, fail: 0, unassessable: 1 },
);
assert.deepEqual(
  selectComparisonGroup(authoringSummary(updated), { foundation: "opacity" }),
  selectComparisonGroup(groups, { foundation: "opacity" }),
  "An upstream color change leaves the unrelated opacity group unchanged.",
);
assert(
  authoringSummary(report, true).every(
    (group) => group.counts.unassessable === group.total,
  ),
);
const noEvidence = structuredClone(report);
noEvidence.colorOpacity!.exactPercent = null;
assert(
  authoringSummary(noEvidence).every(
    (group) => group.counts.unassessable === group.total,
  ),
);
assessment.concepts = [];
assert.deepEqual(authoringSummary(report), []);

const store = createStore();
store.set(comparisonSelectionAtom, { source: "manifest", foundation: "color" });
assert.equal(store.get(comparisonSelectionAtom).source, "manifest");
store.set(comparisonSelectionAtom, {
  source: "defaults",
  modes: { contrast: "regular" },
});
assert.deepEqual(store.get(comparisonSelectionAtom), {
  source: "defaults",
  modes: { contrast: "regular" },
});

// A tiny cached authoring input proves that the candidate uses the same result
// and excludes unsupported token types without reading browser state.
const colorId = "11111111-1111-4111-8111-111111111111";
const record = {
  id: colorId,
  identity: colorId,
  conceptId: colorId,
  name: "fixture-color",
  structuredName: { property: "color" },
  category: "tokens",
  source: "fixture",
  pointer: "",
  classification: "generated" as const,
  value: "rgb(255, 0, 0)",
};
const source = {
  ...input,
  records: [record],
  source: { ...input.source, kind: "defaults" as const },
};
const reference = {
  ...input,
  records: [{ ...record, value: "rgb(0, 0, 255)" }],
};
const candidate = await computeAnalysisComparison(
  {
    type: "compare",
    source: { dataset: "defaults" },
    cachedApp: source,
    reference,
    resolveValues: true,
  },
  async (value, base) => ({
    ...value,
    resolvedValues: [
      {
        id: colorId,
        context: {},
        value: value.records[0].value,
        chain: [],
        issue: null,
      },
    ],
    valueResolution: {
      datasetHash: value.source.hash,
      ...(base && { referenceHash: base.source.hash }),
      contextPolicy: "fixture",
      engine: "fixture",
    },
  }),
);
assert.equal(
  candidate.manifestCandidate?.manifest.overrides[0]?.target,
  colorId,
);
assert(
  candidate.report?.colorOpacity?.concepts.some((concept) =>
    concept.rows.some((value) => value.reference.identity === colorId),
  ),
);
console.log(
  "Live summaries preserve mode denominators, unknown evidence, upstream propagation, navigation and read-only candidate identity.",
);
