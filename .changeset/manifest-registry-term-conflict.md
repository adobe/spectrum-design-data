---
"@adobe/design-data-spec": minor
---

Specify `MANIFEST-009` and add `MANIFEST-015` for platform manifest registry terms.

`MANIFEST-009` compares a manifest's `extensions/registry` terms with those of peer manifests the
host supplies (`validate-manifest --peer <FILE>`). The same term id with different content is an
error that blocks a later move or promote; identical content is an info, a candidate to share.

`MANIFEST-015` (warning) reports a term skipped under first-record-wins: its id or an alias is
held by the foundation registry, or an earlier term of the manifest (a duplicate id in one
fragment, or an alias collision). The skip was silent before; the manifest still applies.

The four registries `facets`, `environment`, `relationship-contexts` and `behavior-exemptions`
stay rejected for manifest terms.
