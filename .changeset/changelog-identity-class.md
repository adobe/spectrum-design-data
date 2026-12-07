---
"@adobe/design-data-spec": minor
---

Add an `identity` class to the component changelog schema.

A change to a relationship's `scope.part`, `scope.between`,
`scope.property`, `scope.attribute`, `scope.ordinal` or `contextPart` is
classed `identity` instead of `api`. A `contextPart` change or removal on a
record with no `scope.part` is now listed too.

Existing changelog entries are not rewritten.
