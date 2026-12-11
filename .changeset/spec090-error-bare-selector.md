---
"@adobe/design-data-spec": minor
---

SPEC-090 (relationship context fields agree with the `context` string) is now an error, not a
warning. A deprecated record (`lifecycle.deprecatedIn`) is skipped, as SPEC-134 skips it. SPEC-062
now also reports a recipe `relationship` selector that names none of `context`, `part` and
`between` ("names neither part nor between"), matching the visual schema; `validate-dataset` never
schema-checks base visuals, so the Rust rule needs the check. The conformance suite gains
`invalid/SPEC-062-bare` and a deprecated mismatched record in `valid/SPEC-090`. No current dataset
changes: both checks report 0 on the shipped data.
