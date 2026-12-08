---
"@adobe/design-data-spec": minor
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": minor
---

A collection can raise a group event when nothing is chosen, and item semantics can depend
on a group facet.

- `collection.choose.emitWhenNone` names an event. While `choose.mode` is `none`, activating
  an enabled item raises `{ <name>: { item: <index> } }` and changes no state. Menu binds it
  to `activate`, so a menu of plain actions now reports which item was activated.
- An inline item's `semantics` entry may carry `when`, a guard over the group's facets. While
  it does not hold the attribute is absent. Menu items expose `aria-checked` only when the
  menu has a selection mode, as `aria-checked` is not valid on `menuitem`.
- SPEC-119 checks that a `when` reads a declared group facet and a value it has.
- Menu conformance: the "known limit" vector now expects `activate` with the item index, and
  a menu without a `selectionMode` does the same; three vectors are new.
