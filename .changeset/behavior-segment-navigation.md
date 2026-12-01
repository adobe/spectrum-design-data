---
"@adobe/design-data-spec": minor
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": patch
---

Add behavior contracts for Segmented text field, Time field and Date field (segment navigation).

- Each: a `group` container and a `collection` of segments. Every segment is a tab stop and
  carries the role `spinbutton`; ArrowLeft and ArrowRight move focus through the group role
  (no wrap).
- Facet `hasValue` on each segment is `false` while `isPlaceholder` is set. The contract only says a
  segment is empty; the platform supplies the localized text.
- Left out: increment and decrement keys, segment limits and values, and separator entries.
