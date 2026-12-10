---
"@adobe/spectrum-design-data": patch
---

Align the popover trigger `controls` relation and model read-only in the field contracts.

* date-picker, contextual-help and breadcrumbs now declare the trigger `controls`
  popover (or menu) relation while open, the form picker and combo-box already use.
* date-picker adds `isReadOnly`: a read-only date picker does not open, and its
  segments ignore `clear`.
* date-field and time-field segments ignore `clear` while `isReadOnly`.
* Seven conformance vectors cover the new behavior. Text-field is unchanged: its
  component data declares no `isReadOnly` option.
