---
"@adobe/spectrum-design-data": minor
---

Add behavior contracts for `list-view` and `tree-view`.

- List view has the `grid` role, each row the `row` role and its content the `gridcell` role.
  Rows expose `aria-selected` and `aria-disabled`; selection follows `selectionMode` (none,
  single, multiple). Arrow keys, Home and End move focus and skip disabled rows.
- Tree view has the `tree` role and each item the `treeitem` role. Items nest through
  `children`: ArrowRight expands a collapsed item or moves to its first child, ArrowLeft
  collapses an expanded item or moves to its parent. Items expose `aria-expanded` (parents
  only), `aria-level`, `aria-setsize` and `aria-posinset`.
- The web bindings gain `row`, `tree` and `treeitem` roles.
- No typeahead, drag or editing.
