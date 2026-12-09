---
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": patch
---

Draw the radio-button error state in negative red.

The two `isError` control color records now carry the `border` attribute, and three new
`background` records (selected plus error) draw the selected control's thick border in the
same reds. The negative 900 record is the default; the negative 1000 record is pinned to
`hover` and `down`, one record per state. All carry `isDisabled` false, so a disabled radio
keeps its disabled color, and an invalid selected radio overrides the emphasized accent.
`isError` leaves `notVisual`. Only `isError: true` renders change; every other option and
state combination is byte-identical.

Source conflict, not confirmed by Design: React Spectrum S2 turns the radio border negative
when invalid, while the Spectrum Web Components gen 2 radio draws no error border (invalid is
group level there). The hover and down pin of the 1000 record is an invented pin Design should
confirm.
