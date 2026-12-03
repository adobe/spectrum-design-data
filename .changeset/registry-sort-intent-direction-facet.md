---
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": minor
---

Add the `sort` intent and the `sortDirection` facet to the registry.

`sort` is raised when a sortable column header is activated. The runner does no
sorting; the adapter sorts the data. `sortDirection` (`ascending`, `descending`,
`none`) maps to `aria-sort`. No behavior contract or component changes.
