---
"@adobe/spectrum-design-data": patch
"@adobe/design-data-wasm": patch
---

Give the color relationship records of body, code, detail and heading text
(`content`), the coach-indicator ring (`border`) and the standard-panel
drag handle (`background`) a `scope.attribute`, decided by the recipe prop
that binds each one. Rendering and the legacy token output are unchanged.
