---
"@adobe/spectrum-design-data": minor
---

Add the behavior contract for `calendar` (one month, single selection).

- The day grid has the `grid` role and each day the `gridcell` role, with `aria-selected` and
  `aria-disabled` (disabled and unavailable days).
- Arrow keys move by day and week, Home and End by week, PageUp and PageDown ask for the previous
  or next month, Shift+PageUp and Shift+PageDown for the year.
- Disabled days are skipped by focus. Unavailable days take focus but cannot be selected.
- The previous and next buttons stay with the calendar component data.
