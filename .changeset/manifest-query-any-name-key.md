---
"@adobe/design-data-spec": minor
"@adobe/design-data-wasm": patch
---

Platform manifest `include`, `exclude` and override-target queries now accept any field of the
token name object (`colorFamily`, `scaleIndex`, and so on), matched exactly like the listed
keys. A key no token carries is still an error naming the key.

The manifest spec now states the application order (include, exclude, overrides, extension
tokens), and a new warning, SPEC-132, reports an override whose target matches no token after
include and exclude. Before, such an override was dropped without a trace.
