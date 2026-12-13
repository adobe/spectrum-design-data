---
"@adobe/design-data-spec": minor
"@adobe/design-data-wasm": patch
---

New check `MANIFEST-014` (`manifest-mode-value-is-in-set`, warning): a mode value in a platform
manifest that is not a mode of the mode set it names. It covers an `extensions/tokens` token's
`name`, an `overrides[]` rename's `name`, and a `modeSetRestrictions` `allowed` list, for example a
token with `"interfaceLevel": "nope"` on a set that holds `base` and `elevated`. The engine keeps
such a value and no context of the set selects it, so before this the token silently never applied.

The value is judged against the mode set as the manifest leaves it, after every `addMode`,
`removeMode`, `setDefault`, `remove` and whole-set edit, so a manifest that adds a mode with
`addMode` and then uses it is clean in any file order. `validate-manifest`, `platform doctor`,
`validate` and `diagnose_manifest` report it. No manifest in `platforms/` changes.
