---
"@adobe/spectrum-design-data": patch
---

Spec sheets read relationship endpoints from `scope.between`.

- A record that keeps `from` and `to` in `scope.between` now shows them as row
  conditions, like records that keep them in `scope.options`.
- 55 of 92 component sheets change: rows that were folded into one empty-condition
  row now appear separately, for example action-button, text-field, picker,
  combo-box, badge, menu and tabs.
