---
"@adobe/design-data-spec": patch
"@adobe/design-data-wasm": patch
---

Report a component rename and a mode set rename once in the platform diff.

A component that keeps its `uuid` under a new name is one `renamed` change, not a removal plus an
addition. The relationships, tokens, recipes and other components that changed only because they
name the component are rolled up under it (`cascade`), so the manifest entry that renames the
component is the one cause. Mode sets are a new diff layer (`mode-set`, identified by `uuid`) with
their own attribution to `extensions/modeSets/` entries. `Dataset.diffPlatform` and
`design-data platform diff` carry the new layer and the `cascade` list; the table prints
`old -> new (+N rolled up)`.
