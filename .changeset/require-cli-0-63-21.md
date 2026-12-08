---
"@adobe/spectrum-design-data": patch
---

Raise the dataset `requires.cli` from 0.63.10 to 0.63.21, the oldest released CLI
that draws this data correctly.

- Older CLIs now refuse the data with a `requires.cli` message instead of misreading it.
  Literal icons with `iconRotation` (picker and combo-box icons, the calendar recipe) and
  the picker and combo-box behavior contracts (`selectAndClose`, `virtualFocus`) are in
  the 0.63.21 binary only.
- `layoutRevision` stays at 8. Existing recipes lay out the same on both CLIs.
