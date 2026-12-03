---
"@adobe/spectrum-design-data": patch
"@adobe/design-data-wasm": patch
---

Decompose four table row background records (hover row, selected row
background and its non-emphasized variant) from the fused `color` property to `color` with
`attribute: background`, and relabel their `context` and `contextRole` to `Row` and `layout` to
match the other row records. UUIDs, legacy token output and renders are unchanged.
