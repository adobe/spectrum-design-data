---
"@adobe/design-data-skill": minor
---

Ship an embedded Spectrum snapshot in the design-data skill so `npx skills add` installs data.

- **references/**: generated primer, tokens TSV, components, bindings and guideline index.
- **scripts/build-snapshot.mjs**: builds it through the MCP tool handlers, deterministically.
- **moon.yml**: `snapshot` runs before `version`, so the Version Packages PR regenerates it.
