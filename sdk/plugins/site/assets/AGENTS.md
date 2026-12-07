<!-- Copyright 2026 Adobe. All rights reserved. -->

# sdk/plugins/site/assets

Browser assets (HTML, backend, drawing helpers) embedded by the site generator.

* **Audience:** consumer. **Lifecycle:** active. **npm:** not published.
* `backend.js` loads `engine/` (the slim WASM, copied by `design-data site --engine`) and one `variants/` file per size and mode, and calls `engine.scene`; it keeps no layout code.
* There is no JavaScript renderer. `index.html` places `scene.svg` (the engine's `Engine.svg`, with `data-part` and `data-tokens` on each part) and reads scene nodes only for anatomy callouts and the token table; a test (`sdk/wasm-visual/test/explorer-no-painter.test.mjs`) fails if a JS painter returns. All drawing, layout and text measurement is Rust. Golden SVGs for every recipe are checked by `sdk/core/tests/visual_goldens.rs` (per component: `sdk/core/tests/fixtures/components/<name>/goldens/*.svg`, with the recipe's own cases in `golden-cases.json` beside them).
* Text measurement reads `sdk/core/src/text-metrics/source-sans-3.json` (Source Sans 3, SIL OFL; license beside it). Rust (`text_metrics.rs`) reads it, and the site ships it as `text-metrics.json` (or the `--text-metrics` file it was built with) and `backend.js` sends it as `request.textMetrics`. Changing the table changes every visual golden and every recipe snapshot (`sdk/core/tests/fixtures/components/*/snapshots.json`): regenerate with `VISUAL_PARITY_UPDATE=1 cargo test -p design-data-core --test visual_goldens` and `UPDATE_RECIPE_SNAPSHOTS=1 cargo test -p design-data-core --test recipe_snapshots`. Never commit a table derived from Adobe Clean.
* `behavior-replay.js` and `behavior-play.js` are the pure helpers of the explorer's Behavior tab. The tab runs the real behavior runner in the browser (`sdk/wasm-behavior`, loaded from `../behavior-engine/` when the tab opens, copied there by `docs/hub-prototype/build.mjs`); the page turns DOM events into Session steps and draws snapshots, and never evaluates a transition, guard or key binding itself. For every collection component with a contract and a recipe (about fifteen; verified in the browser: radio-group, tabs, accordion, side-navigation, segmented-control) it also maps each snapshot's items to a render request (`collectionPlan`, `collectionRequest`): fills of the item component when the component's collection slot has a part, the slot's `items` option when it names one. Each item's own `state` (`down`, `keyboard-focus` or `hover`, from its facets and only a value the component allows) is sent, so the drawing shows the ring and the hover or press fill; the text alternative names the focused item too. The state diagram is the prebuilt `behavior/<component>.graph.svg` (the CLI's `behavior graph` SVG, written by the site build; the runner draws no graph) with highlight classes added, and `behavior/<component>.graph.json` pairs nodes and edges with it.
* `assets/constraints.js` mirrors `sdk/core/src/constraints.rs`; `sdk/core/tests/constraint_cases.rs` and `sdk/wasm/test/constraints-parity.test.js` run the same `sdk/core/tests/fixtures/option-constraint-cases.json`.
* `spectrum-controls.js` is a generated bundle of the Spectrum Web Components behind the control panel (`sp-theme`, `sp-picker`, `sp-switch`). Do not edit it; change `../controls/entry.js` (or `package.json`, then `UPDATE_LOCK=1 sh ../controls/build.sh` to refresh `pnpm-lock.yaml`) and run `../controls/build.sh`. The build also writes `THIRD-PARTY-NOTICES.txt` and keeps license banners at the end of the bundle; the site ships both.
* Repository-wide rules are in [the root AGENTS.md](../../../../AGENTS.md). The [repository index](../../../../docs/repo-index.md) lists every project.

## Commands

```bash
moon run sdk-wasm:test
```
