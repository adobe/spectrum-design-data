// Copyright 2026 Adobe. All rights reserved.
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { PageSkeleton } from "./PageSkeleton";
import "./PageTransition.css";

const FADE_IN: Keyframe[] = [{ opacity: 0 }, { opacity: 1 }];

/**
 * Swaps top-level pages smoothly. While the next page loads, the current page fades out behind a
 * page-shaped skeleton, or `loader` when given (after a short delay, so quick loads skip it);
 * when `pageKey` changes the new page fades in. A `viewKey` change (a drill-in opening or closing)
 * replays the same fade-in without remounting the page, so its own state, such as focus return,
 * is kept. The content sits in its own stacking layer, so nothing on the old page can show
 * through the skeleton.
 */
export function PageTransition({
  pageKey,
  viewKey = "",
  isPending,
  label = "Loading page",
  loader,
  children,
}: {
  pageKey: string;
  viewKey?: string;
  isPending: boolean;
  label?: string;
  loader?: ReactNode;
  children?: ReactNode;
}) {
  const contentRef = useRef<HTMLDivElement>(null);
  const shown = useRef({ pageKey, viewKey });
  useLayoutEffect(() => {
    const previous = shown.current;
    shown.current = { pageKey, viewKey };
    // A new page remounts and fades in through CSS; only a view change needs a replay.
    if (previous.pageKey !== pageKey || previous.viewKey === viewKey) return;
    const content = contentRef.current;
    if (typeof content?.animate !== "function") return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    content.animate(FADE_IN, { duration: 160, easing: "ease-out" });
  }, [pageKey, viewKey]);
  return (
    <div
      className="pageTransition"
      data-component="PageTransition"
      data-derived-state={isPending ? "pending" : "ready"}
      aria-busy={isPending || undefined}
    >
      <div
        key={pageKey}
        ref={contentRef}
        className="pageTransitionContent"
        data-leaving={isPending || undefined}
      >
        {children}
      </div>
      {isPending && (
        <div className="pageTransitionSkeleton">
          {loader ?? <PageSkeleton label={label} />}
        </div>
      )}
    </div>
  );
}
