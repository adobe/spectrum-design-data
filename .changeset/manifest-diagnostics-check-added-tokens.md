---
"@adobe/design-data-spec": minor
"@adobe/design-data-wasm": patch
---

Check the tokens a manifest adds against the field catalog in the manifest diagnostics.

`diagnoseManifest`, `applyPlatformChecked`, `design-data validate-manifest` and `platform doctor`
now judge the name object of each `extensions/tokens` token against the catalog with the manifest's
own `extensions/fields` merged in. A wrong-typed value (text for an integer field) is `SPEC-137`,
with the message `validate` gives. A name key the catalog does not declare, such as a field a
caller's catalog lacks, is the new warning `MANIFEST-019` (`manifest-token-name-field-declared`).
`validate` on a dataset is unchanged for a valid manifest.
