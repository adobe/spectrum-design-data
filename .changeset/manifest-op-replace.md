---
"@adobe/design-data-spec": minor
---

Add `op: "replace"` to platform manifest `extensions/` entries and the `MANIFEST-016` check.

An `extensions/components`, `mode-sets` or `fields` entry that replaces a foundation record of the
same name now says so with `"op": "replace"`. The loader accepts `op` on these entries, validates
the record without it and never stores it. Without `op` the entry still replaces the record and
`MANIFEST-016` reports it: a warning now, an error from manifest `specVersion` 1.0.0. A new record
needs no `op`. `op: "replace"` on a name the foundation lacks, or on an entry that carries a
foundation record's `uuid` under another name (a rename, not supported yet), is a warning. Any other
`op` on a component or field is a load error. On a mode set, `replace` is a whole-set add, ordered
with the entries that have no `op`.

`validate-manifest`, `platform doctor` and `diagnoseManifest` report `MANIFEST-016`. Matching is by
name.
