---
"@adobe/design-data-spec": minor
---

Add `range.wrap: "inclusive"` to the behavior contract: a closed cycle over
`[min, max]`, so an hour 1 to 12 steps 12 up to 1 and 1 down to 12, and an
empty value steps up to `min` and down to `max`. `wrap: true` keeps its
half-open meaning. SPEC-119 warns on a `wrap` that is neither a boolean nor
`"inclusive"`.
