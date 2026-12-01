---
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": minor
---

Rewrite the typography component options (D2a, H1a) and lift body and heading to level 3.

- **components/{body,heading,detail,title,code}.json**: `classification` becomes `family`;
  `emphasis` is declared as a set with `values` (`strong`, `emphasized`, and `light` marked
  deprecated in heading and detail for the 48 deprecated `light-*` records).
- **components/heading.json**: `weight` is `default|heavy` (drops `light`) and `size` drops
  `xxs`; both only had deprecated records.
- **components/detail.json**: the unused `weight` option is removed.
- **relationships/{body,heading,detail,title,code}.json**: hyphen-joined `emphasis` strings
  become arrays; `heavy` moves to `options.weight` on heading. Every `uuid` and `legacyKey`
  is unchanged.
- **relationships/{body,heading}.json**: records with no context get `Text` and `contextRole`
  `label`, which clears the identity collisions.
