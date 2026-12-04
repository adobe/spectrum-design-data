---
"@adobe/spectrum-design-data": patch
---

Part-word keys on menu and stack-item move from `scope.options` to the flat scope fields.

- `object` and `qualifier` now sit beside `part` and `property` on the live records of
  both components.
- Card keeps its `qualifier` values in `scope.options` for now: its default and
  hero-image qualifiers are not registry terms, so the flat field would add warnings.
- Token resolution, rendered output, legacy output and spec sheet content are unchanged.
- Deprecated records are left as they are.
