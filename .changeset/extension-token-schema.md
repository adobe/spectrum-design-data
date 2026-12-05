---
"@adobe/design-data-spec": patch
"@adobe/design-data-wasm": patch
---

A platform manifest extension token (`extensions/tokens/*.tokens.json`) can now carry `$schema`,
exactly as a foundation token does. It must be one of the `schemas/token-types/*.json` URLs, and
any other value is a schema error. Before, `token.schema.json` rejected the key, so extension
tokens could not be typed and a DTCG export emitted no `$type` for them. The type now flows to
the DTCG output.
