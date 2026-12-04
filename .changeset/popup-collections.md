---
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": minor
---

Behavior contracts can describe a collection inside a popup (menu, picker, list box).

- `overlay.initialFocus: "item"` moves the logical focus to the selected item when the popup opens,
  else the first (the last when opened by ArrowUp). A closed popup passes `navigate-*` to the host.
- `collection.selectAndClose` closes the popup when an item chooses in `single` mode and emits
  `change` with the host option. `collection.itemRole` gives the items a role from a group facet
  (menu: `menuitemradio`, `menuitemcheckbox`, `menuitem`); vectors read it with `itemRole`.
- Relation kinds `controls` and `activedescendant` (to the new `item` relation role). SPEC-126
  checks them.
- Web key bindings for the roles `menu`, `menuitem`, `menuitemcheckbox`, `menuitemradio`,
  `listbox` and `option`; the accessibility role vocabulary gains `menuitemcheckbox`,
  `menuitemradio` and `option`.
- Virtual focus for a combo box and typeahead are not part of this change.
