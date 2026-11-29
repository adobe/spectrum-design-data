---
"@adobe/spectrum-design-data": patch
---

Calendar binds its title, weekday and day type styles, day size, row gap,
month gap, today-marker dot and day padding through relationships instead of
token selectors. Renders are byte-identical; the spec sheet gains rows for the
new relationships.
