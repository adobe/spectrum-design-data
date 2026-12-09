---
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": patch
---

Convert the combo-box value, alert icon, focus ring and placeholder colors to property `color` with an attribute.

The five value records (`content-color`), the three alert icon records and the focus ring
record now carry `color` plus `content` or `border`, and the value recipe selector follows.
The three gray 600 records move to context `Value` and apply when the new `isPopulated`
option is false (the placeholder, default true): a combo box drawn with `isPopulated: false`
shows the gray 600 value text, and the spec sheet gains that condition. No other rendering
changes and no legacy output changes.
