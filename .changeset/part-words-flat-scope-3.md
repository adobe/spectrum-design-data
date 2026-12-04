---
"@adobe/spectrum-design-data": patch
---

Part-word keys on six more components move from `scope.options` to the flat scope fields.

- `object`, `qualifier`, `structure` and `position` (on records that are not a border stroke)
  now sit beside `part` and `property` on the live records of color-handle, in-field-button,
  popover, swatch, swatch-group and table.
- Records that pin a border stroke position stay as they are.
- Token resolution, rendered output, legacy output and spec sheet content are unchanged.
- Deprecated records are left as they are.
