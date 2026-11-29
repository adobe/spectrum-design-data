---
"@adobe/design-data-spec": minor
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": patch
---

Add the Toast behavior contract (extends `feedback`) and its conformance suite.

- Toast options `isOpen` and `timeout` (ms, default 5000, adapter-owned: not compared).
- Every variant is `polite` and `status`; `dismiss` and `timeout` close an open toast and emit
  `change`, and `timeout` closes only when `isAutoDismissible` is true.
- New registered facet `autoDismissible`. Pause on hover/focus and action dismissal: adapter.
