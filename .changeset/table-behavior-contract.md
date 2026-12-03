---
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": patch
---

Add the behavior contract for the table component. The container is a grid
with `row` rows and `gridcell` cells, selection follows `selectionMode`, and
activating a column header raises `sort` (the runner sorts nothing). The
column header exposes `aria-sort` from `sortDirection`. Column headers have no
role: the vocabulary has no column header role yet.
