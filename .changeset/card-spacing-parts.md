---
"@adobe/spectrum-design-data": patch
"@adobe/design-data-wasm": patch
---

Structure the card spacing records and add the anatomy parts they name.

`card` gains `header`, `footer` and `action-button` parts. Its 22 edge-to-content and
between-part spacing records now carry `scope.part` and `scope.between` instead of a fused
property name or no part, so every endpoint is a declared part (the `thumbnail` endpoint is the
existing `preview` part). No rendering changes and no legacy output changes.
