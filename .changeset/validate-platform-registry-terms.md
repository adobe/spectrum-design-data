---
"@adobe/design-data-wasm": patch
---

`design-data validate --platform <id>` now reads the registry with the terms that platform's manifest adds under `extensions/registry/`, the same way `validate-dataset --platform` does, so registry-backed rules such as SPEC-118 no longer report a term a manifest adds as unknown. `MANIFEST-015` now compares a manifest's terms against the foundation registry, so a new term is not reported as skipped and a duplicate of a foundation term still is.
