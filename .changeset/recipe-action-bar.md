---
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": patch
---

Add a visual recipe for action-bar.

- The bar draws its container (height, minimum width, padding, rounding, background and
  drop shadow), the close button, the item counter and the actions, in light, dark and
  wireframe and on the desktop and mobile scales.
- action-bar gains a `text` option (the item counter) and an `action-group` slot that takes
  the action buttons. A `content` anatomy part holds the close button and the counter, so the
  4px gap between them and the 24px gap before the actions are both drawn.
- Not drawn yet: the emphasized variant, and the border in the dark theme.
