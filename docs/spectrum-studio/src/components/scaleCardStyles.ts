// Copyright 2026 Adobe. All rights reserved.
import { style } from "@react-spectrum/s2/style" with { type: "macro" };

/** Scale cards that open an editor popover (Color scales, Transparent color scales). */
export const scaleCardListStyles = style({
  display: "flex",
  flexDirection: "column",
  gap: 12,
  minWidth: 0,
});
export const scaleCardRowStyles = style({
  display: "flex",
  alignItems: "center",
  gap: 4,
  width: "full",
});
export const scaleCardTriggerStyles = style({
  display: "flex",
  alignItems: "start",
  justifyContent: "start",
  columnGap: 8,
  width: "full",
  minHeight: 44,
  padding: 4,
  cursor: "default",
  textAlign: "start",
});
export const scaleCardNameStyles = style({ truncate: true, color: "neutral" });
export const scalePopoverEditorStyles = style({
  display: "flex",
  flexDirection: "column",
  gap: 16,
  padding: 16,
  color: "neutral",
});
