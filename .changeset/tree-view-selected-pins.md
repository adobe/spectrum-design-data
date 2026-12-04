---
"@adobe/spectrum-design-data": patch
"@adobe/design-data-wasm": patch
---

Drop the `default` state from tree-view's selected-row background and label color pins. They now select on `selected` alone. Three corner-radius lookups still select on `default` (the only records with the right values); the component keeps its `default` state for them. No rendered change.
