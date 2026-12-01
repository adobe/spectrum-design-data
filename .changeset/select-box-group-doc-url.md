---
"@adobe/spectrum-design-data": patch
---

Give `select-box-group` its own `documentationUrl` (`page/select-box-group/`).

It shared `select-box`'s URL, so two component slugs collided. That broke
`component-schemas:test` and the Deploy Docs build.
