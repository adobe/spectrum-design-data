---
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": patch
---

Card `loading` is now an `isLoading` boolean option, not a state. The card
preview background record is scoped by `isLoading: true`; the `loading` state is
removed from the card component. Renders and legacy output are unchanged. The
embedded dataset changes, so wasm gets a patch.
