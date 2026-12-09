---
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": patch
---

Add the coach-mark action menu behavior.

The `coach-mark` contract gains an `isMenuOpen` state, an `expanded` facet and an
`action-button` trigger (`press: activate`, `aria-expanded`, constant
`aria-haspopup="menu"`, toggled by `activate` while open). It composes the `menu`
contract with `when` open and expanded, so the menu lives only inside the open coach mark.
`dismiss`, and Escape inside the menu, close an open menu first and keep the coach
mark. Twelve new vectors pin the trigger, the menu session, the reset on reopen and the
prefixed `menu.change` event. Closing the menu from a chosen item is left to the adapter.
No rendering changes; the spec sheet's states section and `activate` keyboard row gain
the menu.
