// Copyright 2026 Adobe. All rights reserved.
// Shared keyboard event guards that pierce open Shadow DOM and respect top-layer modal dialogs.

const OWNS_KEYS = new Set([
  "tablist",
  "tab",
  "slider",
  "listbox",
  "option",
  "menu",
  "menuitem",
  "radiogroup",
  "radio",
  "grid",
]);

export function isEditableEvent(event: KeyboardEvent): boolean {
  return event
    .composedPath()
    .some(
      (node) =>
        node instanceof HTMLElement &&
        (node.isContentEditable ||
          ["INPUT", "TEXTAREA", "SELECT"].includes(node.tagName)),
    );
}

export function hasOpenModalDialog(event?: KeyboardEvent): boolean {
  if (
    event &&
    event
      .composedPath()
      .some(
        (node) =>
          node instanceof HTMLDialogElement ||
          (node instanceof HTMLElement &&
            node.getAttribute("role") === "dialog"),
      )
  ) {
    return true;
  }
  return Boolean(document.querySelector("dialog[open]"));
}

export function keysBelongToWidget(event: KeyboardEvent): boolean {
  return event
    .composedPath()
    .some(
      (node) =>
        node instanceof HTMLElement &&
        (node.isContentEditable ||
          ["INPUT", "TEXTAREA", "SELECT"].includes(node.tagName) ||
          OWNS_KEYS.has(node.getAttribute("role") ?? "")),
    );
}
