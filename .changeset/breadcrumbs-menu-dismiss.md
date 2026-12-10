---
"@adobe/spectrum-design-data": patch
---

Add a `menu.dismiss` transition to the breadcrumbs behavior contract. Escape inside the
composed truncated menu now closes the breadcrumbs (`isOpen` becomes false), matching the
coach-mark contract. Two conformance vectors cover the open and closed cases.
