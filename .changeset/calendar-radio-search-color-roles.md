---
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": patch
---

Split the colors that two recipe roles bind on calendar, radio-button and search-field.

The calendar day colors (4), the radio-button control colors (5) and the search-field value
colors (7) now use property `color` with an attribute. The calendar current-day indicator and
the radio-button disabled checked fill get their own `background` records (a part or option
pin keeps them apart from the text and ring records); the search-field placeholder and
leading icon get a record each. The matching selectors in the visuals follow. No rendering
changes (0 SVG and 0 PNG differences) and no legacy output changes.
