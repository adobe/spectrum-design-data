---
"@adobe/spectrum-design-data": minor
---

Fix how disabled form fields draw, and split their color attribute.

- Visible rendering fix: in text-field, text-area, picker, number-field, date-picker, date-field and
  time-field, a disabled field now draws its disabled fill and border, with or without focus or
  error. A disabled number-field draws the disabled background (grey), not white.
- 22 records pin `isDisabled` from the token state.
- 95 records with property `color` and no attribute, or with the fused `content-color`, now use
  `color` plus an attribute (content, border or background); the recipes select `color` with
  attribute `content`.
