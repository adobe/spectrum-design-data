---
"@adobe/design-data-skill": minor
---

The `design-data` skill answers offline from its bundled Spectrum snapshot, no MCP setup needed.

- **skills/design-data/scripts/lookup.mjs**: new script (Node builtins only, no network, Node
  20.12 or newer): `primer`, `token`, `component`, `component search`, `bindings`, `guideline`.
  It mirrors the `design-data-*` MCP tools as far as the snapshot allows.
- **skills/design-data/SKILL.md**: Setup points at the bundled data and `lookup.mjs`; new Offline
  lookup section; a table of what still needs the MCP server (render, suggest, refinements,
  token usage, full bindings, guideline pages).
- **README.md**: the offline route after `npx skills add adobe/spectrum-design-data`, and the
  Node requirements (`skills` CLI 22.20 or newer, `lookup.mjs` 20.12 or newer).
- **test/lookup.test.js**: shape tests for every command and parity tests against the MCP
  handlers.
