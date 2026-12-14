---
"@adobe/design-data-spec": minor
---

A platform manifest may add terms to the `facets`, `environment`, `relationship-contexts` and
`behavior-exemptions` registries.

Each term carries the data its registry reads: facets `values` and `source` (with `stateName`
and `blocksInteraction`), environment properties `values` and `initial`, relationship contexts
`label` (with `aliases`, whose words resolve a context), exemptions `reason`. A term missing that
data is refused at load. The `does not accept manifest terms yet` rejection is removed.
`MANIFEST-009` and `MANIFEST-015` apply to these registries too, and a context term whose label
or alias word another term holds is skipped whole under first-record-wins.
