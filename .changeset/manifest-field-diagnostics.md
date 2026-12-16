---
"@adobe/design-data-spec": minor
"@adobe/design-data-wasm": patch
---

A manifest field's position and shape are now checked.

`MANIFEST-017` reports an `extensions/fields` entry whose `serialization.position` a foundation
field already holds (an error, unless the same manifest replaces that field), or that another
manifest field holds (a warning, as manifest order then decides the legacy key).

`MANIFEST-018` reports an entry with no `name`, no `serialization.position` or an unknown
`impliesTokenTier`. The CLI now reports it with that code instead of a bare schema error, and
`diagnoseManifest` reports it instead of `SPEC-082`.

A field without `impliesTokenTier` implies no tier everywhere, including a dataset `fields/` folder
written by `platform apply`. A field that reuses a foundation name without `op: replace` was and
stays `MANIFEST-016`.
