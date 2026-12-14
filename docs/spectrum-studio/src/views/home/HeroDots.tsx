// Copyright 2026 Adobe. All rights reserved.
import { useEffect, useRef } from "react";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { startHeroDots } from "./heroDotAnimation";

const colors = style({
  color: "neutral-subdued",
  "--home-hero-dot-accent": { type: "color", value: "accent" },
});

export function HeroDots({ colorScheme }: { colorScheme: "light" | "dark" }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (canvas?.parentElement)
      return startHeroDots(canvas, canvas.parentElement);
  }, [colorScheme]);
  return (
    <canvas ref={ref} aria-hidden="true" className={`homeHeroDots ${colors}`} />
  );
}
