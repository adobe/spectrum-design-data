---
"@adobe/design-data-spec": major
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": patch
---

`scaleIndex` in a token name object is now an integer only. The token schema declares it `integer`,
so a record that writes it as text (`"100"`) fails schema validation, including `extensions/` tokens
in a platform manifest. Before, the schema typed it as a string only by default: the foundation held
a number for most tokens, and a platform extension rejected one.

The 18 drop-shadow tokens that held `"100"`, `"200"` or `"300"` (`color` in `color-aliases`, and
`blur`, `x` and `y` in `layout`) now hold integers. Their uuids, names, values and legacy keys are
unchanged, and so is the legacy output. The iOS platform manifest's imported tokens and the iOS
override importer use integers too. The manifest spec now says the rename collision check and
`basis.name` compare `scaleIndex` exactly, as integers.

Migration: write `"scaleIndex": 100`, not `"scaleIndex": "100"`, in any extension token or name
object.
