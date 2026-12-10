---
"@adobe/design-data-mcp": patch
"@adobe/design-data-skill": patch
---

`design-data-component-tokens` now carries a relationship's `scope.attribute` into each
binding and keeps rows that differ only by attribute apart in the states view. Before,
a component's background and border rows merged, so one inherited the other's disabled
color. Rows and bindings gain an `attribute` field where the record has one. The skill's
`bindings` command keeps `attribute` on rows, no longer reads it as a state, and its
bundled snapshot is regenerated.
