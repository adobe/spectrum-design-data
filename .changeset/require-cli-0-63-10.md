---
"@adobe/spectrum-design-data": patch
---

Raise the dataset `requires.cli` from 0.63.9 to 0.63.10, the oldest released CLI
  that reads and checks this data.

- Older CLIs now refuse the data with a `requires.cli` message instead of misreading it.
  Behavior `relations`, the clear-selection intent with its Escape binding, and the
  toolbar role are in the 0.63.10 binary only. 0.63.9 fails five `behavior test` cases
  and reports SPEC-104 errors on collection slot demos.
- `layoutRevision` stays at 8. The smoke set renders byte-identical on both CLIs.
