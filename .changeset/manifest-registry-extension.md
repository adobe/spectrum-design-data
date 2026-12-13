---
"@adobe/design-data-spec": minor
---

A platform manifest can now add terms to a registry.

- **`extensions/registry/<registry>.json`**: full registry term records for the registry the file
  name names, checked by the new `registry-extension.schema.json`.
- Added terms are part of the registry for the applied graph, so a `platform-extensions/` `termId`
  or a token may use them. An unknown term is still rejected.
- A term with an id or alias the registry already holds is skipped whole; the first record wins.
- The `facets`, `environment`, `relationship-contexts` and `behavior-exemptions` registries reject
  manifest terms for now; they carry data this release cannot apply.
- `spec/manifest.md` gains the `extensions/registry/` section and the apply order.
