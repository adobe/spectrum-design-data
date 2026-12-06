---
"@adobe/design-data-spec": minor
"@adobe/design-data-wasm": patch
---

A nested component part's `with` can now carry `iconRotation` (0, 90, 180 or 270, clockwise), which
sets the rotation of the nested component's content icons about their center and replaces the icon
part's own `rotation`. It needs `with.icon` (SPEC-089 reports it otherwise, and for any other value)
and is not mirrored by writing direction. A slot fill's `options.iconRotation` is ignored. With the
`chevron` icon, `180` points left and `0` right.
