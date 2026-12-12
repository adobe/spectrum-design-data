---
"@adobe/design-data-spec": minor
---

Specify the canonical form of a platform manifest and check it.

- **spec/manifest.md**: new Canonical form, Ids and collisions and Deriving a delta
  sections; MANIFEST-008 and MANIFEST-010 to MANIFEST-012 in the diagnostics table.
- **schemas/manifest.schema.json**: `overrides[]` entries take optional `reason` and
  `basis`. Extension fragments take them too; the loader drops them before it checks
  the record against its own schema.
- **rules/rules.yaml**: MANIFEST-008 (a manifest-owned token or relationship reuses a
  foundation `uuid`, error), MANIFEST-010 (redundant override), MANIFEST-011 (stale
  `basis`), MANIFEST-012 (two entries for one target; warning, error from spec 1.0.0).
- **conformance/manifest-canonical**: valid and invalid cases for each rule.
- **CLI**: `validate-manifest` and `platform doctor` report the four checks, through
  one core entry point, `diagnose_manifest`, that also holds MANIFEST-001 to 006, the
  pin check and the shadow list. The platform manifests here produce no new finding.
