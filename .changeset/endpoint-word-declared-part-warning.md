---
"@adobe/design-data-spec": minor
"@adobe/design-data-wasm": patch
---

Add the warning SPEC-135: an endpoint word of a live relationship record, `scope.between.from` and
`.to` or, for a record with no `between`, the "X to Y" words of its `context` bracket, should be an
anatomy part its component declares. Axis words (`edge`, `top/bottom edge`) and registry aliases of a
declared part resolve. A deprecated record, a record using the legacy `options.from/to` shape and a
record whose component declares no anatomy are not checked.

Today 120 live records in 25 components name a word that is not a part (legacy words such as `text`,
child component names such as `avatar`, layout frames such as `content`); the count is held at a
per-component baseline, and a report of the words per component is committed in the core tests.
A new record that names a non-part word fails the baseline test. No data changes.
