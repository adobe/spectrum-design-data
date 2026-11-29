---
"@adobe/design-data-wasm": patch
"@adobe/spectrum-design-data": minor
---

Draw the error icon on Picker, Text field and Text area, and the placeholder on the two text
fields.

- Picker, Text field, Text area: an `error-icon` part (alert triangle, `negative-visual-color`),
  shown when `isError` is true, sized 16/18/20/22 px by `workflow-icon-*`. Padding and gap use
  the existing alert-icon relationships.
- Text field, Text area: a `placeholder` option and part, drawn when there is no value, colored
  by `neutral-subdued-content-color-default`.
- The Text area drag handle is not drawn yet (it is not in the Figma component).
- Recipe snapshots for the three components are regenerated.
