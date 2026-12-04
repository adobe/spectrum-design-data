---
"@adobe/design-data-spec": minor
---

A structured recipe selector can name the records that have no `scope.attribute`
with `"attribute": null`. It matches only a record without an attribute, so a
selector for an unattributed record stays one identity once attributed records of
the same part exist.
