---
"@adobe/design-data-spec": minor
"@adobe/spectrum-design-data": patch
"@adobe/design-data-wasm": patch
---

Add grid traversal to behavior contracts.

- Schema: `collection.traversal` takes `kind: grid` and `columns` (a positive whole
  number); a binding entry may carry `axis` (`row` or `column`) and the key names
  `Shift+PageUp`, `Shift+PageDown`, `Control+Home` and `Control+End`.
- Registry: event intents `navigate-page-next`, `navigate-page-previous`,
  `navigate-year-next` and `navigate-year-previous`.
- Runner: item `i` is at row `i / columns`, column `i % columns`. `navigate-next` and
  `navigate-previous` move one item, or a row with axis `row`; `navigate-first` and
  `navigate-last` with axis `column` go to the row ends. Edges do nothing unless `wrap`
  is set, and `skip` applies in the direction of travel. The page and year intents keep
  the focus and raise `visible-range-change` with the direction and the unit. A flat
  collection is unchanged.
- SPEC-119 checks `kind` and `columns` of a grid traversal.
- Web bindings: role `grid`. Spec: new "Grid" section. No component uses it yet.
