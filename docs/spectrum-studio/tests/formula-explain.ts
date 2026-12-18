// Copyright 2026 Adobe. All rights reserved.
import assert from "node:assert/strict";
import type { RoundingRule } from "../src/features/logic/model";
import {
  explainFormula,
  formulaChart,
  growthRange,
  valuesChart,
} from "../src/features/scales/formulaExplain";
import type { ScaleType } from "../src/features/scales/scaleType";

const rule: RoundingRule = {
  id: "r",
  name: "Spacing rounding",
  description: "",
  type: "rounding",
  depth: 1,
  defaultOutcome: { factor: 4 },
  conditions: [
    { id: "c", comparator: "lt", threshold: 8, outcome: { factor: 2 } },
  ],
};
const parameter = (id: string, label: string, value: number) => ({
  id,
  label,
  default: value,
  step: 1,
  overridable: true,
  adaptable: false,
});
const geometric: ScaleType = {
  id: "g",
  name: "Spacing",
  description: "Grows by a ratio.",
  kind: "geometric",
  base: { default: 8, step: 1, overridable: true, adaptable: true },
  parameters: [
    parameter("ratio", "Ratio", 1.5),
    parameter("offset", "Offset", -6),
  ],
};
const linear: ScaleType = {
  ...geometric,
  id: "l",
  kind: "linear",
  parameters: [parameter("step", "Step", 8)],
};
const custom: ScaleType = {
  ...geometric,
  id: "x",
  kind: "expression",
  expression: "base * (i + 2)",
  parameters: [],
};
const range = { below: 2, above: 4 };
const inputs = { base: 8, parameters: { ratio: 1.5, offset: -6, step: 8 } };

// Geometric: filled formula, parts and rounding lines come from the data.
const g = explainFormula({ scaleType: geometric, inputs, range, rule });
assert.equal(g.filledLatex, "(8 + 6) \\cdot 1.5^{i} - 6");
assert.deepEqual(
  g.parts.map((part) => `${part.label} ${part.value}${part.unit}`),
  ["Base 8px", "Ratio 1.5", "Offset -6px"],
);
assert.deepEqual(g.roundingLines, ["< 8: nearest 2", "Otherwise: nearest 4"]);
assert.equal(g.roundingName, "Spacing rounding");
assert.equal(g.from, -2);
assert.equal(g.to, 4);
assert.equal(g.workedLatex(2), "(8 + 6) \\cdot 1.5^{{2}} - 6");

// Keep the base visible and normalize signs without evaluating the coefficient.
for (const offset of [-6, 0, 6]) {
  const explanation = explainFormula({
    scaleType: geometric,
    inputs: { base: 8, parameters: { ratio: 1.2025, offset } },
    range,
  });
  const coefficient = offset < 0 ? "(8 + 6)" : `(8 - ${offset})`;
  const adjustment = offset < 0 ? "- 6" : `+ ${offset}`;
  assert.equal(
    explanation.filledLatex,
    `${coefficient} \\cdot 1.2025^{i} ${adjustment}`,
  );
  assert.equal(
    explanation.workedLatex(-2),
    `${coefficient} \\cdot 1.2025^{{-2}} ${adjustment}`,
  );
  assert.equal(explanation.parts[0].value, 8);
  assert.equal(explanation.parts[1].value, 1.2025);
  assert.equal(explanation.parts[2].value, offset);
  assert.equal(explanation.rawAt(0), 8);
  assert.equal(explanation.rawAt(1), (8 - offset) * 1.2025 + offset);
}

// Rounding with depth and no conditions.
assert.deepEqual(
  explainFormula({
    scaleType: geometric,
    inputs,
    range,
    rule: { ...rule, depth: 10, conditions: [], defaultOutcome: { factor: 5 } },
  }).roundingLines,
  ["Always: nearest 0.5"],
);

// Closed-form sums agree with adding the raw values.
for (const type of [geometric, linear, custom]) {
  const explanation = explainFormula({ scaleType: type, inputs, range, rule });
  let sum = 0;
  for (let index = explanation.from; index <= explanation.to; index++) {
    assert.ok(Math.abs(explanation.sumBefore(index) - sum) < 1e-9, type.id);
    sum += explanation.rawAt(index);
  }
}

// Changing an input (an override or a mode binding) changes the numbers shown.
const wider = explainFormula({
  scaleType: geometric,
  inputs: { base: 10, parameters: { ratio: 2, offset: -6 } },
  range,
  rule,
});
assert.equal(wider.filledLatex, "(10 + 6) \\cdot 2^{i} - 6");
assert.equal(wider.parts[0].value, 10);
assert.equal(wider.rawAt(1), 26);

// startStep shifts the range; the multiplier is shown and applied.
const shifted = explainFormula({
  scaleType: linear,
  inputs,
  range: { ...range, startStep: 3 },
  rule,
  multiplier: 1.25,
});
assert.equal(shifted.from, 1);
assert.equal(shifted.rawAt(1), (8 + 8) * 1.25);
assert.equal(shifted.filledLatex, "(8 + i \\cdot 8) \\cdot 1.25");
assert.equal(shifted.parts.at(-1)?.label, "Multiplier");

// Other built-in formulas show their resolved inputs, not formula defaults.
for (const [kind, parameters, filled, worked, raw] of [
  [
    "type-scale",
    { ratio: 1.25 },
    "12 \\cdot 1.25^{i} \\cdot 1.5",
    "12 \\cdot 1.25^{{2}} \\cdot 1.5",
    28.125,
  ],
  [
    "linear",
    { step: 3 },
    "(12 + i \\cdot 3) \\cdot 1.5",
    "(12 + {2} \\cdot 3) \\cdot 1.5",
    27,
  ],
  [
    "geometric",
    { ratio: 1.25, offset: -4 },
    "((12 + 4) \\cdot 1.25^{i} - 4) \\cdot 1.5",
    "((12 + 4) \\cdot 1.25^{{2}} - 4) \\cdot 1.5",
    31.5,
  ],
] as const) {
  const explanation = explainFormula({
    scaleType: {
      ...geometric,
      kind,
      parameters: Object.entries(parameters).map(([id, value]) =>
        parameter(id, id, value + 1),
      ),
    },
    inputs: { base: 12, parameters },
    range,
    multiplier: 1.5,
  });
  assert.equal(explanation.filledLatex, filled);
  assert.equal(explanation.workedLatex(2), worked);
  assert.equal(explanation.rawAt(2), raw);
}

// Custom formulas have LaTeX but no substituted line.
const c = explainFormula({ scaleType: custom, inputs, range, rule });
assert.equal(c.filledLatex, null);
assert.ok(c.latex);

// A constant ratio draws a straight line through each square's top-left corner.
const pure = { ...geometric, parameters: geometric.parameters.slice(0, 1) };
const pureExplain = explainFormula({
  scaleType: pure,
  inputs: { base: 8, parameters: { ratio: 1.5 } },
  range,
  rule,
});
const values = [-2, -1, 0, 1, 2, 3, 4].map((index) => ({
  index,
  value: pureExplain.rawAt(index),
}));
const chart = formulaChart(pureExplain, values);
assert.equal(chart.boxes.length, 7);
assert.equal(chart.boxes[0].x, 0);
const slope = (a: [number, number], b: [number, number]) =>
  (b[1] - a[1]) / (b[0] - a[0]);
const first = slope(chart.points[0], chart.points[10]);
const last = slope(chart.points.at(-11)!, chart.points.at(-1)!);
assert.ok(Math.abs(first - last) < 1e-9);
const box = chart.boxes[3];
const point = chart.points[(box.index - pureExplain.from) * 20];
assert.ok(Math.abs(point[0] - box.x) < 1e-9);
assert.ok(Math.abs(chart.height - point[1] - box.size) < 1e-9);

// An offset bends the line.
const bent = formulaChart(g, values);
assert.ok(
  Math.abs(
    slope(bent.points[0], bent.points[10]) -
      slope(bent.points.at(-11)!, bent.points.at(-1)!),
  ) > 1e-3,
);

// Without a rounding rule (elevation), no rounding is shown.
const unrounded = explainFormula({ scaleType: geometric, inputs, range });
assert.deepEqual(unrounded.roundingLines, []);
assert.equal(unrounded.roundingName, "");
assert.equal(unrounded.filledLatex, g.filledLatex);

assert.deepEqual(growthRange([{ value: 4 }, { value: 8 }, { value: 10 }]), {
  first: 100,
  last: 25,
});
assert.equal(growthRange([{ value: 4 }]), null);

// Values with no formula (icons that follow a line height) use the same layout and line.
const plain = valuesChart(
  values.map((entry) => ({ ...entry, raw: entry.value })),
);
assert.deepEqual(
  plain.boxes.map((entry) => Number(entry.x.toFixed(6))),
  chart.boxes.map((entry) => Number(entry.x.toFixed(6))),
);
assert.equal(plain.points.length, values.length);
assert.ok(
  Math.abs(
    slope(plain.points[0], plain.points[1]) -
      slope(plain.points.at(-2)!, plain.points.at(-1)!),
  ) < 1e-9,
);
const stepped = valuesChart([
  { index: 0, raw: 16, value: 16 },
  { index: 1, raw: 20, value: 20 },
]);
assert.equal(stepped.boxes[1].x, 24);
assert.deepEqual(stepped.points[1], [24, stepped.height - 20]);
assert.deepEqual(valuesChart([]).boxes, []);

console.log("Formula explanations match their scale data.");
