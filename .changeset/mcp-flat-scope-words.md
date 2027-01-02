---
"@adobe/design-data-mcp": patch
"@adobe/design-data-skill": patch
---

Keep the words that say what a token is for in the component token and token usage answers.

- **design-data-component-tokens, design-data-token-usage**: `when` includes the `object`,
  `position`, `structure` and `qualifier` fields that sit directly in a relationship's `scope`. They
  were dropped, so bar-panel listed two Gripper colors with nothing to tell them apart.
- **`view: "states"`**: a row keeps `property` whenever another row has the same context and part.
  Rows such as button's border width had neither `property` nor `attribute`.
- **`view: "states"`**: these descriptive fields no longer count as pinned options when a default is
  picked, which changes the default shown for one card row and two color-handle rows.
- **design-data-skill**: the bindings snapshot is regenerated with the rows above.
