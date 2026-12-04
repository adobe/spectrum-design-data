---
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": minor
---

Behavior contracts can describe a combo box's virtual focus.

- `overlay.virtualFocus` keeps the logical focus on the input part while the popup's items are
  only virtually focused. Vectors read `expect.activeDescendant` (an item index, or `null`) beside
  `expect.focus`; a trace's group carries `activeDescendant`.
- Arrow keys on a closed popup open it on the selected item (else the first or last); Enter
  chooses the virtually focused item; typing, a close and an open by anything else leave none.
- `menuTrigger` (`input`, `focus`, `manual`) is contract data guarding the host's open
  transitions. The web bindings gain a `combobox` role, and
  `conformance/behavior-popup/combobox.json` holds the vectors.
