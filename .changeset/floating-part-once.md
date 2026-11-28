---
"@adobe/design-data-wasm": patch
---

A floating part is drawn once per render request.

- **design-data-wasm**: the embedded engine used to solve floating parts again inside each
  repeat subtree (a field and every segment copy), so empty duplicates painted over the real
  one. A floating part is now drawn once, at the recipe root.
- **design-data-wasm**: a floating part anchored (`position.of`) to a part inside a repeat
  copy is now skipped with the diagnostic "position.of 'X' is not a drawn part".
