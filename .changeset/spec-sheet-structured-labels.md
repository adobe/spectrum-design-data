---
"@adobe/spectrum-design-data": patch
---

Spec-sheet token labels are now the token's structured name: every populated
name field in field-catalog order (`focus-indicator-gap`, `content-color-default-neutral`,
`color-gray-900`), not the pinned legacy key (`focus-ring-gap`,
`neutral-content-color-default`, `gray-900`). The sheet's rows and values are
unchanged; only label text moves. Adds `naming::format_structured_name` to
design-data-core. Legacy output is unchanged.
