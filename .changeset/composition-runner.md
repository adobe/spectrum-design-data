---
"@adobe/design-data-spec": minor
"@adobe/design-data-wasm": minor
---

Execute behavior contract composition in the runner. A contract that `composes`
another runs it as its own session while the host's `open` is true, and the
session resets when `open` turns false.

- Steps with `in: alias` run in the composed session.
- `composed` expectations read its state.
- Its events reach the host prefixed with the alias.
- `overlay.initialFocus` accepts `alias.part`.
- A vector's `start.composed.<alias>` gives the session its options and items.
- The trace of a composing contract gains a `composed` object.

SPEC-118 no longer reports a composing contract as not yet executable.
