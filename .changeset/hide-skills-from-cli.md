---
"@adobe/design-data-agent-mcp": patch
"@adobe/s2-docs-mcp": patch
---

Hide the `design-data-agent` and `s2-docs` skills from `npx skills add adobe/spectrum-design-data`.

- **tools/design-data-agent-mcp/skills/design-data/SKILL.md**: add `metadata.internal: true`.
- **tools/s2-docs-mcp/skills/s2-docs/SKILL.md**: add `metadata.internal: true`.
