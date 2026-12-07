---
"@adobe/spectrum-design-data": patch
"@adobe/design-data-wasm": patch
---

Select-box relationships now describe their illustration and label colors as `color` plus
`attribute: content` instead of the fused `content-color` property, and the select-box
recipe selects by that attribute. Rendered output is unchanged.
