---
"@adobe/spectrum-design-data": patch
---

Draw the cover image in the standard dialog and the coach mark. When `showImage` is true, each recipe now draws a full-width placeholder image at the top of the card, with the card's top corner radii, a Figma-sized height, and no top padding so the image sits flush. The coach mark's `showImage` defaults to true, so its default render now includes the image; renders with `showImage` false are unchanged.
