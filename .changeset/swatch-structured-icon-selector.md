---
"@adobe/spectrum-design-data": patch
---

Swatch: the icon color now selects its relationship by part and attribute
(`{part: icon, attribute: content}`) instead of the "Disabled icon" context
string, which takes swatch to L3. The Disabled icon relationship is pinned to
`isDisabled: true` so it still wins over the mixed Dash UI icon record in the
disabled + mixed + pressed case. `value` leaves `notVisual` because the recipe
now reads it. Rendered output is unchanged; the "Disabled icon" spec-sheet block
is now titled "Disabled icon (disabled)".
