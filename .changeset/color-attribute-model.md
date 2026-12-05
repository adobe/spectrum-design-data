---
"@adobe/design-data-spec": minor
"@adobe/spectrum-design-data": patch
"@adobe/design-data-wasm": patch
---

Define the color relationship model: `scope.property` `color` with a required `scope.attribute`
(`background`, `border`, `content`, `shadow` or `overlay`) that says where the paint goes. This is
the color slice of the taxonomy RFC (#1453), after the `color` plus `attribute` proposal in #1454.

The registry gains the attribute `content` (the paint of text and icons). `background-color` and
`border-color` are marked superseded by `color` (`governance.status`, `replacedBy`); the
`deprecated` flag follows once the live records that use them have migrated.

Four warnings, each held at a per-component baseline until every component has migrated:
SPEC-128 (a `color` record has an attribute), SPEC-129 (the attribute agrees with the recipe prop
that binds it), SPEC-130 (one role per record) and SPEC-131 (a relationship's `scope.property` is
not a deprecated property term). No data changes.
