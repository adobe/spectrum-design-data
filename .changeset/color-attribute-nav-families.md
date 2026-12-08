---
"@adobe/spectrum-design-data": minor
---

Split the color attribute for nine navigation and collection families.

Covers menu, link, side-navigation, action-bar, list-view, steplist, tree-view, table and
tabs. Relationship records with property `content-color`, or `color` without an attribute,
now use property `color` with attribute `content` or `border`, taken from the recipe or
the context. Visuals selectors that named `content-color` use the new pair.

Records where the recipe and the record disagree stay as they are, and so does the link
label color, where the static color overrides need a tie-break. Legacy output is
unchanged.
