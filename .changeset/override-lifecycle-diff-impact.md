---
"@adobe/design-data-wasm": minor
"@adobe/design-data-spec": patch
---

`diffPlatform`, `platform diff` and `platform impact` show a manifest's token deprecations.

A platform manifest override that sets `deprecatedIn`, `deprecatedComment` or `replacedBy` now
appears in the platform diff as field rows (`lifecycle.<field>`, with `original_value` and
`new_value`) on the token, attributed to the `overrides[]` entry. A token that one platform
deprecates and another does not shows the rows only for the first. A token that gains or loses its
deprecation reports the rows too (also when the foundation itself moved, with no provenance), where
it used to report an empty `fields` list. `platform impact` lists each token the manifest
deprecates, with its replacement, under `deprecations`. The spec's manifest page describes both
outputs.
