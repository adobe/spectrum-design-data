// Copyright 2026 Adobe. All rights reserved.
import { useLayoutEffect, useRef } from "react";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { startSystemLoader } from "./systemLoaderAnimation";
import "./SystemLoader.css";

const colors = style({
  color: "neutral-subdued",
  "--system-loader-accent": { type: "color", value: "accent" },
});

/**
 * A loading state for token views: on a faint dot grid, a value flows from a base node through an
 * alias to its outputs, then fades and starts again somewhere new, while a soft spotlight drifts
 * across the grid. Like PageSkeleton, it fades in after a short delay so quick loads show nothing.
 * `page` fills the region it sits in; `dialog` is a fixed-height block for a dialog body.
 */
export function SystemLoader({
  variant = "page",
  label,
}: {
  variant?: "page" | "dialog";
  label: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  // Set up before the first paint: loads block the page right after it, and the animations must
  // already be handed to the browser by then.
  useLayoutEffect(() => {
    if (rootRef.current) return startSystemLoader(rootRef.current);
  }, []);
  return (
    <div
      ref={rootRef}
      className={`systemLoader ${colors}`}
      data-component="SystemLoader"
      data-variant={variant}
      role="status"
      aria-label={label}
    >
      <div className="systemLoaderDots" />
      <div className="systemLoaderSpot">
        <div className="systemLoaderDots" />
      </div>
      <div className="systemLoaderChains" aria-hidden="true" />
    </div>
  );
}
