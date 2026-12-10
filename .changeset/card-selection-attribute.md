---
"@adobe/spectrum-design-data": patch
---

Mark the card selection background colors (light, dark, wireframe) and the card selection and drop-zone background opacity records with `scope.attribute: background`. Values and token names are unchanged; the opacity records drop their `object` field in favor of `attribute`. Three SPEC-128 warnings drop.
