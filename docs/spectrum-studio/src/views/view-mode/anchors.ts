// Copyright 2026 Adobe. All rights reserved.

export const sectionAnchor = (id: string) => `view-mode-${id}`;

/** Scrolls the page to a section or any element with an anchor id. */
export function jumpTo(anchor: string) {
  document.getElementById(anchor)?.scrollIntoView({
    behavior: "smooth",
    block: "start",
  });
}
