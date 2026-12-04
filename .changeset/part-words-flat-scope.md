---
"@adobe/spectrum-design-data": patch
---

Part-word keys on 12 components move from `scope.options` to the flat scope fields.

- `object`, `qualifier` and `structure` now sit beside `part` and `property` on the live records of
  action-bar, avatar, bar-panel, breadcrumbs, coach-mark, color-area, color-slider, color-wheel,
  drop-zone, floating-action-button, steplist and thumbnail.
- Token resolution, rendered output, legacy output and spec sheet content are unchanged.
- Deprecated records are left as they are.
