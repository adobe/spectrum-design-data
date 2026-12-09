---
"@adobe/spectrum-design-data": minor
"@adobe/design-data-spec": patch
"@adobe/design-data-wasm": patch
---

Add the date picker behavior contract and its `isOpen` option.

`behaviors/date-picker.json` holds the date-field segments as its own collection and composes
the `calendar` contract in the popover. The in-field button toggles `isOpen`, focus moves to
`calendar.day-grid` on open and returns to the button on close, and a day chosen in the
calendar raises `calendar.change`, which closes the popover. Escape and a press outside
also close it. A new conformance suite covers open, close, focus, day choice, Escape and the
arrow keys in the grid.

The `date-picker` component gains the `isOpen` option (default false). The popover margin
record now pins `isOpen: true` instead of naming it in its context, and the recipe lists
`isOpen` in `notVisual`. Rendering and legacy output do not change.
