// Copyright 2026 Adobe. All rights reserved.

/**
 * The section the reader is on: the last one whose top has scrolled to the reading line,
 * or the last section once the page is scrolled to the bottom.
 */
export function currentSectionIndex(
  sectionTops: number[],
  readingLine: number,
  atBottom: boolean,
) {
  if (!sectionTops.length) return -1;
  if (atBottom) return sectionTops.length - 1;
  let index = 0;
  sectionTops.forEach((top, position) => {
    if (top <= readingLine) index = position;
  });
  return index;
}
