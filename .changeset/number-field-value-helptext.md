---
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": patch
---

Add a `helpText` option to number-field and make the `value` option a string.
The value part now draws the `value` option when it is set, and the help-text
part draws `helpText` (shown only when `helpText` is set). With no `value`, the
engine still falls back to the request label.
