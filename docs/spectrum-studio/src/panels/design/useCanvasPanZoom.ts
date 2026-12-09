// Copyright 2026 Adobe. All rights reserved.
import {
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";

const CONTROLS =
  "button, input, textarea, select, [role='button'], [role='combobox'], [role='switch'], [role='radio'], [role='checkbox']";

export const MIN_CANVAS_ZOOM = 0.25;
export const MAX_CANVAS_ZOOM = 2.5;

export function fitCanvas(
  content: { width: number; height: number },
  frame: { width: number; height: number },
) {
  const zoom = Math.min(
    1,
    Math.max(
      MIN_CANVAS_ZOOM,
      Math.min(
        (frame.width - 48) / Math.max(1, content.width),
        (frame.height - 48) / Math.max(1, content.height),
      ),
    ),
  );
  return { zoom, pan: { x: 24, y: 24 } };
}

export const clampCanvasZoom = (zoom: number) =>
  Math.min(MAX_CANVAS_ZOOM, Math.max(MIN_CANVAS_ZOOM, zoom));

/** Sets the zoom while the content under `point` stays put. */
export function zoomToPoint(
  pan: { x: number; y: number },
  zoom: number,
  point: { x: number; y: number },
  target: number,
) {
  const next = clampCanvasZoom(target);
  return {
    zoom: next,
    pan: {
      x: point.x - ((point.x - pan.x) / zoom) * next,
      y: point.y - ((point.y - pan.y) / zoom) * next,
    },
  };
}

/** Zooms around a point so the content under the pointer stays put. */
export function zoomAround(
  pan: { x: number; y: number },
  zoom: number,
  point: { x: number; y: number },
  deltaY: number,
) {
  return zoomToPoint(pan, zoom, point, zoom * Math.exp(-deltaY * 0.001));
}

/** One zoom-in (1) or zoom-out (-1) step from the zoom bar or keyboard. */
export const stepZoom = (zoom: number, direction: 1 | -1) =>
  clampCanvasZoom(direction > 0 ? zoom * 1.25 : zoom / 1.25);

/**
 * Fits and centers content whose untransformed box is `bounds` (in viewport
 * coordinates) inside `frame`. Never enlarges past 100%.
 */
export function fitBounds(
  bounds: { x: number; y: number; width: number; height: number },
  frame: { width: number; height: number },
) {
  const { zoom } = fitCanvas(bounds, frame);
  return {
    zoom,
    pan: {
      x: (frame.width - bounds.width * zoom) / 2 - bounds.x * zoom,
      y: (frame.height - bounds.height * zoom) / 2 - bounds.y * zoom,
    },
  };
}

export type CanvasZoomCommand = "in" | "out" | "fit" | "actual";

/** Untransformed box around everything drawn inside `content`. */
export function measureContentBounds(
  stage: HTMLElement,
  content: HTMLElement,
  canvas: { zoom: number; pan: { x: number; y: number } },
) {
  const origin = stage.getBoundingClientRect();
  const rects = [...content.children]
    .map((child) => child.getBoundingClientRect())
    .filter((rect) => rect.width > 0 || rect.height > 0);
  if (!rects.length) return null;
  const left = Math.min(...rects.map((rect) => rect.left));
  const top = Math.min(...rects.map((rect) => rect.top));
  const right = Math.max(...rects.map((rect) => rect.right));
  const bottom = Math.max(...rects.map((rect) => rect.bottom));
  return {
    x: (left - origin.left - canvas.pan.x) / canvas.zoom,
    y: (top - origin.top - canvas.pan.y) / canvas.zoom,
    width: (right - left) / canvas.zoom,
    height: (bottom - top) / canvas.zoom,
  };
}

/** Maps a key press to a zoom command: Cmd/Ctrl +, −, 0 and Shift+1. */
export function canvasZoomShortcut(
  event: Pick<
    KeyboardEvent,
    "key" | "code" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey"
  >,
  isTextEntry: boolean,
): CanvasZoomCommand | null {
  const command = event.metaKey || event.ctrlKey;
  if (command && !event.altKey) {
    if (event.key === "=" || event.key === "+") return "in";
    if (event.key === "-" || event.key === "_") return "out";
    if (event.key === "0") return "actual";
    return null;
  }
  if (
    event.shiftKey &&
    !event.altKey &&
    event.code === "Digit1" &&
    !isTextEntry
  )
    return "fit";
  return null;
}

/**
 * Shared canvas pan and zoom. Drag empty canvas (or hold Space over a
 * selectable item) to pan; the wheel zooms. A drag never also counts as a click.
 */
export function useCanvasPanZoom(selectable: string) {
  const gesture = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    panX: number;
    panY: number;
    moved: boolean;
  } | null>(null);
  const suppressClick = useRef(false);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [spacePressed, setSpacePressed] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const stageProps = {
    role: "application" as const,
    tabIndex: 0,
    "data-panning": isPanning || undefined,
    onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.button !== 0 || !(event.target instanceof Element)) return;
      const target = event.target;
      if (
        target.closest(CONTROLS) ||
        (!spacePressed && target.closest(selectable))
      )
        return;
      gesture.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        panX: pan.x,
        panY: pan.y,
        moved: false,
      };
      event.currentTarget.setPointerCapture(event.pointerId);
      setIsPanning(true);
      event.preventDefault();
    },
    onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => {
      const current = gesture.current;
      if (!current || current.pointerId !== event.pointerId) return;
      const dx = event.clientX - current.startX;
      const dy = event.clientY - current.startY;
      if (Math.hypot(dx, dy) > 3) current.moved = true;
      setPan({ x: current.panX + dx, y: current.panY + dy });
    },
    onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => {
      const current = gesture.current;
      if (!current || current.pointerId !== event.pointerId) return;
      suppressClick.current = current.moved;
      gesture.current = null;
      setIsPanning(false);
      if (event.currentTarget.hasPointerCapture(event.pointerId))
        event.currentTarget.releasePointerCapture(event.pointerId);
    },
    onPointerCancel: () => {
      gesture.current = null;
      setIsPanning(false);
    },
    onClickCapture: (event: ReactMouseEvent<HTMLDivElement>) => {
      if (!suppressClick.current) return;
      suppressClick.current = false;
      event.preventDefault();
      event.stopPropagation();
    },
    onWheel: (event: ReactWheelEvent<HTMLDivElement>) => {
      event.preventDefault();
      const frame = event.currentTarget.getBoundingClientRect();
      const next = zoomAround(
        pan,
        zoom,
        { x: event.clientX - frame.left, y: event.clientY - frame.top },
        event.deltaY,
      );
      setPan(next.pan);
      setZoom(next.zoom);
    },
    onKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>) => {
      if (event.key === " " && event.target === event.currentTarget) {
        event.preventDefault();
        setSpacePressed(true);
      }
    },
    onKeyUp: (event: ReactKeyboardEvent<HTMLDivElement>) => {
      if (event.key === " " && event.target === event.currentTarget)
        setSpacePressed(false);
    },
    onBlur: () => setSpacePressed(false),
  };
  const apply = (next: { zoom: number; pan: { x: number; y: number } }) => {
    setPan(next.pan);
    setZoom(next.zoom);
  };
  return {
    stageProps,
    zoom,
    pan,
    reset() {
      setPan({ x: 0, y: 0 });
      setZoom(1);
    },
    fit(
      content: { width: number; height: number },
      frame: { width: number; height: number },
    ) {
      apply(fitCanvas(content, frame));
    },
    fitBounds(
      bounds: { x: number; y: number; width: number; height: number },
      frame: { width: number; height: number },
    ) {
      apply(fitBounds(bounds, frame));
    },
    zoomAt(deltaY: number, point: { x: number; y: number }) {
      apply(zoomAround(pan, zoom, point, deltaY));
    },
    zoomTo(target: number, point: { x: number; y: number }) {
      apply(zoomToPoint(pan, zoom, point, target));
    },
    viewportStyle: {
      transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
    },
  };
}
