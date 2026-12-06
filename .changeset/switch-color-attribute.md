---
"@adobe/spectrum-design-data": patch
"@adobe/design-data-wasm": patch
---

Switch relationships now describe their fill and stroke colors as `color` plus an
`attribute` (`background` or `border`) instead of the fused `background-color` and
`border-color` properties, and the switch recipe selects by that attribute.
The gray-25 mark drawn on the selected track is its own `handle` record, and the
selected-track gray-25 records are labeled `Track`.
The checked switch track no longer draws an inner stroke; the only visible change is
antialiasing at the track edge.
