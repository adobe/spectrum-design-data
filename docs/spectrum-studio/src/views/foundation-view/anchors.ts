// Copyright 2026 Adobe. All rights reserved.

export const sectionAnchor = (id: string) => `foundation-view-${id}`;
export const rampAnchor = (id: string) => `foundation-view-ramp-${id}`;

/** Scrolls the page to a section or any element with an anchor id. */
export function jumpTo(anchor: string) {
  document.getElementById(anchor)?.scrollIntoView({
    behavior: "smooth",
    block: "start",
  });
}
