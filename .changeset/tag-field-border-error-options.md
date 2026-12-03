---
"@adobe/spectrum-design-data": minor
---

Move the five `tag-field` "Border (error)" relationship records to `scope.options.isError` (with the
state in `scope.options.state`), the same shape `text-field` uses. The records now read
"Border" with `isError: true`, so they no longer share an identity with the non-error "Border"
records. No token or rendered value changes.
