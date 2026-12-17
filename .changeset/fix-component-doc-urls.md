---
"@adobe/design-data-wasm": patch
"@adobe/spectrum-component-api-schemas": patch
"@adobe/spectrum-design-data": patch
"@adobe/design-data-skill": patch
---

Use current Spectrum links and keep component-name slugs stable.

- **packages/design-data/components/**: replace retired links and omit links without public docs.
- **packages/component-schemas/**: derive slugs from component names, not documentation URLs.
- **tools/design-data-skill/skills/design-data/references/**: refresh the offline component
  snapshot.
