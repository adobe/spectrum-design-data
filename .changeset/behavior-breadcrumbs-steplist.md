---
"@adobe/design-data-spec": minor
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": patch
---

Add behavior contracts for Breadcrumbs and Steplist (arrow navigation, decision A769).

- Both: a `collection` of inline link items with roving traversal (no wrap, Home and End reach the
  first and last enabled item). The adapter binds the keys; no new bindings or roles.
- Breadcrumbs: facet `current` (from `isCurrent`) exposes `aria-current` `page` on the current item.
  The truncated menu, separators and orientation keys are left out.
- Steplist: facet `stepState` (completed, current, incomplete) exposes `aria-current` `step` on the
  current step. Incomplete steps are skipped by traversal and do not activate (decision A911);
  completed and current steps are reachable.
- Registry: facets `current` and `stepState`.
