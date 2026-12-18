<!-- Copyright 2026 Adobe. All rights reserved. -->

# Site Maintenance Guide

Operational guardrails and upgrade checklists for the standalone site in `docs/site/`.

## Single source of truth

* **Site identity and budgets:** `scripts/site-config.mjs` (typed via `scripts/site-config.d.mts`) owns the canonical origin, base path (`/spectrum-design-data/`), `localStorage` scope (`sdd:site:*`), visual variant directory (`visual-variants/`), owned output subdirectories, `llms.txt` route catalog, and default-route JS gzip budgets.
* **Static contracts:** `scripts/static-contracts.mjs` owns directory traversal, XML escaping, schema `$id` destination resolution, unlisted token/registry fallback route matching, `llms.txt` generation, and default-route JS gzip measurement. Both `copy-static-contracts.mjs` and `verify-site-output.mjs` call the same helpers.
* **Safe incremental builds:** `vite.config.ts` (`siteContractPlugin`) clears only `OWNED_OUTPUT_SUBDIRS` (`assets`, `schemas`, `md`, `visual-variants`) before each production build. Sibling app outputs (`site/r`, `site/visualizer`, `site/s2-visualizer`, `site/viewer`) are preserved.

## Data boundary and ratchets

* **Generated payload contract:** `scripts/data-contract.mjs` validates all 14 generated JSON payloads against the shapes declared in `app/types.ts`. `moon run site:verify-data` runs in CI (`rustIntegration`).
* **Unresolved relationship `$ref` ratchet:** `scripts/unresolved-refs-baseline.json` lists the known relationship `$ref` UUIDs that have no legacy token name. `site:build-data` fails if a new unresolved `$ref` appears and reports when baselined entries are resolved upstream.
* **Dynamic corpus tests:** `test/data.test.mjs` and `scripts/drive-site/shell.mjs` read live rule and schema counts from `packages/design-data-spec/` and `generated/spec.json` rather than pinning static totals.

## `@adobe/spectrum-wc@2.0.0-beta.7` upgrade checklist

Four workarounds are tied to the current SWC beta pin. When upgrading to `@adobe/spectrum-wc` 2.0 GA, re-test and remove each one that is no longer needed:

1. **Button pill padding overrides** in `app/base.css` (`--swc-button-edge-to-text`, `--swc-button-edge-to-visual`).
2. **Lightning CSS error recovery** in `vite.config.ts` (`css.lightningcss.errorRecovery: true`), kept for a malformed `@property --swc-prompt-field-brand-color` block in beta.7.
3. **On-demand popover registration** in `app/swc-popover.ts` — verify bundle impact against `MAIN_ENTRY_GZIP_BUDGET_BYTES` and `EAGER_DEFAULT_JS_GZIP_BUDGET_BYTES` in `scripts/site-config.mjs` via `moon run site:verify-output`.
4. **Tabs indicator re-measurement** in `app/scenes/components/InspectorTabs.tsx` (`updateSelectionIndicator()` on `sections` updates), kept because `TabsBase`'s `ResizeObserver` watches only `<swc-tabs>` and misses light-DOM tab width changes when counts load asynchronously.

## Content ownership and caching

* **Content sources:** see `docs/site/src/README.md` for the split between live React app inputs (`src/pages/ai.md`, `src/articles/*.md`, `src/assets/images/*.svg`) and the `src/pages/` stubs copied by `tools/markdown-generator`.
* **Moon caching:** `site:lint-app` and `site:test` are cached against `@globs(app)`, `@globs(siteData)`, `generated/**/*.json`, and the built WASM outputs. `site:build-data` stays uncached so `generated/provenance.json` always reflects `HEAD`.

## Local preview and browser verification

* `moon run site:preview` serves `<repo>/site` (or `--dir <path>` for a downloaded `site-preview-<pr>` artifact) under `/spectrum-design-data/` with the GitHub Pages `404.html` fallback.
* `moon run site:drive` (or `node docs/site/scripts/drive-site.mjs`) boots `createPreviewServer` against `<repo>/site` on an ephemeral port and runs all seven Playwright scenarios. Pass `--dev` to drive Vite's dev server or `--url <url>` for an existing server.
* `.github/workflows/site-preview.yml` runs `site:verify-data`, `site:verify-output`, and `drive-site.mjs` in Chromium, uploads `site-preview-<pr>`, and prints the copy-paste local preview command in the job summary.
