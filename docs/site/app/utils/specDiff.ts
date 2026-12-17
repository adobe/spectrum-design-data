// Copyright 2026 Adobe. All rights reserved.
// Pure diffing for component specification rows so designers can see which tokens and values
// changed from the component's default state or default options.
import type { ComponentInfo } from "../types";
import { defaultDraw, type DrawState } from "./componentOptions.ts";

export interface SpecRow {
  part: string;
  prop: string;
  context?: string;
  token: string;
  value: string;
  swatch?: string;
}

export interface AnnotatedSpecRow extends SpecRow {
  diff: "same" | "changed" | "added";
  previousToken?: string;
  previousValue?: string;
  previousSwatch?: string;
}

export interface SpecDiffResult {
  rows: AnnotatedSpecRow[];
  changedCount: number;
  addedCount: number;
  removed: SpecRow[];
}

export interface DiffBaseline {
  label: string;
  draw: DrawState;
}

// Picks the closest baseline to compare the active drawing against: Default state when a non-default
// state is selected, or Default options when options diverge from the component defaults.
export function baselineDrawForDiff(
  component: ComponentInfo,
  draw: DrawState,
): DiffBaseline | null {
  if (draw.state !== "default") {
    return { label: "Default state", draw: { ...draw, state: "default" } };
  }
  const base = defaultDraw(component);
  const baseOpts = base.options;
  const activeKeys = Object.keys(draw.options);
  const baseKeys = Object.keys(baseOpts);
  const differs =
    activeKeys.length !== baseKeys.length ||
    activeKeys.some((key) => draw.options[key] !== baseOpts[key]);
  if (differs) {
    return {
      label: "Default options",
      draw: { ...draw, options: { ...baseOpts } },
    };
  }
  return null;
}

function keyedRows(rows: readonly SpecRow[]): [string, SpecRow][] {
  const seen = new Map<string, number>();
  return rows.map((row) => {
    const baseKey = `${row.part}\0${row.prop}\0${row.context ?? ""}`;
    const occurrence = seen.get(baseKey) ?? 0;
    seen.set(baseKey, occurrence + 1);
    return [`${baseKey}\0${occurrence}`, row];
  });
}

export function diffSpecRows(
  current: readonly SpecRow[],
  baseline: readonly SpecRow[],
): SpecDiffResult {
  const baseEntries = keyedRows(baseline);
  const baseMap = new Map<string, SpecRow>(baseEntries);
  const matchedKeys = new Set<string>();

  let changedCount = 0;
  let addedCount = 0;
  const rows: AnnotatedSpecRow[] = keyedRows(current).map(([key, row]) => {
    const prev = baseMap.get(key);
    if (!prev) {
      addedCount++;
      return { ...row, diff: "added" };
    }
    matchedKeys.add(key);
    if (prev.token !== row.token || prev.value !== row.value) {
      changedCount++;
      return {
        ...row,
        diff: "changed",
        previousToken: prev.token,
        previousValue: prev.value,
        previousSwatch: prev.swatch,
      };
    }
    return { ...row, diff: "same" };
  });

  const removed: SpecRow[] = [];
  for (const [key, row] of baseEntries) {
    if (!matchedKeys.has(key)) removed.push(row);
  }

  return { rows, changedCount, addedCount, removed };
}
