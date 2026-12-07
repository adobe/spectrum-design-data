---
"@adobe/design-data-spec": minor
"@adobe/design-data-wasm": patch
---

Break candidate ties in the visual recipe resolver by explicit pins.

When two candidates match the same number of pinned options, the one that pins more options
the request set to a non-default value now wins over one that matches only because an option
sits at its default. A request that leaves an option unset keeps today's order. No data
changes: every component renders as before. This lets a record pinned to `staticColor` sit
beside the `variant` default records of the same part.
