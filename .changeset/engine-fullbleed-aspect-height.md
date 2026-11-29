---
"@adobe/design-data-spec": minor
"@adobe/design-data-wasm": patch
---

Add two opt-in box props to the visual recipe format. `fullBleed: true` makes a
flowed box of a column or stack root span the root's full width, ignoring its
inline padding. `aspectRatio` (width over height) derives a box's height from
its width. Recipes that bind neither draw exactly as before, and the layout
revision is unchanged.
