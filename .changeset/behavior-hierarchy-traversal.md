---
"@adobe/design-data-spec": minor
"@adobe/spectrum-design-data": patch
"@adobe/design-data-wasm": patch
---

Add hierarchical collections to the behavior vector runner.

- Schema: a collection's `traversal` may have `hierarchy: { expanded: <item facet> }`; a
  vector's `start.items` entries may then carry `children`.
- Registry: event intents `navigate-in` (expand a collapsed item, else move to its first
  child) and `navigate-out` (collapse an expanded item, else move to its parent).
- Runner: items are numbered in document order; `navigate-*` and `wrap` pass over the
  descendants of a collapsed item; each item exposes `aria-level`, `aria-setsize` and
  `aria-posinset`, and a leaf exposes no `aria-expanded`.
- SPEC-119 checks the `hierarchy` facet and the item's `expand` and `collapse` transitions;
  SPEC-120 numbers nested start items.
- Spec: new "Hierarchy" section. Nested `children` is the only shape; no component uses it yet.
