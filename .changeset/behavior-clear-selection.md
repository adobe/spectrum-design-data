---
"@adobe/design-data-spec": minor
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": patch
---

Add a `clear-selection` intent and use it in the Action bar contract.

- Registry: `clear-selection` (deselects every item of the collection a control acts on).
- Web bindings: role `toolbar` binds `Escape` (key down) to `clear-selection`.
- Action bar: a `hasSelection` facet read from the vector state `selectedItemCount` (not a
  component option; the data has only `isEmphasized`) and a `clear-selection` transition that
  emits `clear-selection` while items are selected and does nothing otherwise.
- Action group shares the role `toolbar`, has no such transition, so Escape does nothing there.
- The close button keeps its own `activate` contract; an adapter wires its `press` to the bar's
  `clear-selection`, as React Spectrum S2 calls `onClearSelection` from both.
