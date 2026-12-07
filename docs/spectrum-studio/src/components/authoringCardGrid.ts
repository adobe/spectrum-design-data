// Copyright 2026 Adobe. All rights reserved.

/** Narrowest card on the Foundations, Structures and Styles landing pages. */
export const AUTHORING_CARD_MIN_WIDTH = 350;

/**
 * S2 CardView grid settings (regular density). CardView places cards in code, so CSS cannot set a
 * minimum card width. It uses the XL grid while two XL columns fit and drops to L below that.
 */
const XL = { min: 340, max: 460, space: 24 };
const L = { min: 270, max: 370, space: 20 };
const XL_TWO_COLUMNS = XL.min * 2 + XL.space * 3;

export interface AuthoringCardGrid {
  /** Width to give the CardView so every column is at least the minimum card width. */
  width: number;
  /** Space CardView leaves before the first column; cancelled so cards line up with the heading. */
  inlineInset: number;
  /** Space CardView leaves above the first row. */
  blockInset: number;
}

function inset(width: number, columns: number, grid: typeof XL): number {
  const itemWidth = Math.max(
    grid.min,
    Math.min(
      grid.max,
      width,
      Math.floor((width - grid.space * columns) / columns),
    ),
  );
  return Math.max(0, Math.floor((width - columns * itemWidth) / (columns + 1)));
}

/** Picks a CardView width so S2's grid only adds a column when each card can be 350px or wider. */
export function authoringCardGrid(available: number): AuthoringCardGrid {
  const space = Math.max(0, Math.floor(available));
  if (space >= XL_TWO_COLUMNS) {
    const columns = Math.floor(space / (AUTHORING_CARD_MIN_WIDTH + XL.space));
    // One pixel below the width at which S2 would add another column.
    const width = Math.min(space, (columns + 1) * (XL.min + XL.space) - 1);
    return {
      width,
      inlineInset: inset(width, columns, XL),
      blockInset: XL.space,
    };
  }
  const width = Math.min(space, 2 * (L.min + L.space) - 1);
  return { width, inlineInset: inset(width, 1, L), blockInset: L.space };
}
