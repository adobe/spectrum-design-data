---
"@adobe/design-data-spec": minor
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": patch
---

Add the Standard dialog and Takeover dialog behavior contracts and exempt Tray
(deprecated).

- Data: both dialogs gain the `isOpen` option and extend the new `dialog`
  pattern. `dismiss` closes an open dialog and emits `change`. The `container`
  part has role `dialog` and no focus, and `aria-labelledby` points at the
  `title` part. The web bindings map Escape on a `dialog` to `dismiss` on key
  down.
- Registry: `tray` is a `deprecated` behavior exemption.
- Spec: a Dialogs section, and 10 component vectors plus 3 web key vectors.
  Initial and return focus, the focus trap, outside press and Alert dialog are
  not covered.
- The `accessibility` block stays and the render is unchanged. The spec sheets
  of both dialogs change: a new `isOpen` Options row and the Keyboard row label
  `Web key bindings (dialog)`. The embedded registry changes, hence the wasm
  patch.
