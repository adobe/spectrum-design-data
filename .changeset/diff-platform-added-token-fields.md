---
"@adobe/design-data-wasm": minor
"@adobe/design-data-spec": patch
---

`diffPlatform` and `platform diff` report per-field rows for a token a manifest adds.

An added token used to report `fields: []`, so its value showed only in the token name. It now
reports one row per leaf field it sets (`value`, `$ref`, `name.<key>`, `description` and so on),
each with no `original_value` and the value as `new_value`, the shape an override's rows have. This
is an output change: consumers that read `fields.length === 0` on an added token must adjust.
Removed tokens are unchanged. The spec's manifest page now states the row shape.
