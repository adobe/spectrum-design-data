---
"@adobe/spectrum-design-data": patch
"@adobe/design-data-wasm": patch
---

Fix the spec sheet drawing the wrong field stroke for the date-picker. When a selector's
records are filed under more than one context (the default stroke in one, its focus and
error pins in another), the sheet now resolves them by the selector's part and attribute,
as a batch render does, so all 36 date-picker blocks draw the same field stroke as the
batch render (the focus blocks gray-800, the error blocks the negative border red, the
rest gray-300; they drew white). Render output is unchanged; only date-picker sheet scenes
change.
