---
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": patch
---

Add the foundation fields `renderingBehavior` and `modeBehavior`.

Two optional name-object fields for primitive and semantic color tokens, each with a one-term
advisory registry (`rendering-behaviors.json`: `transparent`; `mode-behaviors.json`: `static`). An
unknown term only warns, so terms can be added later. The CLI embeds both registries.
