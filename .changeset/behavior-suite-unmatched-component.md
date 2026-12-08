---
"@adobe/design-data-spec": patch
"@adobe/spectrum-design-data": patch
"@adobe/design-data-wasm": patch
---

A role-suite vector whose `component` names no contract now fails the suite.

- The runner reports a `(suite)` failure naming the suite file and the component, instead of
  skipping the vector, so a typo in a component name no longer passes silently.
- A `component` that names a contract the suite's role does not reach fails the same way (not
  checked when the run is limited to one component).
- No existing vector changes; every trace is unchanged.
