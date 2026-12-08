---
"@adobe/design-data-spec": minor
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": minor
---

A `composes` entry can name its own lifetime with `when`.

- `when` is a guard over the host's facets (the grammar of a transition `guard`). The composed
  session lives while it holds: it starts when the guard turns true and is discarded when it
  turns false. A composed session can now outlive the host's `open`.
- An entry with no `when` behaves as before: it lives while the host's facet `open` is `true`.
  A host needs the facet `open` only when an entry has no `when`.
- SPEC-119 warns when a `when` reads a facet the contract does not declare, or tests a value the
  facet does not have.
