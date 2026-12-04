---
"@adobe/spectrum-design-data": patch
---

Spec sheets read `object`, `qualifier`, `structure` and `position` from the flat scope fields.

- A record that keeps these keys in `scope` instead of `scope.options` shows the same row
  conditions, so moving them leaves every sheet unchanged.
- Key order inside a row's conditions follows the record, so it can differ for moved records.
