---
"@adobe/design-data-wasm": minor
---

Add `Dataset.diffPlatform(manifest, pin?)`, which diffs the foundation against the foundation with a
platform manifest applied and returns the `design-data platform diff --json` document as data:
`{ base, head, diff: { changes, resolved }, diagnostics, error? }`. Each change carries its
`provenance` (the manifest entries behind it). `diagnostics` is what `diagnoseManifest` reports. A
manifest that cannot be applied returns `diagnostics` and `error` (no `diff`) instead of throwing;
`error` is absent when the manifest applies, as in `applyPlatformChecked`. The dataset is not
modified.
