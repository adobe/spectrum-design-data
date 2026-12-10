---
"@adobe/spectrum-design-data": patch
---

Align the popover trigger `controls` relation and model read-only in the field contracts.

* date-picker, contextual-help and breadcrumbs now declare the trigger `controls`
  popover (or `menu.container` for breadcrumbs) relation while open, as picker and
  combo-box already do.
* date-picker: a read-only picker does not open.
* date-picker, date-field and time-field segments: while `isReadOnly`, `clear`,
  `increment`, `decrement`, the page variants, `set-min`, `set-max` and `move` change
  nothing and emit nothing.
* 28 conformance vectors cover the new behavior, one per blocked intent. `aria-readonly` is not mapped yet.
* Text-field is unchanged: its component data declares no `isReadOnly` option.
