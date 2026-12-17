// Copyright 2026 Adobe. All rights reserved.
// Pure merging and part-grouping for component drawing token tables.
import type { AnnotatedSpecRow } from "./specDiff.ts";

export interface MergedSpecRow extends AnnotatedSpecRow {
  mergedProps?: readonly string[];
  displayProp: string;
}

export interface SpecPartGroup {
  part: string;
  rows: MergedSpecRow[];
}

// Above this row count, part groups collapse by default so heavy drawings (Date picker, Tree view)
// stay scannable without thousands of pixels of flat table rows.
export const PART_COLLAPSE_THRESHOLD = 16;

interface SymmetricPair {
  a: string;
  b: string;
  mergedProp: string;
  labelFor: (context?: string) => string;
}

const SYMMETRIC_PAIRS: readonly SymmetricPair[] = [
  {
    a: "paddingInlineStart",
    b: "paddingInlineEnd",
    mergedProp: "paddingInline",
    labelFor: (context) => context ?? "Spacing (start and end)",
  },
  {
    a: "paddingBlockStart",
    b: "paddingBlockEnd",
    mergedProp: "paddingBlock",
    labelFor: (context) => context ?? "Spacing (top and bottom)",
  },
  {
    a: "width",
    b: "height",
    mergedProp: "size",
    labelFor: (context) =>
      context ? `${context} (width and height)` : "Size (width and height)",
  },
];

function canMergePair(
  first: AnnotatedSpecRow,
  second: AnnotatedSpecRow,
): SymmetricPair | null {
  if (
    first.part !== second.part ||
    first.token !== second.token ||
    first.value !== second.value ||
    first.diff !== second.diff ||
    first.previousToken !== second.previousToken ||
    first.previousValue !== second.previousValue
  ) {
    return null;
  }
  for (const pair of SYMMETRIC_PAIRS) {
    if (
      (first.prop === pair.a && second.prop === pair.b) ||
      (first.prop === pair.b && second.prop === pair.a)
    ) {
      return pair;
    }
  }
  return null;
}

// Combines paired-axis rows (start/end padding, top/bottom padding, width/height) when they share
// the exact same part, token, value, and diff state, keeping order stable.
export function mergeSymmetricSpecRows(
  rows: readonly AnnotatedSpecRow[],
): MergedSpecRow[] {
  const consumed = new Set<number>();
  const out: MergedSpecRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    if (consumed.has(i)) continue;
    const row = rows[i];
    let merged: MergedSpecRow | null = null;
    for (let j = i + 1; j < rows.length; j++) {
      if (consumed.has(j)) continue;
      const pair = canMergePair(row, rows[j]);
      if (pair) {
        consumed.add(j);
        const sharedContext =
          row.context && row.context === rows[j].context
            ? row.context
            : (row.context ?? rows[j].context);
        merged = {
          ...row,
          prop: pair.mergedProp,
          context: sharedContext,
          mergedProps: [row.prop, rows[j].prop],
          displayProp: pair.labelFor(sharedContext),
        };
        break;
      }
    }
    if (merged) {
      out.push(merged);
    } else {
      out.push({
        ...row,
        displayProp: row.context ?? row.prop,
      });
    }
  }
  return out;
}

// Groups spec rows by component part, ordered by the component's anatomy declaration first.
export function groupSpecRowsByPart(
  rows: readonly MergedSpecRow[],
  anatomyOrder: readonly string[],
): SpecPartGroup[] {
  const byPart = new Map<string, MergedSpecRow[]>();
  for (const row of rows) {
    const list = byPart.get(row.part);
    if (list) list.push(row);
    else byPart.set(row.part, [row]);
  }
  const orderIndex = new Map(anatomyOrder.map((name, idx) => [name, idx]));
  return [...byPart.entries()]
    .sort(([a], [b]) => {
      const ia = orderIndex.get(a);
      const ib = orderIndex.get(b);
      if (ia !== undefined && ib !== undefined) return ia - ib;
      if (ia !== undefined) return -1;
      if (ib !== undefined) return 1;
      return a.localeCompare(b);
    })
    .map(([part, partRows]) => ({ part, rows: partRows }));
}
