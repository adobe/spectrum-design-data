---
"@adobe/design-data": patch
"@adobe/design-data-wasm": patch
"@adobe/design-data-mcp": patch
"@adobe/design-data-agent-mcp": patch
"@adobe/spectrum-design-data-mcp": patch
"@adobe/design-data-skill": patch
---

Document which surface to use: the native `design-data` CLI for local work, authoring and writes,
`@adobe/design-data-wasm` for web experiences and in-process reads.

Each README, `llms.txt` and the design-data skill now carries a generated "Which surface to use"
table of capabilities (validate, diff, apply, promote/demote/move, resolve-values, render, doctor)
with the first release that has each. `@adobe/design-data` also ships the machine-readable
`capabilities.json`.
