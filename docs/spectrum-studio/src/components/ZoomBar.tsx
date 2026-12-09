// Copyright 2026 Adobe. All rights reserved.
import { ActionButton, Tooltip, TooltipTrigger } from "@react-spectrum/s2";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import FullScreen from "@react-spectrum/s2/icons/FullScreen";
import FullScreenExit from "@react-spectrum/s2/icons/FullScreenExit";
import ZoomFitToScreen from "@react-spectrum/s2/icons/ZoomFitToScreen";
import ZoomIn from "@react-spectrum/s2/icons/ZoomIn";
import ZoomOut from "@react-spectrum/s2/icons/ZoomOut";
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { NumberField } from "./fields/NumberField";
import {
  MAX_CANVAS_ZOOM,
  MIN_CANVAS_ZOOM,
  canvasZoomShortcut,
  measureContentBounds,
  stepZoom,
  type CanvasZoomCommand,
} from "../panels/design/useCanvasPanZoom";
import "./ZoomBar.css";

const barStyles = style({
  display: "flex",
  alignItems: "center",
  gap: 4,
  padding: 8,
  borderRadius: "xl",
  backgroundColor: "layer-1",
  boxShadow: "elevated",
});
const percentStyles = style({ width: 80 });

type Point = { x: number; y: number };
type Box = { x: number; y: number; width: number; height: number };

/** The parts of `useCanvasPanZoom` the bar drives. */
export interface ZoomBarCanvas {
  zoom: number;
  pan: Point;
  zoomTo(target: number, point: Point): void;
  fitBounds(bounds: Box, frame: { width: number; height: number }): void;
}

const TEXT_ENTRY = "input, textarea, select, [contenteditable='true']";

/**
 * Floating zoom controls for a pan-and-zoom canvas: zoom out, an editable
 * percentage, zoom in, fit and (when a target is given) full screen. Keyboard
 * shortcuts work while focus is inside the stage or the full-screen target.
 */
// E5: one shared floating zoom bar for every design canvas.
export function ZoomBar({
  canvas,
  stage,
  content,
  fullScreenTarget,
  onError,
}: {
  canvas: ZoomBarCanvas;
  stage: RefObject<HTMLElement | null>;
  content: RefObject<HTMLElement | null>;
  fullScreenTarget?: RefObject<HTMLElement | null>;
  onError?: (error: unknown) => void;
}) {
  const [fullScreen, setFullScreen] = useState(false);
  const center = () => {
    const element = stage.current;
    return {
      x: (element?.clientWidth ?? 0) / 2,
      y: (element?.clientHeight ?? 0) / 2,
    };
  };
  const run = (command: CanvasZoomCommand) => {
    if (command === "in" || command === "out")
      canvas.zoomTo(stepZoom(canvas.zoom, command === "in" ? 1 : -1), center());
    else if (command === "actual") canvas.zoomTo(1, center());
    else {
      const frame = stage.current;
      const drawn = content.current;
      const bounds =
        frame && drawn && measureContentBounds(frame, drawn, canvas);
      if (frame && bounds)
        canvas.fitBounds(bounds, {
          width: frame.clientWidth,
          height: frame.clientHeight,
        });
    }
  };
  const latest = useRef(run);
  latest.current = run;
  useEffect(() => {
    const target = fullScreenTarget?.current ?? stage.current;
    if (!target) return;
    const keydown = (event: KeyboardEvent) => {
      const element = event.target instanceof Element ? event.target : null;
      const command = canvasZoomShortcut(event, !!element?.closest(TEXT_ENTRY));
      if (!command) return;
      event.preventDefault();
      latest.current(command);
    };
    target.addEventListener("keydown", keydown);
    return () => target.removeEventListener("keydown", keydown);
  }, [fullScreenTarget, stage]);
  useEffect(() => {
    if (!fullScreenTarget) return;
    const changed = () =>
      setFullScreen(document.fullscreenElement === fullScreenTarget.current);
    document.addEventListener("fullscreenchange", changed);
    return () => document.removeEventListener("fullscreenchange", changed);
  }, [fullScreenTarget]);
  const toggleFullScreen = async () => {
    const target = fullScreenTarget?.current;
    if (target && document.fullscreenElement === target)
      await document.exitFullscreen();
    else if (target) await target.requestFullscreen();
  };
  const button = (
    label: string,
    icon: ReactNode,
    onPress: () => void,
    isDisabled = false,
  ) => (
    <TooltipTrigger>
      <ActionButton
        isQuiet
        size="S"
        aria-label={label}
        isDisabled={isDisabled}
        onPress={onPress}
      >
        {icon}
      </ActionButton>
      <Tooltip>{label}</Tooltip>
    </TooltipTrigger>
  );
  return (
    <div className="zoomBarAnchor">
      <div role="toolbar" aria-label="Canvas zoom" className={barStyles}>
        {button(
          "Zoom out",
          <ZoomOut />,
          () => run("out"),
          canvas.zoom <= MIN_CANVAS_ZOOM,
        )}
        <NumberField
          size="S"
          layout="flex"
          aria-label="Zoom"
          value={canvas.zoom}
          minValue={MIN_CANVAS_ZOOM}
          maxValue={MAX_CANVAS_ZOOM}
          step={0.01}
          hideStepper
          formatOptions={{ style: "percent", maximumFractionDigits: 0 }}
          onChange={(value) => {
            if (Number.isFinite(value)) canvas.zoomTo(value, center());
          }}
          styles={percentStyles}
        />
        {button(
          "Zoom in",
          <ZoomIn />,
          () => run("in"),
          canvas.zoom >= MAX_CANVAS_ZOOM,
        )}
        {button("Fit to screen", <ZoomFitToScreen />, () => run("fit"))}
        {fullScreenTarget &&
          button(
            fullScreen ? "Exit full screen" : "Full screen",
            fullScreen ? <FullScreenExit /> : <FullScreen />,
            () => {
              void toggleFullScreen().catch((error: unknown) =>
                onError?.(error),
              );
            },
            !document.fullscreenEnabled,
          )}
      </div>
    </div>
  );
}
