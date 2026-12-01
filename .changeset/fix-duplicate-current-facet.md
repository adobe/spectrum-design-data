---
"@adobe/spectrum-design-data": patch
"@adobe/design-data-wasm": patch
---

Fix the facets registry listing `current` twice, which failed `validate-registry`.

One `current` entry now covers both uses: side-navigation derives it from `isSelected` and
breadcrumbs from `isCurrent`, whichever the component declares. No behavior contract,
render or spec sheet changes.
