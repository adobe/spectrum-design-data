---
"@adobe/spectrum-design-data": minor
---

Add the behavior contract for `calendar` (one month, single selection).

- The day grid has the `grid` role and each day the `gridcell` role, with `aria-selected` and
  `aria-disabled` (disabled and unavailable days). A disabled calendar sets `aria-disabled` on the
  day grid and moves no focus.
- Keys follow the date grid pattern, the contract's choice: arrows move by day and week, Home and
  End to the week start and end, Control+Home and Control+End to the first and last day. PageUp
  and PageDown ask for the previous or next month, Shift+PageUp and Shift+PageDown for the year.
- Disabled days are skipped by focus. Unavailable days take focus but cannot be selected.
- The web bindings gain a `gridcell` role: Enter and Space activate a day.
- The previous and next buttons stay with the calendar component data.
