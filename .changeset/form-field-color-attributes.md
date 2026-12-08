---
"@adobe/spectrum-design-data": minor
---

Split the color attribute on the form-field relationship records.

In text-field, text-area, picker, number-field, date-picker, date-field and time-field:
- 22 records pin `isDisabled` from the token state.
- 95 records with property `color` and no attribute, or with the fused `content-color`,
  now use `color` plus an attribute (content, border or background).
- The recipes select `color` with attribute `content`.
- A disabled field that is also focused or in error now draws its disabled fill and border.
