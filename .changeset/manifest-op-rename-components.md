---
"@adobe/design-data-spec": minor
---

Add `op: "rename"` for components to platform manifest `extensions/components/` entries.

An entry with `"op": "rename"`, a foundation component's `uuid` and a new `name` (and optionally
`basis.name` with the old name, and `reason`) renames that component for the platform's applied
graph. The rename is one pass after `include`, `includeNames` and `exclude` and before `overrides`.
The component keeps its `uuid`, and every use of the old name follows: the component's anatomy, slot
demo and `accepts` entries, visuals, behavior contracts, `composes` and `collection.item`,
relationship `scope.component` and token `name.component`. A pinned `legacyKey` is not rewritten, so
legacy output stays stable.

`MANIFEST-013` now also covers a component rename whose `uuid` no foundation component holds, or
whose new name another component has. `MANIFEST-012` covers `extensions/components`: a rename plus a
`replace` of one component, and two `replace` entries of one name, are one target twice.
`MANIFEST-010` and `MANIFEST-011` check a rename's name and `basis.name`. A rename entry is not
checked against the component schema, and `op: "rename"` on a field or mode set is still a load
error. A host with no components catalog (the wasm `Dataset.fromTokens`) skips the pass.
