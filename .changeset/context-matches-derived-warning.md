---
"@adobe/design-data-spec": minor
"@adobe/design-data-wasm": patch
---

Add the warning SPEC-134: the `context` of a live relationship record that has a `contextRole` and
a `scope.between` should equal the string derived from them, the `contextRole` labels followed by
`(from to to)` with each endpoint's hyphens read as spaces (`Spacing (top edge to control)`). A
record with no `contextRole` or no complete `between`, and a deprecated record, is not checked.
SPEC-090 now reads `between` the same way (hyphens as spaces).

Today 874 of the 1,015 checked records differ (most join endpoints, as in `start/end edges`, or
word an endpoint differently); the count is held at a per-component baseline, and a report of the
mismatches per component and kind is committed in the core tests. No data changes.
