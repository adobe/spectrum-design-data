<!-- Copyright 2026 Adobe. All rights reserved. -->

# sdk/plugins/site

Static, server-free component explorer generator (`design-data site`).

* **Audience:** consumer. **Lifecycle:** active. **npm:** not published.
* The page draws with the slim WASM engine (`sdk/wasm-visual`, `design_data_core::visual::solve`): `design-data site --engine <pkg/web>` copies it to `engine/` and writes each size/mode variant to `variants/<component>/<size>-<scheme>-<scale>.json`; `data.json` keeps only the summary. Without `--engine` the command fails unless `--data-only`. Layout features go in Rust, not in `assets/`. `sdk/wasm-visual/browser/` checks the site's engine against `design-data render` in Chrome.
* `index.html` has `__BUILD_ID__` placeholders (import map, `spectrum-controls.js` src); `write_site` replaces them with a content hash of everything the page loads, and `backend.js` appends it as `?v=` to its fetches and the `.wasm`. A new module or fetch must go through the import map or `backend.js`'s `url()` (a redeploy keeps file names, so unversioned URLs go stale).
* There is no JavaScript renderer. The explorer paints the engine's own SVG (`Engine.svg`, returned as `scene.svg` by `backend.js`); all drawing, layout and text measurement is Rust. Golden SVGs for every recipe are checked by `sdk/core/tests/visual_goldens.rs` (per component: `sdk/core/tests/fixtures/components/<name>/goldens/*.svg`, with the recipe's own cases in `golden-cases.json` beside them).
* **Behavior replay:** with the contracts and suites found (`--behaviors-path`, `--suites-path`; default as `behavior test`), `write_site` also writes `behavior/<component>.json` (`src/behavior.rs`): for each component with a recipe and a contract, the vectors with the trace from core's `run_dir_traced` and the suite's `expect`, plus `stateNames` read from the facets registry. `--key-platform web` adds that platform's key vectors; without it only intent vectors (iOS). The page reads them in `assets/behavior-replay.js` (pure helpers) and the Behavior section of `index.html`. There is no runner in JS or in `wasm-visual`: never judge a vector there.
* Text measurement reads `sdk/core/src/text-metrics/source-sans-3.json` (Source Sans 3, SIL OFL; license beside it). Rust (`text_metrics.rs`) reads it, and the site ships it as `text-metrics.json` (or the `--text-metrics` file it was built with) and `backend.js` sends it as `request.textMetrics`. Changing the table changes every visual golden and every recipe snapshot (`sdk/core/tests/fixtures/components/*/snapshots.json`): regenerate with `VISUAL_PARITY_UPDATE=1 cargo test -p design-data-core --test visual_goldens` and `UPDATE_RECIPE_SNAPSHOTS=1 cargo test -p design-data-core --test recipe_snapshots`. Never commit a table derived from Adobe Clean.
* `assets/constraints.js` mirrors `sdk/core/src/constraints.rs`; `sdk/core/tests/constraint_cases.rs` and `sdk/wasm/test/constraints-parity.test.js` run the same `sdk/core/tests/fixtures/option-constraint-cases.json`.
* Repository-wide rules are in [the root AGENTS.md](../../../AGENTS.md). The [repository index](../../../docs/repo-index.md) lists every project.

## Commands

```bash
moon run sdk:build
moon run sdk:test
moon run sdk:lint
```
