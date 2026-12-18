// Copyright 2026 Adobe. All rights reserved.
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { useAtomValue, useSetAtom } from "jotai";
import { useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { presetVisibleModeSetsAtom } from "../features/modes/presetState";
import { displayedModeIdsAtom, resetModeAtom } from "../features/modes/preview";
import { AdaptiveControlsMenu } from "./AdaptiveControlsMenu";
import { ModeSetControl } from "./ModeSetControl";
import { ModesPicker } from "./ModesPicker";
import "./PreviewToolbar.css";

const toolbarStyles = style({
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 16,
  padding: 12,
  borderRadius: "xl",
  backgroundColor: "layer-1",
  boxShadow: "elevated",
});

export function PreviewToolbar({
  placement = "overlay",
  showAdaptiveControls = true,
}: {
  placement?: "overlay" | "header";
  showAdaptiveControls?: boolean;
}) {
  const sets = useAtomValue(presetVisibleModeSetsAtom);
  const displayed = useAtomValue(displayedModeIdsAtom);
  const reset = useSetAtom(resetModeAtom);
  const wrapper = useRef<HTMLDivElement>(null);
  const modes = useRef<HTMLDivElement>(null);
  const adaptive = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<"full" | "icon" | "combined">("full");
  useLayoutEffect(() => {
    const area = wrapper.current,
      modeMeasure = modes.current,
      adaptiveMeasure = adaptive.current;
    if (!area || !modeMeasure) return;
    const measure = (): typeof layout => {
      const available = area.clientWidth - (placement === "overlay" ? 24 : 0);
      const modeWidth = modeMeasure.getBoundingClientRect().width;
      const adaptiveWidth = adaptiveMeasure?.getBoundingClientRect().width ?? 0;
      const iconWidth =
        adaptiveMeasure?.querySelector("button")?.getBoundingClientRect()
          .height ?? 0;
      const gap = modeWidth && adaptiveWidth ? 16 : 0;
      return available >= modeWidth + adaptiveWidth + gap
        ? "full"
        : available >= modeWidth + iconWidth + gap
          ? "icon"
          : "combined";
    };
    let current = measure();
    // Resize callbacks run before paint; committing here keeps the toolbar in
    // step with the window instead of drawing one frame with the old layout.
    const observer = new ResizeObserver(() => {
      const next = measure();
      if (next === current) return;
      current = next;
      flushSync(() => setLayout(next));
    });
    [area, modeMeasure, adaptiveMeasure].forEach((element) => {
      if (element) observer.observe(element);
    });
    setLayout(current);
    return () => observer.disconnect();
  }, [placement, showAdaptiveControls]);
  return (
    <div
      ref={wrapper}
      className={
        placement === "header" ? "previewToolbarHeader" : "previewToolbarAnchor"
      }
    >
      <div
        role="group"
        aria-label="Design-system preview controls"
        data-component="PreviewToolbar"
        data-layout={layout}
        className={`${placement === "overlay" ? toolbarStyles : "previewToolbarInline"} previewToolbar`}
      >
        {layout === "combined" && sets.some((set) => set.modes.length >= 2) ? (
          <ModesPicker
            modeSets={sets}
            displayedModeIds={displayed}
            onSelectionChange={reset}
          />
        ) : (
          sets.map((set) => <ModeSetControl key={set.id} modeSet={set} />)
        )}
        {showAdaptiveControls && (
          <AdaptiveControlsMenu isIconOnly={layout !== "full"} />
        )}
      </div>
      <div className="previewControlMeasure" aria-hidden inert>
        <div ref={modes} className="previewModeMeasure">
          {sets.map((set) => (
            <ModeSetControl key={set.id} modeSet={set} />
          ))}
        </div>
        {showAdaptiveControls && (
          <div ref={adaptive}>
            <AdaptiveControlsMenu />
          </div>
        )}
      </div>
    </div>
  );
}
