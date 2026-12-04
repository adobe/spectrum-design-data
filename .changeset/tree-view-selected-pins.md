---
"@adobe/spectrum-design-data": patch
"@adobe/design-data-wasm": patch
---

Drop the `default` state from two of tree-view's selected-row background pins and from
its label color pin. They select without it. Five pins keep `default` because dropping
it changes a render or the radius selection. No rendered change.
