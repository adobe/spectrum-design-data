---
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": patch
---

Add the visual recipe for avatar-group.

- The avatars slot draws each avatar through the avatar recipe, with a
  stroke, side by side. Figma overlaps them by a quarter of the avatar
  size; that is not drawn yet (no overlap token, and a numeric size
  condition does not match in the engine).
- The label is an optional part (`presentWhen` the `label` option is
  set); with it off the group draws no label and no gap.
- Add a four-avatar demo, goldens and snapshots; avatar-group moves from
  L2 to L3.
