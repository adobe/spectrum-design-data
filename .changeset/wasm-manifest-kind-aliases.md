---
"@adobe/design-data-wasm": minor
---

Add kind-named manifest methods `applyPlatformManifest`, `applyPlatformManifestChecked`,
`diffPlatformManifest` and `diagnosePlatformManifest`. They run the same code as `applyPlatform`,
`applyPlatformChecked`, `diffPlatform` and `diagnoseManifest`. The old names are deprecated and stay
for at least two minor releases.
