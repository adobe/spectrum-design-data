---
"@adobe/spectrum-design-data": minor
---

Add the behavior contract for `menu`.

- The menu has the `menu` role. Its items take their role from `selectionMode`: `menuitemradio`
  for `single`, `menuitemcheckbox` for `multiple` and `menuitem` for no selection (or none set).
  Items expose `aria-checked` and `aria-disabled`.
- Arrow keys, Home and End move focus between items, skip a disabled item and stop at the ends.
  Enter and Space choose an item; a single menu keeps its selected item when it is chosen again.
- Escape raises `dismiss`. The menu has no open state: the host (a picker, a trigger) owns
  `isOpen` and closes the menu.
- Left out: submenus and typeahead. Choosing an item in a menu with no selection
  raises no event yet.
