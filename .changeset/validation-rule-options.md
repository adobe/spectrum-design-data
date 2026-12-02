---
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": patch
---

Add validation rule options to the input components: `minLength` and `maxLength` on text field
and text area, `pattern` on text field, `inputType` on text field, `errorMessage` on number
field, date field and time field, and `isRequired` on checkbox. Names match React Spectrum S2,
except `inputType`: it mirrors the text area option, and S2 calls it `type` (with `tel` and
`search`), tracked separately. No rendering changes.
