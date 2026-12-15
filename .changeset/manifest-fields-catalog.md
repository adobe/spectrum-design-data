---
"@adobe/design-data-spec": minor
"@adobe/design-data-wasm": patch
---

A field a platform manifest declares in `extensions/fields/` is now a full field of the applied
graph's catalog.

Its position, kind, validation, tiers, `valueType` and `excludeFromLegacyKey` reach naming, SPEC-102
and SPEC-103, specificity, query filters and the builder, as a foundation field's do. A manifest
query may name a field the same manifest declares. A field without `impliesTokenTier` implies no
tier. `op: replace` of a foundation field still works, and a replace without `op` is still reported
as `MANIFEST-016`.
