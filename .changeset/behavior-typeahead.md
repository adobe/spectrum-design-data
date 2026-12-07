---
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": minor
---

Behavior contracts can describe typeahead on a collection.

- A collection may declare `typeahead: { option, resetMs }`: `option` is the item option that
  holds the label, `resetMs` (500 for the web) is how long after the last typed character the
  typed text starts over. The time is contract data, not a runner constant.
- Vectors type with the step `{ "type": "b" }` (one printable character). The runner raises the
  new event intent `typeahead`; the focus, roving or virtual, moves to the first item whose
  label
  starts with the typed text, ignoring ASCII case and skipping items `traversal.skip` skips, from the
  focused item on and wrapping. No match keeps the focus. `tick` steps move the clock that
  resets the text.
- SPEC-119 checks that `typeahead.option` is in the item contract's `state` and that `resetMs`
  is a positive whole number. Fixtures: `conformance/behavior-popup/typeahead-*.json`.
