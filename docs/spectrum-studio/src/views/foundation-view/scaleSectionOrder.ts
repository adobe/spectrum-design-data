// Copyright 2026 Adobe. All rights reserved.

export interface ScaleSectionSlot<T> {
  kind: "how" | "scale";
  /** Section id: `how-<id>`, `scale-<id>`, or the single-scale id. */
  id: string;
  item: T;
  /** True when the page has more than one scale, so titles must name the scale. */
  named: boolean;
}

/**
 * Orders each scale's "How it works" directly before its own section. A page with one
 * scale keeps `singleId` for that scale's section.
 */
export function scaleSectionSlots<T extends { id: string; hasHow: boolean }>(
  items: readonly T[],
  singleId?: string,
): ScaleSectionSlot<T>[] {
  const named = items.length > 1;
  return items.flatMap((item) => [
    ...(item.hasHow
      ? [{ kind: "how" as const, id: `how-${item.id}`, item, named }]
      : []),
    {
      kind: "scale" as const,
      id: !named && singleId ? singleId : `scale-${item.id}`,
      item,
      named,
    },
  ]);
}
