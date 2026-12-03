// Copyright 2026 Adobe. All rights reserved.
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { overSpectrumCheckerboard } from "../../components/transparencyBackground";

const preview = style({
  display: "block",
  flexShrink: 0,
  width: { default: 128, isSmall: 20 },
  height: { default: 32, isSmall: 20 },
  borderRadius: "sm",
  borderStyle: "solid",
  borderWidth: 1,
  borderColor: "gray-200",
  backgroundColor: "layer-2",
});

export function ScaleColorPreview({
  colors,
  positions,
  continuous = true,
  label,
  background,
  size = "M",
  interpolation,
  fluid = false,
  checkerboard = false,
}: {
  colors: readonly string[];
  positions?: readonly number[];
  continuous?: boolean;
  label: string;
  background?: string;
  size?: "S" | "M";
  interpolation?: "oklab" | "oklch";
  fluid?: boolean;
  /** Draws the colors over Spectrum's opacity checkerboard, for colors with alpha. */
  checkerboard?: boolean;
}) {
  const stops = colors.flatMap((color, index) =>
    continuous
      ? [
          `${color} ${(positions?.[index] ?? (colors.length > 1 ? index / (colors.length - 1) : 0)) * 100}%`,
        ]
      : [
          `${color} ${(index / colors.length) * 100}%`,
          `${color} ${((index + 1) / colors.length) * 100}%`,
        ],
  );
  const gradient = stops.length
    ? `linear-gradient(to right${continuous && interpolation ? ` in ${interpolation}` : ""}, ${stops.join(", ")})`
    : undefined;
  if (fluid && !continuous)
    return (
      <span
        role="group"
        aria-label={label}
        style={{
          display: "flex",
          gap: 4,
          height: 32,
          minWidth: 0,
          backgroundColor: background,
        }}
      >
        {colors.map((color, index) => (
          <span
            key={index}
            role="img"
            aria-label={`Color ${index + 1}: ${color}`}
            style={{
              flex: "1 1 0",
              minWidth: 0,
              borderRadius: 4,
              background: color,
            }}
          />
        ))}
      </span>
    );
  return (
    <span
      role="img"
      aria-label={label}
      className={preview({ isSmall: size === "S" })}
      style={{
        ...(fluid && { width: "100%", height: 32, minWidth: 0 }),
        ...(gradient &&
          (checkerboard
            ? overSpectrumCheckerboard(gradient)
            : { background: gradient })),
        ...(background !== undefined && { backgroundColor: background }),
      }}
    />
  );
}
