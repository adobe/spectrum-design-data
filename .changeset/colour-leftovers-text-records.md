---
"@adobe/spectrum-design-data": patch
---

Convert the remaining unconverted text-color records. The combo-box, text-field and
text-area field text colors (default and disabled) move from the `content-color`
property or the "Background and border" context to `color` with `attribute: content`
and the "Text" context. The tree-view selected row border record moves from
`content-color` to `color` with `attribute: border`. The combo-box disabled value
binding follows. Values, uuids and renders are unchanged.
The six field records also change `contextRole` from background and border to label.
