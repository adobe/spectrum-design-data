---
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": patch
---

Add the breadcrumbs truncated-menu behavior.

The `breadcrumbs` contract gains an `isOpen` state, a `truncated-menu` trigger (role
`button`, `aria-expanded`, constant `aria-haspopup="menu"`, toggled by `activate`, closed
by `dismiss`) and composes the `menu` contract as its popup. The breadcrumb items keep
their own roving collection. Ten vectors pin the trigger, the menu session, the reset on
reopen and the prefixed `menu.change` event. No rendering changes.
