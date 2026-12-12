---
"@adobe/design-data-spec": patch
---

Clarify the manifest spec: `scaleIndex` in a name object is compared by its decimal text, so `200`
and `"200"` are one name part. A writer should copy the foundation record's form.
