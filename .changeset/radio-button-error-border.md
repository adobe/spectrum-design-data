---
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": patch
---

Draw the radio-button error state as a negative control border.

The two `isError` control color records now carry the `border` attribute. The negative 900
record is the default error border; the negative 1000 record is pinned to the `hover` and
`down` states (one record per state, so the pins match the plain border records). Both pin
`isDisabled` false so a disabled radio keeps its disabled border. `isError` leaves `notVisual`.
Only `isError: true` renders change (border and the selected thick border);
every other option and state combination is byte-identical.

Source conflict, not confirmed by Design: React Spectrum S2 turns the radio border negative
when invalid, while the Spectrum Web Components gen 2 radio draws no error border (invalid is
group level there). The hover and down pin of the 1000 record is an invented pin Design should
confirm.
