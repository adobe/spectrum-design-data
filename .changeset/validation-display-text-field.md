---
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": patch
"@adobe/design-data-spec": minor
---

Text field and text area behavior contracts now model validation display.

* New `invalid`, `hasHelpText` and `hasErrorMessage` facets.
* `aria-invalid` reads the `invalid` facet.
* An `aria-describedby` relation links the field to its help text: the error
  message while invalid, otherwise the help text.
* Adds WCAG 3.3.1, 3.3.2 and 3.3.3, and conformance vectors.
* Validation rules are not modeled yet.
