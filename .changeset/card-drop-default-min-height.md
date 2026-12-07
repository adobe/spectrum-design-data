---
"@adobe/spectrum-design-data": patch
"@adobe/design-data-wasm": patch
---

Remove the five `card` minimum-height records pinned to `qualifier: default`.

- The unqualified `minimum-height` set (96, 144, 192, 240, 288) is the card's
  default, so "default" added no meaning as a qualifier.
- The records had no `legacyKey`, so the legacy `@adobe/spectrum-tokens` output
  is byte-identical. Their `$ref` tokens stay in the dataset. Four are shared
  with the unqualified and hero-image sets; the size-s one
  (`container-minimum-height-2x-small`, 120px) is now referenced by no card
  record.
- The card spec sheet loses its "Height (minimum), default variant" block.
- Register `hero-image` in `registry/qualifiers.json`: the card's taller
  minimum-height set already uses it.
- The embedded relationships and registry change, hence the wasm patch.
