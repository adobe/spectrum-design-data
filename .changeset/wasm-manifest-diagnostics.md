---
"@adobe/design-data-wasm": minor
---

`Dataset` can now check a platform manifest and return the findings as data instead of a thrown
string.

- `diagnoseManifest(manifest, pin?)` returns `{ code, severity, message, target?, entry? }[]` for
  the manifest checks (MANIFEST-001 to MANIFEST-013, SPEC-082, SPEC-132, and extensions that shadow
  a foundation name). It does not change the dataset. The manifest arrives with its `extensions/`
  merged inline, as for `applyPlatform`. `pin` is the release the project pins, for MANIFEST-002.
- `applyPlatformChecked(manifest, pin?)` applies the manifest like `applyPlatform` but returns
  `{ modeSetRestrictions, diagnostics, error? }`; a manifest that cannot be applied sets `error` and
  leaves the dataset unchanged.

`applyPlatform` is unchanged: it still throws on a bad manifest.
