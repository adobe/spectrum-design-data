---
"@adobe/design-data-spec": minor
"@adobe/spectrum-design-data": patch
"@adobe/design-data-wasm": patch
---

Add an `overlay` block to behavior contracts.

- Schema: `overlay: { modal, initialFocus, restoreFocus }`; a `semantics` entry may be a
  constant (`value`, no facet), so `aria-modal` and `aria-haspopup` can be fixed values; a
  vector's `expect` entry may carry `focus`.
- Registry: event intent `press-outside`.
- Runner: a logical focus target set from `initialFocus` when the `open` facet turns `true`
  and back to the external role `trigger` when it turns `false` and `restoreFocus` is set.
  `modal` only declares the focus trap, the inert page and `aria-modal`; the runner models
  no Tab cycling.
- SPEC-118, SPEC-119 and SPEC-120 check the block, the constant semantic and `expect.focus`;
  a modal overlay must expose `aria-modal` and have no `press-outside` transition.
- Spec: new "Overlays" section. No component uses the block yet.
