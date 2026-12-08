---
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": patch
---

Split the color attribute on the relationship records of 35 more component families.

209 records now use property `color` with an attribute (`content`, `border`, `background` or
`overlay`) instead of a bare `color` or `content-color`. The attribute comes from the recipe props
that bind each record, then the record context. Where a `content-color` record fed a fill or
stroke in the recipe (checkbox, meter, progress-bar, slider, switch), it takes the recipe
attribute (`border` or `background`), and the visuals selectors follow. The two radio-button error
records take `border`, and the coach-mark and contextual-help title and description records move
from `background` to `content`. Records that need a split or collide with another record of the
same identity keep their old property for now: the calendar day part, the radio-button control
part, the search-field value part and the field-label static colors. No rendering changes and no
legacy output changes.
