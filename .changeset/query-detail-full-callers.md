---
"@adobe/design-data-agent-mcp": patch
---

Ask the CLI for `--detail full` when resolving the cascade. `design-data query` now defaults to a
compact, limited output, so the full token list needs the flag. If an older CLI rejects the flag,
the cascade bootstrap retries the plain query.
