---
"@adobe/spectrum-design-data": patch
---

Button, action button and close button: static-color relationship records no
longer bind the deprecated `transparent-white-*` / `transparent-black-*` tokens.
They now use each token's `replacedBy` target (for example `transparent-white-200`
0.14 becomes `transparent-static-white-300` 0.16, and `transparent-black-900` 0.93
becomes `transparent-static-black-950` 0.96). Static disabled backgrounds, content
and borders that bound a raw transparent token now bind the matching
`disabled-static-white|black-*` token. Only static-color renders change.
