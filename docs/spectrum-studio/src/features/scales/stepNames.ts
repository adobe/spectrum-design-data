// Copyright 2026 Adobe. All rights reserved.
export const SCALE_BELOW_MAX = 9;
export const SCALE_ABOVE_MAX = 40;
const BELOW_STEP_SIZES = [50, 25, 20, 10, 5, 2, 1] as const;

/** Largest clean step that keeps all below-base indices under 100. */
export function belowStepSize(below: number) {
  const count = Math.max(1, Math.round(below));
  return BELOW_STEP_SIZES.find((size) => count * size < 100) ?? 1;
}

export function scaleStepName(index: number, below: number) {
  return index >= 0 ? (index + 1) * 100 : 100 + index * belowStepSize(below);
}

/** Custom step numbers keyed by position relative to the base (for example `"-1": 85`). Unlisted positions keep the default name. */
export type ScaleStepNames = { [position: string]: number };

/** Step number for one position, honoring the scale's custom step numbers. */
export function scaleStepNameFor(
  index: number,
  below: number,
  stepNames?: ScaleStepNames,
) {
  return stepNames?.[String(index)] ?? scaleStepName(index, below);
}

/** Custom step numbers must use whole-number positions and positive whole numbers that keep the in-range steps ascending. Positions outside the range are kept but unused. */
export function isScaleStepNames(
  value: unknown,
  below: number,
  above: number,
): value is ScaleStepNames {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const names = value as Record<string, unknown>;
  for (const [key, step] of Object.entries(names)) {
    const position = Number(key);
    if (
      String(position) !== key ||
      !Number.isSafeInteger(position) ||
      !Number.isSafeInteger(step) ||
      (step as number) <= 0
    )
      return false;
  }
  let previous = 0;
  for (let index = -below; index <= above; index++) {
    const step = scaleStepNameFor(index, below, names as ScaleStepNames);
    if (step <= previous) return false;
    previous = step;
  }
  return true;
}

/** Gives one position a custom step number; the default number clears the custom entry. Throws when the numbers would no longer go up. */
export function renameScaleStep(
  stepNames: ScaleStepNames | undefined,
  below: number,
  above: number,
  index: number,
  step: number,
): ScaleStepNames {
  if (!Number.isSafeInteger(step) || step <= 0)
    throw new Error("Enter a positive whole number.");
  const next = { ...stepNames };
  if (step === scaleStepName(index, below)) delete next[String(index)];
  else next[String(index)] = step;
  if (!isScaleStepNames(next, below, above))
    throw new Error(
      "Step numbers must go up from the smallest step to the largest.",
    );
  return next;
}

/** Step numbers this position can take while keeping the scale in order. */
export function scaleStepNameOptions(
  registered: readonly number[],
  below: number,
  above: number,
  index: number,
  stepNames?: ScaleStepNames,
) {
  const lower =
    index > -below ? scaleStepNameFor(index - 1, below, stepNames) : 0;
  const upper =
    index < above
      ? scaleStepNameFor(index + 1, below, stepNames)
      : Number.POSITIVE_INFINITY;
  const current = scaleStepNameFor(index, below, stepNames);
  return [...new Set([...registered, current])]
    .filter(
      (step) => Number.isSafeInteger(step) && step > lower && step < upper,
    )
    .sort((a, b) => a - b);
}

export function clampScaleRange(below: number, above: number) {
  return {
    below: Math.min(SCALE_BELOW_MAX, Math.max(0, Math.round(below))),
    above: Math.min(SCALE_ABOVE_MAX, Math.max(0, Math.round(above))),
  };
}
