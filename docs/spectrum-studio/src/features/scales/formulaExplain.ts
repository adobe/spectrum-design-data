// Copyright 2026 Adobe. All rights reserved.
import { COMPARATORS, type RoundingRule } from "../logic/model";
import type { GeneratedScaleValue, ScaleSettings } from "./generate";
import { clampScaleRange } from "./stepNames";
import { scaleTypeLatex, scaleTypeValue, type ScaleType } from "./scaleType";

export interface FormulaPart {
  id: string;
  label: string;
  value: number;
  unit: "px" | "";
}

/** Everything the "How it works" section shows, read from a scale and its formula. */
export interface FormulaExplanation {
  name: string;
  description: string;
  /** General LaTeX, or null when a custom expression cannot be parsed. */
  latex: string | null;
  /** The same formula with this scale's numbers; null for custom expressions. */
  filledLatex: string | null;
  parts: FormulaPart[];
  /** First and last formula index the scale generates. */
  from: number;
  to: number;
  /** Raw value at any (also in-between) formula index. */
  rawAt: (index: number) => number;
  /** Sum of the raw values from the first index up to, not including, `index`. */
  sumBefore: (index: number) => number;
  /** LaTeX of the substitution at a formula index; null for custom expressions. */
  workedLatex: (index: number) => string | null;
  roundingName: string;
  roundingLines: string[];
}

export type FormulaRange = Pick<ScaleSettings, "below" | "above" | "startStep">;

/** Base and parameter values after overrides and mode bindings (`resolveScaleInputs`). */
export interface FormulaInputs {
  base: number;
  parameters: Readonly<Record<string, number>>;
}

/** Plain number text, trimmed to four decimals. */
export function formatNumber(value: number) {
  return String(Number(value.toFixed(4)));
}

const tex = (value: number) =>
  value < 0 ? `(${formatNumber(value)})` : formatNumber(value);

const LENGTH_PARTS = new Set(["offset", "step"]);

/** A rounding rule as plain lines, such as "< 12: nearest 1" and "Otherwise: nearest 2". */
export function roundingRuleLines(rule: RoundingRule) {
  const factorText = (factor: number) =>
    factor === 0
      ? "no rounding"
      : `nearest ${formatNumber(factor / (rule.depth ?? 1))}`;
  return [
    ...rule.conditions.map((condition) => {
      const symbol =
        COMPARATORS.find((item) => item.id === condition.comparator)?.symbol ??
        condition.comparator;
      return `${symbol} ${formatNumber(condition.threshold)}: ${factorText(condition.outcome.factor)}`;
    }),
    `${rule.conditions.length ? "Otherwise" : "Always"}: ${factorText(rule.defaultOutcome.factor)}`,
  ];
}

export function explainFormula({
  scaleType,
  inputs: { base, parameters },
  range,
  rule,
  multiplier = 1,
}: {
  scaleType: ScaleType;
  inputs: FormulaInputs;
  range: FormulaRange;
  /** Omitted for scales that are not rounded, such as shadow blur. */
  rule?: RoundingRule;
  multiplier?: number;
}): FormulaExplanation {
  const { below, above } = clampScaleRange(range.below, range.above);
  const start = range.startStep ?? 0;
  const from = start - below;
  const to = start + above;
  const kind = scaleType.kind;
  const ratio = parameters.ratio ?? 1;
  const offset = kind === "geometric" ? (parameters.offset ?? 0) : 0;
  const step = parameters.step ?? 0;
  const times = multiplier === 1 ? "" : ` \\cdot ${tex(multiplier)}`;
  const wrap = (body: string) => (multiplier === 1 ? body : `(${body})`);
  const rawAt = (index: number) =>
    scaleTypeValue(scaleType, index, base, parameters) * multiplier;

  const parts: FormulaPart[] = [
    { id: "base", label: "Base", value: base, unit: "px" },
    ...scaleType.parameters.map((parameter) => ({
      id: parameter.id,
      label: parameter.label,
      value: parameters[parameter.id],
      unit:
        kind !== "expression" && LENGTH_PARTS.has(parameter.id)
          ? ("px" as const)
          : ("" as const),
    })),
    ...(multiplier === 1
      ? []
      : [
          {
            id: "multiplier",
            label: "Multiplier",
            value: multiplier,
            unit: "" as const,
          },
        ]),
  ];

  const substitute = (index: string): string | null => {
    if (kind === "linear")
      return wrap(`${tex(base)} + ${index} \\cdot ${tex(step)}`) + times;
    if (kind === "type-scale")
      return `${tex(base)} \\cdot ${tex(ratio)}^{${index}}${times}`;
    if (kind === "geometric")
      return (
        wrap(
          `(${tex(base)} ${offset < 0 ? "+" : "-"} ${formatNumber(Math.abs(offset))}) \\cdot ${tex(ratio)}^{${index}} ${offset < 0 ? "-" : "+"} ${formatNumber(Math.abs(offset))}`,
        ) + times
      );
    return null;
  };

  const sumBefore = (index: number) => {
    const count = index - from;
    if (kind === "linear")
      return (
        multiplier * (count * base + (step * (from + index - 1) * count) / 2)
      );
    if (kind === "type-scale" || kind === "geometric") {
      if (ratio === 1) return multiplier * base * count;
      return (
        multiplier *
        (((base - offset) * (Math.pow(ratio, index) - Math.pow(ratio, from))) /
          (ratio - 1) +
          offset * count)
      );
    }
    // Custom formulas have no closed form: whole steps, then a share of the next one.
    let sum = 0;
    const whole = Math.floor(index);
    for (let k = from; k < whole; k++) sum += rawAt(k);
    return sum + (index - whole) * rawAt(whole);
  };

  const roundingLines = rule ? roundingRuleLines(rule) : [];

  return {
    name: scaleType.name,
    description: scaleType.description,
    latex: scaleTypeLatex(scaleType),
    filledLatex: substitute("i"),
    parts,
    from,
    to,
    rawAt,
    sumBefore,
    workedLatex: (index) => substitute(`{${formatNumber(index)}}`),
    roundingName: rule?.name ?? "",
    roundingLines,
  };
}

/** Change from one generated value to the next, in percent; first and last only. */
export function growthRange(
  values: readonly Pick<GeneratedScaleValue, "value">[],
) {
  const changes = values
    .slice(1)
    .map((entry, index) =>
      values[index].value > 0
        ? Math.round((entry.value / values[index].value - 1) * 100)
        : null,
    )
    .filter((change): change is number => change !== null);
  return changes.length
    ? { first: changes[0], last: changes[changes.length - 1] }
    : null;
}

export interface FormulaChartBox {
  index: number;
  x: number;
  size: number;
}

/**
 * Squares sit side by side, each followed by a gap in proportion to its size, so a square's
 * left edge is (1 + gap) × the sum of the values before it. The line runs through the
 * squares' top-left corners using the formula itself: a constant ratio draws a straight line.
 */
export function formulaChart(
  explanation: FormulaExplanation,
  values: readonly Pick<GeneratedScaleValue, "index" | "value">[],
  startStep = 0,
  gap = 0.5,
  samplesPerStep = 20,
) {
  const x = (index: number) => (1 + gap) * explanation.sumBefore(index);
  const boxes: FormulaChartBox[] = values.map((entry) => {
    const index = entry.index + startStep;
    return { index, x: x(index), size: Math.max(entry.value, 1) };
  });
  const height = Math.max(...boxes.map((box) => box.size), 0) + 4;
  const last = boxes[boxes.length - 1];
  const width = last ? last.x + last.size : 0;
  const points: [number, number][] = [];
  const steps = (explanation.to - explanation.from) * samplesPerStep;
  for (let k = 0; k <= steps; k++) {
    const index = explanation.from + k / samplesPerStep;
    points.push([x(index), height - explanation.rawAt(index)]);
  }
  return { width, height, boxes, points };
}

export type FormulaChart = ReturnType<typeof formulaChart>;

/**
 * The same layout for values with no formula of their own, such as icon sizes that follow a
 * line height: each left edge is (1 + gap) × the unrounded values before it, and the line
 * joins the unrounded values.
 */
export function valuesChart(
  values: readonly Pick<GeneratedScaleValue, "index" | "raw" | "value">[],
  gap = 0.5,
): FormulaChart {
  let left = 0;
  const lefts = values.map((entry) => {
    const x = left;
    left += (1 + gap) * entry.raw;
    return x;
  });
  const boxes: FormulaChartBox[] = values.map((entry, position) => ({
    index: entry.index,
    x: lefts[position],
    size: Math.max(entry.value, 1),
  }));
  const height =
    Math.max(...values.map((entry) => Math.max(entry.raw, entry.value, 1)), 0) +
    4;
  const last = boxes[boxes.length - 1];
  const width = last ? last.x + last.size : 0;
  const points = values.map((entry, position): [number, number] => [
    lefts[position],
    height - entry.raw,
  ]);
  return { width, height, boxes, points };
}
