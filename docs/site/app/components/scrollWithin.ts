// Copyright 2026 Adobe. All rights reserved.
// Scrolls a list so an option is visible without scrolling the page around it,
// respecting scroll-padding so the active option clears top and bottom scroll fades.
export function scrollWithin(
  list: HTMLElement | null,
  option: HTMLElement | null,
) {
  if (!list || !option) return;
  const listBox = list.getBoundingClientRect();
  const box = option.getBoundingClientRect();
  const style = getComputedStyle(list);
  let padTop = Number.parseFloat(style.scrollPaddingTop) || 0;
  let padBottom = Number.parseFloat(style.scrollPaddingBottom) || 0;
  const available = Math.max(0, listBox.height - box.height);
  const padSum = padTop + padBottom;
  if (padSum > available && padSum > 0) {
    const scale = available / padSum;
    padTop *= scale;
    padBottom *= scale;
  }
  const minTop = listBox.top + padTop;
  const maxBottom = listBox.bottom - padBottom;
  if (box.top < minTop) list.scrollTop -= minTop - box.top;
  else if (box.bottom > maxBottom) list.scrollTop += box.bottom - maxBottom;
}
