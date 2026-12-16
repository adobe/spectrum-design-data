---
"@adobe/design-data-spec": minor
---

Let a token name object carry integer and array values for manifest-defined fields.

`token.schema.json` accepted only string values for name-object keys it does not name, so a token
using an integer-valued manifest field failed schema validation. Those keys now accept a string, an
integer or a non-empty array of strings, the three `valueType` values a field can declare. Named
foundation fields keep their exact types. SPEC-137 (renamed `name-field-value-type`) now checks
every name-object field against its catalog `valueType`, so a wrong type, such as text for an
integer field, is still an error. `scaleIndex` keeps its message. An array is non-empty. The legacy
key reads only string values, so an integer or array field must set `excludeFromLegacyKey: true`.
