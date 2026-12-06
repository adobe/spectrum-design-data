---
"@adobe/spectrum-design-data": patch
---

Draw the cover image in the standard dialog and the coach mark.

When `showImage` is true, each recipe draws a full-width placeholder image
at the top of the card. It uses the card's top corner radii and sits flush
with the top edge (no top padding).

The coach mark's `showImage` defaults to true, so its default render now
includes the image. Renders with `showImage` false are unchanged.
