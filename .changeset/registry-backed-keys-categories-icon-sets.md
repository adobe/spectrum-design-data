---
"@adobe/design-data-spec": minor
---

Keyboard keys, guideline categories and icon sets are registry terms instead of closed schema enums.
The schemas (`behavior-bindings`, `guideline`, `component-visual`) now accept any non-empty string,
and three new error rules check the value against the dataset's registry: SPEC-138
(`behavior-key-registered`, a binding's `key` and a vector step's `input.key`, against
`keyboard-keys.json`), SPEC-139 (`guideline-category-registered`, against
`guideline-categories.json`) and SPEC-140 (`icon-set-registered`, a recipe icon part's `icon.set`,
against `icon-sets.json`). A dataset that registers a new term makes the value valid. On the
repository dataset `validate` reports the same findings as before.

What a user sees: an unregistered key, category or icon set is now reported by the rule, not by the
schema, and registering the term in the dataset's `registry/` folder clears it. A `guidelines/`
fragment whose `category` is not a string still fails the schema.
