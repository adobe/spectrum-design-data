---
"@adobe/spectrum-design-data": patch
"@adobe/design-data-wasm": patch
---

Keep a relationship selector's `part` and `attribute` when the spec sheet rewrites it to a
context selector, and re-check them in the context lookup, so a sheet block binds the same
record as a batch render. Spec-sheet values change for breadcrumbs, calendar, coach-mark,
color-handle, contextual-help, date-picker, drop-zone, in-line-alert, menu,
opacity-checkerboard and slider; render output and resolved values are unchanged.
