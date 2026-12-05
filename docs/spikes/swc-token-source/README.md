<!-- Copyright 2026 Adobe. All rights reserved. -->

# Spike: SWC gen2 tokens from design-data

Proof of concept. Not a product, not wired into any build.

* `generate.mjs` emits a `tokens.css` (`--swc-*`) from the `web-components` platform manifest, using
  `design-data dump-legacy-keys`, `design-data query --platform web-components --format json` and the
  relationship files. Aliases to shipped names stay `var()`, color sets become `light-dark()`, scale sets
  become `var(--swc-theme--sizeM, …) var(--swc-theme--sizeL, …)`, as in SWC's `swc-tokens` loader.
  Deprecated relationships are not emitted (221 names SWC still ships).
* `compare.mjs <swc tokens.css> <generated>` diffs token by token: equal, alias-only, notation-only, different.
* `harness/` builds the gen2 badge and button twice (legacy `swc-tokens`, then every `token()` call and
  `tokens.css` from the generated file), renders 426 cases in Chromium and compares computed styles and pixels.

## Reproduce

```sh
export DESIGN_DATA_CLI=<path to a design-data binary built from this branch>
node docs/spikes/swc-token-source/generate.mjs --out /tmp/gen.css
node docs/spikes/swc-token-source/compare.mjs <swc>/gen2/packages/swc/stylesheets/tokens.css /tmp/gen.css

# scratch copy of the SWC repo (never build inside the original)
cp -R <swc>/gen2 <copy>/ && cp <swc>/tsconfig.base.json <copy>/
(cd <copy> && npm init -y >/dev/null && npm i --legacy-peer-deps @adobe/spectrum-tokens@15.6.0 autoprefixer glob \
  lit postcss postcss-preset-env vite vite-plugin-lit-css playwright-core pixelmatch@7 pngjs@7)
SWC_COPY=<copy> GEN_CSS=/tmp/gen.css REPORT_DIR=<out> docs/spikes/swc-token-source/harness/run.sh
```

The harness needs a Chromium that `playwright-core` can launch.
