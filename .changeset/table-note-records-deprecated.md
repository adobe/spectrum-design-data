---
"@adobe/spectrum-design-data": patch
---

Deprecate three table container `color` records that held a designer note, not a color.

- **relationships/table.json**: the three "Note: change applies to both desktop
  and mobile." records gain `lifecycle.deprecatedIn`.
