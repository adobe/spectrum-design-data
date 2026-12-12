---
"@adobe/spectrum-design-data": patch
"@adobe/design-data-wasm": patch
---

Add a demo to the action-bar `action-group` slot.

- **components/action-bar.json**: the slot declares three action-button
  fills, so every slot-hosting component has a demo (the `sdk-wasm:test`
  content-controls check expects one).
- **sdk/core/tests**: the demo host count rises from 16 to 17 and the
  action-bar demo golden is added.
