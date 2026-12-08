---
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": patch
---

Split the color attribute on the button, action-button, close-button and clear-button records.

174 relationship records now use property `color` with an attribute (`content`, `border` or
`background`) instead of a bare `color`, `content-color` or `background-color`. The attribute
comes from the recipe props that bind each record. The close-button and clear-button icon
selectors and the button and action-button progress selectors in the visuals follow.
No rendering changes and no legacy output changes.
