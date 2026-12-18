// Copyright 2026 Adobe. All rights reserved.
import {
  startTransition,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
} from "react";

const STEP = 16;
const LARGE_STEP = 64;

export interface PaneResizeOptions {
  /** The pane being resized; its parent's width sets the largest size. */
  paneRef: RefObject<HTMLElement | null>;
  width: number;
  onWidthChange: (width: number) => void;
  minWidth: number;
  /** Space kept for the content beside the pane. */
  minRemaining: number;
  /** Restored on double-click. */
  defaultWidth: number;
}

export type PaneResize = ReturnType<typeof usePaneResize>;

/**
 * Width state for a pane with a focusable splitter after it (WAI-ARIA window
 * splitter pattern). Drag, arrow keys (Shift for larger steps), Home and End
 * resize the pane; double-click restores the default width. The width is
 * clamped to the pane's container so the neighboring content keeps its room.
 * Give the pane `paneWidth` and a CSS `max-width` of `100% - minRemaining`, so
 * window resizes clamp it in CSS without waiting for React.
 * Render the splitter with `PaneResizer`.
 */
export function usePaneResize({
  paneRef,
  width,
  onWidthChange,
  minWidth,
  minRemaining,
  defaultWidth,
}: PaneResizeOptions) {
  const [maxWidth, setMaxWidth] = useState(Number.POSITIVE_INFINITY);
  useEffect(() => {
    const container = paneRef.current?.parentElement;
    if (!container) return;
    const observer = new ResizeObserver(([entry]) => {
      const next = Math.max(minWidth, entry.contentRect.width - minRemaining);
      // Only the splitter's values depend on this; CSS already clamps the pane.
      startTransition(() => setMaxWidth(next));
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [paneRef, minWidth, minRemaining]);
  const clamp = (value: number) =>
    Math.round(Math.min(maxWidth, Math.max(minWidth, value)));
  const renderedWidth = clamp(width);
  const [isDragging, setDragging] = useState(false);
  const dragStart = useRef({ x: 0, width: 0 });
  // Moving toward the inline end grows the pane in both LTR and RTL.
  const inlineDirection = () =>
    paneRef.current && getComputedStyle(paneRef.current).direction === "rtl"
      ? -1
      : 1;

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStart.current = { x: event.clientX, width: renderedWidth };
    setDragging(true);
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!isDragging) return;
    onWidthChange(
      clamp(
        dragStart.current.width +
          inlineDirection() * (event.clientX - dragStart.current.x),
      ),
    );
  }

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDragging(false);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = (event.shiftKey ? LARGE_STEP : STEP) * inlineDirection();
    let next: number | undefined;
    if (event.key === "ArrowRight") next = renderedWidth + step;
    else if (event.key === "ArrowLeft") next = renderedWidth - step;
    else if (event.key === "Home") next = minWidth;
    else if (event.key === "End" && Number.isFinite(maxWidth)) next = maxWidth;
    if (next === undefined) return;
    event.preventDefault();
    onWidthChange(clamp(next));
  }

  return {
    renderedWidth,
    paneWidth: Math.round(Math.max(minWidth, width)),
    separatorProps: {
      "aria-valuemin": minWidth,
      "aria-valuemax": Number.isFinite(maxWidth) ? maxWidth : undefined,
      "aria-valuenow": renderedWidth,
      "aria-valuetext": `${renderedWidth} pixels`,
      "data-dragging": isDragging || undefined,
      onPointerDown,
      onPointerMove,
      onPointerUp: endDrag,
      onPointerCancel: endDrag,
      onKeyDown,
      onDoubleClick: () => onWidthChange(clamp(defaultWidth)),
    },
  };
}
