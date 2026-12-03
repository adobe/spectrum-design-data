// Copyright 2026 Adobe. All rights reserved.
import { isScaleIndex } from "../scales/swatchIndices";
import type { TaxonomyNameReference } from "../taxonomy/naming";

export interface OpacityLevel {
  id: string;
  value: number;
  scaleIndex?: number;
  rows: { [modeKey: string]: string };
}

/** Links a Palette color, or holds a custom CSS color. Its alpha is ignored. */
export type TransparentKeyColor =
  | { paletteColorId: string }
  | { value: string };

/** One key color shown at every opacity level; swatches are derived, never stored. */
export interface TransparentScale {
  /** @pattern ^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$ */
  id: string;
  /** Registered Color family term used in generated names. */
  nameRef: TaxonomyNameReference;
  /** Uses each level's base value in every mode, and adds the `static` term. */
  static: boolean;
  keyColor: TransparentKeyColor;
}

export interface OpacityDocument {
  schemaVersion: 1;
  polarityCompensation: number;
  levels: OpacityLevel[];
  transparentScales?: TransparentScale[];
}

export const isAlpha = (value: unknown): value is number =>
  typeof value === "number" &&
  Number.isFinite(value) &&
  value >= 0 &&
  value <= 1;

const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

function isTransparentScale(value: unknown): value is TransparentScale {
  if (
    !object(value) ||
    typeof value.id !== "string" ||
    !uuid.test(value.id) ||
    typeof value.static !== "boolean" ||
    !object(value.nameRef) ||
    typeof value.nameRef.categoryId !== "string" ||
    !uuid.test(value.nameRef.categoryId) ||
    typeof value.nameRef.termId !== "string" ||
    !uuid.test(value.nameRef.termId) ||
    !object(value.keyColor)
  )
    return false;
  const keys = Object.keys(value.keyColor);
  return (
    keys.length === 1 &&
    (typeof value.keyColor.paletteColorId === "string" ||
      (typeof value.keyColor.value === "string" &&
        value.keyColor.value.trim() !== ""))
  );
}

export function isOpacityDocument(value: unknown): value is OpacityDocument {
  if (
    !object(value) ||
    value.schemaVersion !== 1 ||
    !isAlpha(value.polarityCompensation) ||
    !Array.isArray(value.levels) ||
    (value.transparentScales !== undefined &&
      !Array.isArray(value.transparentScales))
  )
    return false;
  const identities = new Set<string>();
  const scales = (value.transparentScales ?? []) as unknown[];
  if (
    !scales.every((scale) => {
      if (!isTransparentScale(scale) || identities.has(scale.id)) return false;
      identities.add(scale.id);
      return true;
    })
  )
    return false;
  return value.levels.every((level: unknown) => {
    if (
      !object(level) ||
      typeof level.id !== "string" ||
      !uuid.test(level.id) ||
      !isAlpha(level.value) ||
      (level.scaleIndex !== undefined && !isScaleIndex(level.scaleIndex)) ||
      !object(level.rows)
    )
      return false;
    for (const id of [level.id, ...Object.values(level.rows)]) {
      if (typeof id !== "string" || !uuid.test(id) || identities.has(id))
        return false;
      identities.add(id);
    }
    return true;
  });
}
