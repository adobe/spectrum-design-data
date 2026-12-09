---
"@adobe/design-data-spec": minor
"@adobe/design-data-wasm": patch
---

Add a top-level `intents` field to behavior contracts.

`behavior.schema.json` gains `intents`, a list of ids from `registry/intents.json` that
label what a component is for (`trigger`, `choose`). SPEC-118 warns on an id that is not
registered. The spec sheet's accessibility section reads the contract's `intents` first
and falls back to the `accessibility` block when the contract sets none, and its Source
column then says "Behavior contract". No contract sets `intents` yet, so specs and sheets
are unchanged. Adds a valid and an invalid conformance fixture.
