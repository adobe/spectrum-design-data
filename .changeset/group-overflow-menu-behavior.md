---
"@adobe/spectrum-design-data": minor
---

Add the overflow menu to the behavior contracts of `button-group` and `action-group`.

- With `overflowMode` `collapse` the group has an `overflow-menu` button part. Activating it
  toggles `isMenuOpen` and raises `change`; it exposes `aria-expanded` and `aria-haspopup` `menu`.
- The menu is the composed `menu` contract, alive while the group is collapsed and `isMenuOpen`.
  `dismiss` (and Escape inside the menu) closes it.
- In `wrap` mode (the default) the menu does not exist: activate and dismiss do nothing.
- `breadcrumbs` (truncated menu) and `coach-mark` (action button menu) already carry their menu.
- Left out: typeahead. Choosing an item in a plain action menu raises only the menu's own
  `activate`, prefixed, and does not close the menu.
