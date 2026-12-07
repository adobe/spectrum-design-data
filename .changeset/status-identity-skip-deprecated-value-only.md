---
"@adobe/design-data-wasm": patch
---

Count identity collisions only for live components and ref-carrying records.

The component status level-2 identity check now skips components that declare
`lifecycle.deprecatedIn` and ignores value-only records (no `$ref`) when looking for
two contexts sharing one identity. The avatar baseline rises from 1 to 2.
`design-data status --format json` gains a `deprecated` flag.
