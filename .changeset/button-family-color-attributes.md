---
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": patch
---

Split the colour attribute on the button, action-button, close-button and clear-button records.

170 relationship records now use property `color` with an attribute (`content`, `border` or
`background`) instead of a bare `color`, `content-color` or `background-color`. The attribute
comes from the recipe props that bind each record. The close-button and clear-button icon
selectors in the visuals follow. Four record (the progress-part `content-color` records on
button and action-button, which the recipe binds as a background) stay as they are for review.
No rendering changes and no legacy output changes.
