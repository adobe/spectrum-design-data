---
"@adobe/design-data-spec": minor
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": patch
---

Add an optional `value` to behavior contracts: the `state` option the user changes and an app
binds two-way.

- Schema and spec: `value` is a string option id. SPEC-127 (error) requires it in `state` and
  rejects it on a contract with `range` or `ranges`, where `range.value` marks the bound option.
- Data: checkbox, switch and action-button bind `isSelected`; text-field, text-area and
  search-field bind `value`. Contracts with no user-changed option, and groups whose selection
  lives in their items, omit it.
