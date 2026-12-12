---
"@adobe/spectrum-design-data": minor
---

Add `studio` to the platform-implementations registry.

- **packages/design-data/registry/platform-implementations.json**: new `studio` value, so manifests
  that declare `platform: "studio"` no longer get the advisory "not in the registry" warning.
