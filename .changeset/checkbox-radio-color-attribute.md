---
"@adobe/spectrum-design-data": patch
"@adobe/design-data-wasm": patch
---

Checkbox and radio-button relationships now describe their fill colors as `color` plus
`attribute: background` instead of the fused `background-color` property, and the checkbox
and radio-button recipes select by that attribute.
The gray-25 mark drawn on the selected control is its own record on its own part: the
`checkmark` and `dash` parts (`attribute: content`) for checkbox and the `selection-indicator`
part (`attribute: background`) for radio-button.
Rendered output is unchanged.
