// Copyright 2026 Adobe. All rights reserved.
import type { PaneResize } from "./usePaneResize";
import "./PaneResizer.css";

/** The splitter for a pane sized by `usePaneResize`; place it after the pane. */
export function PaneResizer({
  resize,
  paneId,
  label,
}: {
  resize: PaneResize;
  paneId: string;
  label: string;
}) {
  return (
    <div
      role="separator"
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- focusable separator is the WAI-ARIA window splitter pattern
      tabIndex={0}
      aria-orientation="vertical"
      aria-controls={paneId}
      aria-label={label}
      className="paneResizer"
      {...resize.separatorProps}
    />
  );
}
