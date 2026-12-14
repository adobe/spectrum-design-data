---
"@adobe/design-data-tui": minor
---

Read the field catalog from the dataset's `fields/` folder, like the registry.

Name-field metadata (position, validation, scope, tier rules, legacy-key exclusion) now comes from
`<dataset>/fields/*.json`, so a dataset can declare a field this CLI does not know. A field the
folder lacks, or whose file cannot be read, falls back to this CLI's embedded copy with one warning
naming it. A dataset without a `fields/` folder uses the embedded catalog and prints nothing. Output
on the repo dataset is unchanged.
