---
"@adobe/design-data-wasm": patch
"@adobe/design-data-mcp": patch
---

`resolveReference` no longer scans every token per call. The dataset builds its legacy-name index once and reuses it.
