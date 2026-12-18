// Copyright 2026 Adobe. All rights reserved.
import { COMPONENT_SIZES } from "../foundations/componentSizes";
import {
  liveTshirtRow,
  selectedTshirtRows,
} from "../design-data/tshirtArtifacts";
import type { TshirtArtifactBundle } from "../design-data/tshirtTypes";
import type { PrimitiveReference } from "../tokens/primitiveReferences";

export interface BindingSizeResult {
  size: string;
  /** The foundation step the result lands on; absent for an in-between literal. */
  target?: string;
  /** Pixels, as drawn by the preview. */
  value: number;
  warning?: string;
}

const sizeOrder = (size: string) => {
  const index = COMPONENT_SIZES.findIndex((item) => item.id === size);
  return index < 0 ? COMPONENT_SIZES.length : index;
};

/**
 * Per-size results for one structure binding, read from the same generated
 * rows the preview draws, so the editor never recomputes them.
 */
export function bindingSizeResults(
  bundle: TshirtArtifactBundle,
  structureId: string,
  bindingId: string,
  selection: Record<string, string>,
  references: readonly PrimitiveReference[],
  options: Record<string, string> = {},
): BindingSizeResult[] {
  const sizes = [
    ...new Set(
      bundle.semantics
        .filter(
          (row) =>
            row.structureId === structureId &&
            row.bindingIds.includes(bindingId),
        )
        .map((row) => row.size),
    ),
  ].sort((a, b) => sizeOrder(a) - sizeOrder(b));
  return sizes.flatMap((size) => {
    const row = selectedTshirtRows(
      bundle,
      structureId,
      size,
      selection,
      options,
    ).find((item) => item.bindingIds.includes(bindingId));
    if (!row) return [];
    try {
      const live = liveTshirtRow(row, references);
      const value = live.target.value;
      if (typeof value !== "number") return [];
      return [
        {
          size,
          ...(live.targetKind !== "literal" && { target: live.target.name }),
          value,
          ...(live.mapping.warning && { warning: live.mapping.warning }),
        },
      ];
    } catch {
      return [];
    }
  });
}

/** One menu line per size, for example "M  size-100 · 7px". */
export const bindingSizeResultLine = (result: BindingSizeResult) =>
  `${result.size.toUpperCase()}  ${result.target ? `${result.target} · ` : ""}${result.value}px`;
