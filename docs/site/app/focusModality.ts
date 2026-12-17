// Copyright 2026 Adobe. All rights reserved.
// Tracks whether the user is navigating by keyboard or pointer so native text/search
// inputs match Spectrum 2's focus model: browsers match :focus-visible on text inputs
// even after a mouse click, whereas Spectrum reserves the blue focus ring for keyboard focus.

const NON_TEXT_INPUT_TYPES = new Set([
  "button",
  "checkbox",
  "color",
  "file",
  "hidden",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
]);

function isTextEntryTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target instanceof HTMLTextAreaElement) return true;
  if (target instanceof HTMLInputElement) {
    return !NON_TEXT_INPUT_TYPES.has(target.type.toLowerCase());
  }
  return target instanceof HTMLElement && target.isContentEditable;
}

function isModifierKey(key: string): boolean {
  return (
    key === "Shift" || key === "Control" || key === "Alt" || key === "Meta"
  );
}

export function installFocusModality(): void {
  const root = document.documentElement;

  const setPointer = () => {
    root.dataset.focusModality = "pointer";
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (isModifierKey(event.key)) return;
    if (event.key === "Tab") {
      root.dataset.focusModality = "keyboard";
      return;
    }
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.composedPath?.()[0] ?? event.target;
    if (isTextEntryTarget(target)) return;
    root.dataset.focusModality = "keyboard";
  };

  window.addEventListener("pointerdown", setPointer, { capture: true });
  window.addEventListener("mousedown", setPointer, { capture: true });
  window.addEventListener("keydown", onKeyDown, { capture: true });
}
