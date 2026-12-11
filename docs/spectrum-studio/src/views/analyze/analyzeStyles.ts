// Copyright 2026 Adobe. All rights reserved.
import { style } from "@react-spectrum/s2/style" with { type: "macro" };

export const analyzeNoteStyles = style({
  font: "body-sm",
  color: "neutral-subdued",
  margin: 0,
});
export const analyzeTableScrollStyles = style({
  overflow: "auto",
  maxHeight: 420,
  minWidth: 0,
});
export const analyzeTableStyles = style({
  width: "full",
  borderCollapse: "collapse",
  font: "body-sm",
  fontSize: "[12px]",
});
export const analyzeTableHeaderStyles = style({
  textAlign: "start",
  font: "detail",
  fontSize: "[12px]",
  color: "neutral-subdued",
  padding: 8,
  position: "sticky",
  top: 0,
  backgroundColor: "layer-1",
});
export const analyzeTableCellStyles = style({
  textAlign: "start",
  padding: 8,
  borderTopWidth: 1,
  borderStyle: "solid",
  borderColor: "gray-200",
});
