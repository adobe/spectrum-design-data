---
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": patch
---

Convert the combo-box value, alert icon and focus ring colors to property `color` with an attribute.

The five value records (`content-color`), the three alert icon records and the focus ring
record now carry `color` plus `content` or `border`, and the value recipe selector follows.
The gray 600 records labeled "Label (populated true/false)" stay as they are. No rendering
changes (0 SVG and 0 PNG differences) and no legacy output changes.
