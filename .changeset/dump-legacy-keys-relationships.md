---
"@adobe/design-data-wasm": patch
---

`design-data dump-legacy-keys` now also lists the `legacyKey` of component
relationship records (the sibling `relationships/` directory), which carry
component-scoped names no token has. Each entry gains `source` (`token` or
`relationship`) and `deprecated`, and the array is sorted so output is
deterministic. Pass `--tokens-only` for the previous token-only set. The iOS
override importer passes `--tokens-only`.
