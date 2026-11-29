---
"@adobe/spectrum-design-data": patch
---

Repoint five relationship `$ref`s (action-bar, rating, segmented-control, tabs)
off deprecated component height tokens to their `replacedBy` base-height
tokens. Values are identical (24, 32, 48, 56px); renders are unchanged.
