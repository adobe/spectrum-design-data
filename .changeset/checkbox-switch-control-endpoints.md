---"@adobe/spectrum-design-data": patch
"@adobe/design-data-wasm": patch
---

Checkbox and switch spacing relationships no longer name `control` as an endpoint, because
`control` is not a part in either component. The 16 records (top edge to control, control to
label) now point at the part that exists: `box` for checkbox and `track` for switch. Their
context text, the derived-spacing context in the recipes and the recipe gap selector follow
(for example "Spacing (box to label)"). Token values, `$ref` ids and record ids are unchanged,
and rendered output is unchanged.
