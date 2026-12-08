<!-- Copyright 2026 Adobe. All rights reserved. -->

# **[**@adobe/design-data-behavior**](https://github.com/adobe/design-data-behavior)**

WebAssembly build of the behavior runner, for the hub's live playground.

* **Audience:** maintainer. **Lifecycle:** incubating. **npm:** private. No changeset.
* Repository-wide rules are in [the root AGENTS.md](../../AGENTS.md). The [repository index](../../docs/repo-index.md) lists every project.
* No runner logic lives here: `src/lib.rs` calls `design_data_core::behavior::{Model, Session}` and only parses JSON in and serializes JSON out. Never reimplement a step, a key binding or a guard in JS or in the glue.
* **Lazy import only.** A page loads this module (`import()`) when the playground opens. It is never imported by a `@adobe/design-data-visual` consumer, and `sdk/wasm-visual` never depends on it or on its size budget.
* No state graph here: `explore` and the graph SVG sit behind core's `behavior-graph` feature, which this crate leaves off. The site build (`sdk/plugins/site/src/behavior.rs`) writes `behavior/<component>.graph.json` and `.graph.svg`; the playground fetches them.
* The module embeds no behavior data. The page passes a contract, the patterns it extends and the platform key bindings as JSON (the site already writes them), so a data change needs no rebuild.
* It embeds only the registries the runner reads (`RegistryData::for_behavior`: facets, environment, capabilities). Do not call `RegistryData::embedded()` here: it links every registry's JSON text (170 KB raw, 36 KB gzip more).
* The size cap in `test/budget.test.mjs` is its own. Raise it only with the commit that grows the runner, and say what grew.

## Commands

```bash
moon run sdk-wasm-behavior:build
moon run sdk-wasm-behavior:test
```
