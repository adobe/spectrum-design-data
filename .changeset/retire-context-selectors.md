---
"@adobe/design-data-spec": major
---

Retire `context` selectors in visual recipes. The `relationshipSelector` schema no
longer accepts `context`, and SPEC-062 reports a selector that names it or that
names neither `part` nor `between`. A selector names `property` and its structured
identity (`attribute`, `part`, `between`). A relationship record keeps `context` as
a label only; the spec sheet still groups by it and SPEC-087 `derived` entries still
name it. Existing datasets still load and render; `validate-dataset` now reports
their context selectors as errors.
