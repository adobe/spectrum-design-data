---
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": patch
---

Draw the field-label static colour.

The two `staticColor` label colour records (white, black) now carry the `content` attribute and
pin `isDisabled` false, so the recipe picks the default neutral-subdued record unless `staticColor`
is set, and a disabled label keeps its disabled colour. The label and necessity-indicator colour
bindings gain `staticColor` white and black entries, and `staticColor` leaves `notVisual`. Only
`staticColor: white` and `black` renders change (label and asterisk colour); every other option and
state combination is byte-identical.

Source conflict, not confirmed by Design: React Spectrum S2 draws one `transparent-overlay-1000`
token for the static colour, while these records use the palette white and black. Spectrum Web
Components gen 2 has no field-label static colour support.
