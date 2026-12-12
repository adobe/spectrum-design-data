---
"@adobe/design-data-spec": major
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": patch
---

`scaleIndex` in a token name object must now be an integer, in the foundation and in platform
`extensions/` tokens. The token schema declares it `integer`, and the new error SPEC-137
(`scale-index-integer`) rejects text (`"100"`) or a fraction in any token, so `design-data validate`
fails on both. Before, the schema had no `scaleIndex` entry, so a platform extension had to write it
as text and rejected a number, while the foundation used numbers.

The 18 drop-shadow foundation tokens that held `"100"`, `"200"` or `"300"` (`color` in
`color-aliases`, and `blur`, `x` and `y` in `layout`) now hold integers, for consistency. Their
uuids, names, values and legacy keys are unchanged, and so is the legacy output. The 624 imported
iOS tokens and the iOS override importer use integers too.

Consumers now see `scaleIndex` as a number: `query --format json` and other readers of these records
get a number for the 18 foundation tokens and the 624 iOS tokens.

The manifest spec says the rename collision check ignores number versus text, and `basis.name`
compares `scaleIndex` exactly.

Migration: write `"scaleIndex": 100`, not `"scaleIndex": "100"`, in any token.
