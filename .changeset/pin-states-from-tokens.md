---
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": patch
---

Relationship records for switch, radio-button, side-navigation, link, slider and tag now state
their interaction state (hover, down, keyboard-focus) in `scope.options.state` instead of only in
the token name. Records that already pin `isSelected` or `isDisabled`, and the disabled and
selected states, are left for a later change. Renders, spec-sheet rows and legacy output are
unchanged. Adds the `pin-states-from-tokens.mjs` codemod.
