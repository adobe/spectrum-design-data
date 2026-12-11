---
"@adobe/spectrum-design-data": minor
---

Add the visual recipe for avatar-group.

- The avatars slot draws each avatar through the avatar recipe, with a stroke, overlapping by a quarter of the avatar size (4 to 10px).
- The label is an optional part (`presentWhen` the `label` option is set); with it off the group draws no label and no gap.
- The overlap is a literal per size, because the avatar-to-avatar spacing tokens are positive gaps (4 to 8px) and Figma shows a -10px overlap at size 500. Only size 500 is confirmed against Figma.
- Add a demo of four avatars, goldens and snapshots; avatar-group moves from L2 to L3.
