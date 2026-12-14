---
"@adobe/design-data-spec": major
---

Add an optional `uuid` to components, mode sets, modes, fields and registry terms, and let a mode be
an object.

A `uuid` (the same format as a token's) is optional on `component.schema.json`,
`mode-set.schema.json`, `field.schema.json` and each value in `registry-value.json`. The name or id
stays the lookup key.

Breaking: `modes.items` in `mode-set.schema.json` is now a string or an object
`{ "name": <string>, "uuid": <uuid>, ... }`, and one array may mix both. A consumer that reads
`modes` as an array of strings must take an object's `name`. Mode names must be unique across both
forms (`SPEC-005`). A rewriting tool must keep an object mode and its `uuid`. Existing data with
string modes is unchanged. This revision mints no uuids and backfills none.
