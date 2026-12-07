---
"@adobe/spectrum-design-data": patch
"@adobe/design-data-wasm": patch
---

Structure the card spacing records and add the anatomy parts they name.

`card` gains `header`, `footer` and `action-button` parts. Its 19 live edge-to-content and
between-part spacing records now carry `scope.part` and `scope.between` instead of a fused
property name or no part, so every endpoint is a declared part (the `thumbnail` endpoint is the
existing `preview` part). Three bare edge-to-content records with no size or density option
are deprecated as duplicates of the sized ones. No rendering changes and no legacy output
changes.
