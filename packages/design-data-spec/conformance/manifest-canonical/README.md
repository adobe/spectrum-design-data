<!-- Copyright 2026 Adobe. All rights reserved. -->

# Manifest canonical form

Cases for MANIFEST-008, MANIFEST-010, MANIFEST-011, MANIFEST-012 and MANIFEST-014 (see `spec/manifest.md#canonical-form`). Each case is a `manifest.json` with an optional `extensions/` tree, applied to the `manifest-extensions/base/dataset.json` foundation. An optional `foundation-tokens.json` adds foundation tokens and `foundation-relationships/` adds foundation relationships.

* `valid/*` applies cleanly and raises no canonical-form diagnostic.
* `invalid/*` applies cleanly too (these are not loader errors) and raises exactly the diagnostics in `expected.json`, as rule id and severity.
