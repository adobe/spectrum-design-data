---
"@adobe/spectrum-design-data": patch
---

Swatch: the icon color now selects its relationship by part and attribute
(`{part: icon, attribute: content}`) instead of the "Disabled icon" context
string, which takes swatch to L3. The Dash UI icon relationship gets
`isDisabled: false`, so a disabled mixed swatch keeps the disabled icon color
with and without an interaction state. `value` leaves `notVisual` because the
recipe now reads it. Rendered output is identical on every swatch option and
state combination checked. The Dash UI icon spec-sheet row now carries
`isDisabled: false` in its conditions.
