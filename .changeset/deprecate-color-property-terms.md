---
"@adobe/design-data-spec": patch
---

Flag the property terms `background-color` and `border-color` as `deprecated` in the registry.

SPEC-131 now warns when a relationship's `scope.property` is one of them; use `color` with
`scope.attribute: background` or `border`. Tokens may keep the terms in `name.property` while a
legacy name needs it, and the terms stay in the registry. No live relationship record uses them.
