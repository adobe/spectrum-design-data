---
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": patch
---

Draw the field-label static color.

The two `staticColor` label color records (white, black) now carry the `content` attribute and
pin `isDisabled` false, so the recipe picks the default neutral-subdued record unless `staticColor`
is set, and a disabled label keeps its disabled color. The recipe binding is unchanged. `staticColor`
leaves `notVisual`, because the recipe now reads it through those records. Only `staticColor`
white and black renders change (label and asterisk color); every other option and state
combination is byte-identical.

Source conflict, not confirmed by Design: React Spectrum S2 draws one `transparent-overlay-1000`
token for the static color, while these records still bind the deprecated palette white and black.
Spectrum Web Components gen 2 has no field-label static color support.
