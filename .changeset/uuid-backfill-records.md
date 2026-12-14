---
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": patch
---

Give every component, field, mode set, mode and registry term a stable `uuid`.

Each of the 97 components, 33 fields, 3 mode sets, 7 modes and 814 registry terms now carries a
version 4 `uuid`, the same format as a token's. Mode entries move from a plain string to
`{ "name", "uuid" }`; the names are unchanged. Names and ids stay the lookup keys. Validation,
status, primer, legacy output, spec sheets and platform output are unchanged. The CLI's embedded
registry copy (`registry_data.rs`) is regenerated to include the uuids.
