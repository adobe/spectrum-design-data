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

/** Zooms around a point so the content under the pointer stays put. */
export function zoomAround(
  pan: { x: number; y: number },
  zoom: number,
  point: { x: number; y: number },
  deltaY: number,
) {
  const next = Math.min(
    MAX_CANVAS_ZOOM,
    Math.max(MIN_CANVAS_ZOOM, zoom * Math.exp(-deltaY * 0.001)),
  );
  return {
    zoom: next,
    pan: {
      x: point.x - ((point.x - pan.x) / zoom) * next,
      y: point.y - ((point.y - pan.y) / zoom) * next,
    },
  };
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
  return {
    stageProps,
    viewportStyle: {
      transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
    },
  };
}
