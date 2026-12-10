---
"@adobe/design-data-spec": patch
---

A structured relationship selector that does not pin `ordinal` and matches a record without
`scope.ordinal` now names only the records without one, so a base record is no longer tied with
the ordinal records (gradient stops) that share its other fields. The renderer and SPEC-062 apply
the same rule through one shared function: SPEC-062 no longer reports such a selector as several
identities, and the render takes the base record whatever the order of the records. A selector
that matches only ordinal records still names each of them, and SPEC-062 still reports it. No
dataset syntax changes and no current dataset changes its render.
