---
"@adobe/design-data-spec": minor
---

Add an optional `$extensions` object to token, relationship, component, mode-set, field and
registry-value records. Keys must be reverse-DNS namespaces such as `com.adobe.spectrum-studio`.
Validators, renderers, resolvers and exporters ignore it, and tools preserve it when a record moves,
promotes or applies. See spec/dataset-layout.md#record-extensions.
