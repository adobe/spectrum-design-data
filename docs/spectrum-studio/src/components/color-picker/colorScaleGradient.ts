// Copyright 2026 Adobe. All rights reserved.
import type { ColorSystemDocument } from "../../features/color-system/model";
import { buildScaleData } from "../../features/color-system/scaleGeneration";

/** The CSS gradient that previews a color scale's ramp. */
export function colorScaleGradient(
  scale: ColorSystemDocument["scales"][number],
  colorOutput: ColorSystemDocument["settings"]["colorOutput"],
): string {
  return `linear-gradient(to right, ${buildScaleData(scale, colorOutput)
    .ramp.map((color) => color.css)
    .join(", ")})`;
}
