---
"@adobe/spectrum-design-data": minor
---

Remove the `default` state from `menu`: it is the implicit idle state, not an interaction state.

- The three menu item background records no longer pin `state: ["default"]`.
- `default` is gone from the `states` list of `menu`. The registry term stays as the implicit
  idle state.
- Renders are unchanged. The menu spec sheet shows the idle rows with no state, not `default`.
