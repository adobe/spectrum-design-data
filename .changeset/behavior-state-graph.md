---
"@adobe/design-data-spec": minor
"@adobe/design-data-wasm": patch
---

Generate a state diagram for every behavior contract by running it (hd0g.34.4).

- **sdk/core/src/behavior/session.rs**: `Model` and `Session` (`new`, `step`, `snapshot`),
  a public stepping API over the runner's own `Run` and `Group`. A test replays every
  conformance vector through it and compares each snapshot with the traced run.
- **sdk/core/src/behavior/explore.rs, graph_svg.rs**: `explore` finds the contract's state
  graph by bounded breadth-first search (state and depth caps, `truncated` flag) and draws
  it as a layered SVG. Interaction flags are a separate layer, numeric options are
  bucketed, collections use 3 items.
- **sdk/cli**: `design-data behavior graph <component> [--format json|svg]`.
- **sdk/plugins/spec-sheet**: the "States, interactions and responsive behavior" block shows
  the diagram, a table of the same edges and the notes for components with a contract.
  The placeholder stays for the rest.
- **component-spec-sheet.schema.json**: new `diagram` block kind (`svg`, `truncated`).
- **docs/hub-prototype, tools/figma-spec-plugin**: the hub draws the diagram block and the
  Figma renderer skips it.
