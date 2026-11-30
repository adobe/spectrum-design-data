---
"@adobe/spectrum-design-data": patch
---

`design-data render` and `site` now honor a platform manifest's
`modeSetRestrictions`, as `resolve` and `export` already do. `render` (and
`render --batch` states) fails on a color scheme or scale the manifest does
not allow, and `site` writes only the allowed variants. Output without a
platform manifest is unchanged.
