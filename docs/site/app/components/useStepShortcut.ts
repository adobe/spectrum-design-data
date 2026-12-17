// Copyright 2026 Adobe. All rights reserved.
import { useEffect, useRef, type RefObject } from "react";
import { hasOpenModalDialog, isEditableEvent } from "../keyboard";

// Shared `[` and `]` step shortcut for sheet indexes. It ignores typing inside Spectrum inputs
// and pauses whenever a modal <dialog> is open.
export function useStepShortcut(
  rootRef: RefObject<HTMLElement | null>,
  step: (delta: number) => void,
) {
  const stepRef = useRef(step);
  useEffect(() => {
    stepRef.current = step;
  });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      )
        return;
      if (isEditableEvent(event) || hasOpenModalDialog(event)) return;
      const target = event.target as HTMLElement | null;
      const root = rootRef.current;
      if (
        target &&
        target !== document.body &&
        root &&
        !root.contains(target) &&
        !target.contains(root)
      )
        return;
      if (event.key === "]" || event.key === "[") {
        event.preventDefault();
        stepRef.current(event.key === "]" ? 1 : -1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [rootRef]);
}
