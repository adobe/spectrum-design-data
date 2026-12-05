---
"@adobe/spectrum-design-data": patch
---

Deprecate three table container `color` relationship records that held a designer note, not a color.

- **relationships/table.json**: the three records with the context "Note: change applies to both desktop and mobile." gain `lifecycle.deprecatedIn`.
