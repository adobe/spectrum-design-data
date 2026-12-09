---
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": patch
---

Draw the radio-button error state in negative red.

The `isError` control color records now carry the `border` attribute and bind the semantic
negative tokens checkbox uses (`negative-content-color-default`, `-hover`, `-down`); three
new `background` records (selected plus error) draw the selected control's thick border in the
same reds. Default is negative 900; hover and down are negative 1000, one record per state.
All carry `isDisabled` false, so a disabled radio keeps its disabled color, and an invalid
selected radio overrides the emphasized accent.
`isError` leaves `notVisual`. Only `isError: true` renders change; every other option and
state combination is byte-identical.

Source conflict, not confirmed by Design: React Spectrum S2 turns the radio border negative
when invalid, while the Spectrum Web Components gen 2 radio draws no error border (invalid is
group level there). Keyboard focus keeps negative 900 here, while checkbox uses 1000.
