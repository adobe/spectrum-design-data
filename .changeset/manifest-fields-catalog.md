---
"@adobe/design-data-spec": minor
"@adobe/design-data-wasm": patch
---

A field a platform manifest declares in `extensions/fields/` is now added to the applied graph's
field catalog.

Its position, validation, scope, tiers, `valueType` and `excludeFromLegacyKey` reach naming and
specificity as a foundation field's do. A manifest `include`, `exclude` or override query may name a
field the same manifest declares. A field without `impliesTokenTier` implies no tier. `op: replace`
of a foundation field still works, and a replace without `op` is still reported as `MANIFEST-016`.
