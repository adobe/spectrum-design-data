---
"@adobe/design-data-spec": minor
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": patch
---

Add behavior contracts for Alert banner and In-line alert, and a shared `feedback` pattern.

- `feedback` pattern: `variant` read as the `politeness` (`assertive` for `negative`, else `polite`)
  and `liveRole` (`alert` for `negative`, else `status`) facets, both registered.
- Both contracts expose them on `container` as `aria-live` and `role`; `status` and `alert` stay
  custom roles (not added to the canonical vocabulary).
- Alert banner: a `dismissible` facet from `isDismissible` and a `dismiss` transition that emits
  `dismiss` only while dismissible. In-line alert has no dismiss.
- One conformance suite per contract (18 vectors). Toast is not included.
