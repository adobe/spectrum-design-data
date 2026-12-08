---
"@adobe/spectrum-design-data": minor
---

Split the colour attribute for the menu, link, side-navigation, action-bar, list-view, steplist, tree-view, table and tabs relationships.

Records with `scope.property` `content-color`, or `color` without `scope.attribute`, now use property `color` with attribute `content` or `border`, taken from the recipe or the context. Visuals selectors that named `content-color` use the new pair. Seven records stay as they are because the recipe and the record disagree. Legacy output is unchanged.
