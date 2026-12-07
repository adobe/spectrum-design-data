---
"@adobe/spectrum-design-data": patch
"@adobe/design-data-wasm": patch
---

Declare the typography `script` option inline with `values` (`latin`, `cjk`)
and default `latin` on body, code, detail, heading, illustrated-message and
title, so the explorer builds a dropdown instead of a switch that sent
`script=true`.
