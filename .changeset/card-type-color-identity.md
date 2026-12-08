---
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": patch
---

Decompose the card title typography and content-color records.

The 12 card title `font-size-*` records now use property `font-size` pinned by `size`
(xs 50, s 75, m 100, l 200, xl 300), and the two title `line-height-100` records use
`line-height`. The three `content-color` records (selected border, description, disabled)
use property `color` with an attribute. The description `content-color` record, a duplicate
of the description `color` record, and the two unqualified title-below minimum-height records,
which duplicate the sized ones, are deprecated. The hero-image minimum-height records share the
`Height (minimum)` context and stay pinned by their qualifier. `card` reaches level 2: no fused
property names and no identity collisions. No rendering changes and no legacy output changes.
