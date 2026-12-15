---
"@adobe/design-data-spec": patch
---

Apply a platform manifest's registry terms and the fields catalog on the CLI path.

`design-data behavior test` and `design-data validate-dataset --platform` now add the selected
platform manifest's `extensions.registry` terms to the dataset's registry, so SPEC-118 no longer
reports a facet the manifest adds and the runner honors a manifest facet's `blocksInteraction`.
`behavior test` has its own `--platform` (key bindings), so it reads the manifest from
`DESIGN_DATA_PLATFORM` or `default_platform`. `design-data validate --platform` now loads the
foundation `fields/` catalog, so a manifest field that replaces a foundation field without
`op: "replace"` reports MANIFEST-016, as components and mode sets already did. Output is unchanged
when no manifest is selected.
