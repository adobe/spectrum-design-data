---
"@adobe/design-data-mcp": patch
---

`design-data-component-tokens` now carries a relationship's `scope.attribute` into each
binding and keeps rows that differ only by attribute apart in the states view. Before,
a component's background and border rows merged, so one inherited the other's disabled
color. Rows and bindings gain an `attribute` field where the record has one.
