---
"@adobe/design-data-wasm": patch
---

`diagnoseManifest` is about 5x faster on the real foundation, with identical diagnostics.

- **sdk/core/src/validate/rules/spec055.rs**: the `$ref` check builds the set of relationship `uuid`
  and `setUuid` anchors once, not one scan of every relationship per unresolved `$ref`.
- **sdk/core/src/validate/rules/manifest_canonical.rs**: MANIFEST-010, 011 and 012 share one set of
  override query keys per call, built only when an override target is a query.
