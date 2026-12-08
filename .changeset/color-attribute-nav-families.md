---
"@adobe/spectrum-design-data": minor
---

Split the colour attribute for the menu, link, side-navigation, action-bar, list-view, steplist, tree-view, table and tabs relationships.

Records with `scope.property` `content-color`, or `color` without `scope.attribute`, now use property `color` with attribute `content` or `border`, taken from the recipe or the context. Visuals selectors that named `content-color` use the new pair. Records stay as they are where the recipe and the record disagree, and for the link label text colour, where the static colour overrides need a tie-break the data cannot give yet. Legacy output is unchanged.
