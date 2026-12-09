---
"@adobe/design-data-spec": minor
---

Add the error SPEC-136: a live component must pass the L2 identity check of `design-data status`.

A component fails when an identity is shared by token-binding records with different `context`
strings, or when a live record has neither `scope.part` nor `scope.between`. The identity is
`scope.property`, `attribute`, `part`, `between` and `ordinal`, plus `scope.options` (canonical,
with `from` and `to` excluded). The diagnostic names the component and both counts.
A deprecated component is skipped and a value-only record is not a collision. The rule reads the
same computation as `design-data status`. Every live component in the foundation data already
passes, so no data changes.
