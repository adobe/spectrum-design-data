---
"@adobe/design-data-spec": minor
---

Add `op: "rename"` for mode sets to platform manifest `extensions/mode-sets/` entries.

An entry with `"op": "rename"`, a mode set's `uuid` and a new `name` (and optionally `basis.name`
and `reason`) renames that set for the platform's applied graph, in the same pass as component
renames and before `overrides`. The set keeps its `uuid`, modes and default, and every key the old
name was follows: token `name` object keys, relationship `scope.options` keys, the
`modeSetRestrictions` key and `platformExtensions[].extends`. Other mode-set ops on the set (and the
rest of the manifest) use the new name; a rename may sit beside `addMode`, `removeMode` and
`setDefault`. A swap or chain of set names is allowed; a new name that is a reserved name-object key
or a field name is refused.

The foundation mode sets `colorScheme`, `scale` and `contrast` cannot be renamed: the manifest is
refused with `MANIFEST-013`, which also covers an unknown `uuid`, a name another mode set has and a
second rename of one set. `MANIFEST-012` covers a rename plus a `replace` of one set, and
`MANIFEST-010` and `MANIFEST-011` check a rename's name and `basis.name`. A host with no mode sets
skips the pass. The field of the same name as a mode set is not renamed with it.
