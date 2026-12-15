<!-- Copyright 2026 Adobe. All rights reserved. -->

# Manifest canonical form

Cases for MANIFEST-008 to MANIFEST-012 and MANIFEST-014 to MANIFEST-016 (see `spec/manifest.md#canonical-form`). Each case is a `manifest.json` with an optional `extensions/` tree, applied to the `manifest-extensions/base/dataset.json` foundation. An optional `foundation-tokens.json` adds foundation tokens and `foundation-relationships/` adds foundation relationships. An optional `foundation-extras.json` (`{ "modeSets": [{ name, modes, default, uuid? }], "fields": [{ name, uuid? }], "components": [{ name, uuid }] }`) adds foundation mode sets and fields, which the shared base does not have (MANIFEST-016 needs them to replace), and gives the base `button` component, or adds a component, a `uuid` (a component `op: rename` names its target by it).

* `valid/*` applies cleanly and raises no canonical-form diagnostic.
* `invalid/*` applies cleanly too (these are not loader errors) and raises exactly the diagnostics in `expected.json`, as rule id and severity.

An optional `peer-manifests/*.json` holds other platforms' merged manifests (MANIFEST-009 compares registry terms against them). `invalid/registry-term-shared` raises MANIFEST-009 as an `Info`: it is a finding, not a failure.
