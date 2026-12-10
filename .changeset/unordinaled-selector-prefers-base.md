---
"@adobe/design-data-spec": patch
---

A structured relationship selector that does not pin `ordinal` now leaves out an ordinal record
(a gradient stop) when a record without `scope.ordinal` stands in for it: the base record binds a
token, has the same identity (every `scope` field except `options`, `itemPosition` and `ordinal`)
and the same option space (the same pins and states). The renderer and SPEC-062 apply this
through one shared function, so SPEC-062 no longer reports such a selector as several identities
and the render takes the base record whatever the order of the records. A stop no base stands in
for stays a candidate, and SPEC-062 still reports a selector that names it. No dataset syntax
changes and no current dataset changes its render.
