---
"@adobe/design-data-spec": minor
"@adobe/design-data-wasm": patch
---

A platform manifest can now list what it ships with `includeNames`, instead of excluding what it
does not. It takes token legacy keys (one name keeps a token's desktop, mobile and color-scheme
variants together) and relationship uuids, inline or as a JSON file next to the manifest. It
applies after `include` and before `exclude`, `overrides` and extensions. A record the foundation
adds later then stays out of the platform until the platform names it.

A name that matches no foundation token or relationship is an error (new rule SPEC-133), so a typo
or a renamed record is caught.

`design-data platform names [id]` prints the foundation names a platform ships (not the records it
adds in `extensions/`) in the same shape, so a platform can convert an `exclude` manifest and check
that the applied set did not change. Duplicate names, and a names file that is not inside the
platform directory, are errors.
