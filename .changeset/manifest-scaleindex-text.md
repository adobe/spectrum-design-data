---
"@adobe/design-data-spec": patch
---

Clarify the manifest spec: the rename collision check compares `scaleIndex` by its decimal text, so
`200` and `"200"` are one name part, while `basis.name` compares exactly. A writer should copy the
foundation record's form.
