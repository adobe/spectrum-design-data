---
"@adobe/spectrum-design-data": minor
---

The spec-sheet Keyboard block also reads the web key bindings of a contract's collection item
roles (gridcell, row, treeitem, link, radio, button), not only the root part's role. The
calendar, list-view, tree-view and table sheets gain an `activate` row, and a key shared by two
roles is listed once. A sheet whose item role has a binding now lists that binding instead of
the informative default keys (accordion, breadcrumbs, side-navigation, steplist).
