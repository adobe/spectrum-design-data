---
"@adobe/spectrum-design-data": patch
"@adobe/design-data-wasm": patch
---

Move the component-level intents of button, action-button and clear-button into their behavior
contracts and remove the `accessibility` block from their component records. The spec sheets
are unchanged except that the Intents row now names the behavior contract as its source.
