---
"@adobe/design-data-spec": minor
"@adobe/spectrum-design-data": minor
---

Add a behavior contract for Tag field. The field is a combobox with a non-modal popup and virtual
focus: typing or ArrowDown opens it and dismiss closes it, unless the field is disabled. The
suggestion list is the composed combo box contract, and the tags are the tag group traversal
(roving, no wrap, disabled tags skipped). Text entry comes from the shared text pattern.
