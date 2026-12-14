---
"@adobe/design-data-wasm": minor
---

Add `Dataset.diffPlatform(manifest, pin?)`, which diffs the foundation against the foundation with a
platform manifest applied and returns the `design-data platform diff --json` document as data:
`{ base, head, diff: { changes, resolved }, diagnostics }`. Each change carries its `provenance`
(the manifest entries behind it). A manifest that cannot be applied returns `diagnostics` and
`error` instead of throwing. The dataset is not modified.
