---
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": patch
---

Split the color attribute on the relationship records of 35 more component families.

207 records now use property `color` with an attribute (`content`, `border`, `background` or
`overlay`) instead of a bare `color` or `content-color`. The attribute comes from the recipe props
that bind each record, then the record context. Where a `content-color` record fed a fill or
stroke in the recipe (checkbox, meter, progress-bar, slider, switch), it takes the recipe
attribute (`border` or `background`), and the visuals selectors follow. The coach-mark and
contextual-help title and description records move from `background` to `content`. The
field-label static colors keep their bare `color` for now, because attributed they would join the
default record. No rendering changes and no legacy output changes.
