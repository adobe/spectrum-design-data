# Spectrum Design Data Site

The production documentation site is a standalone React and Vite application. It uses Spectrum Web Components Gen 2 and serves canonical paths under `/spectrum-design-data/`.

## Data sources

`packages/design-data/` and `packages/design-data-spec/` are the canonical sources for tokens, components, registry terms, schemas, and rules. `site:build-data` creates the indexes consumed by the app. `tools/markdown-generator` creates the committed Markdown pages under `docs/markdown/`; the site publishes those files under `/md/`.

## Local development

Use Node.js 22.22.0, pnpm 10.17.1, and the repository's Rust 1.88.0 toolchain with the `wasm32-unknown-unknown` target. Install dependencies from the repository root with `pnpm install`, then run:

```bash
moon run site:dev-app
moon run site:lint-app
moon run site:test
```

The development server uses the production base path. To build and verify the production output:

```bash
moon run markdown-generator:generate
moon run site:build
moon run site:verify-data
moon run site:verify-output
moon run site:drive
```

`site:build` writes the standalone app and static contracts to the repository's `site/` directory, clearing only the subdirectories owned by `docs/site` (`assets`, `schemas`, `md`, `visual-variants`) so sibling applications remain intact. See [MAINTAINABILITY.md](MAINTAINABILITY.md) for site configuration, data contracts, bundle budgets, and the SWC upgrade checklist.

The full `site:test` suite consumes generated site indexes and the renderer WASM package, so CI runs it in Rust integration. `site:test-data` covers the pure Node data-builder tests.

## Static output

Vite runs with `publicDir: false`. `scripts/copy-static-contracts.mjs` copies only the files required by GitHub Pages and consumers: the 404 fallback, logos, schemas, search indexes, `llms.txt`, sitemap, and Markdown twins. `scripts/verify-site-output.mjs` checks those contracts, every curated route shell, schema `$id`, visual variant, and retired Protopack reference before deployment.

Unlisted token and registry detail paths use `public/404.html` to pass the requested path to the app shell. Curated pages are emitted as static route shells so direct links return HTTP 200.

## Preview and deployment

Pull requests that change the site or its data sources build a downloadable `site-preview-<pr>` artifact.

To preview a local `site/` build under `/spectrum-design-data/` with the GitHub Pages `404.html` fallback:

```bash
moon run site:preview
```

To preview a PR artifact from the **Site preview** workflow:

```bash
gh run download <run-id> --name site-preview-<pr> --dir ./site-preview
node docs/site/scripts/preview-site.mjs --dir ./site-preview
```

Then open `http://localhost:8765/spectrum-design-data/`. Pass `--port <port>` or `--host <host>` to customize the listener.

Production deployment is handled by `.github/workflows/deploy-docs.yml`; merging that workflow change switches GitHub Pages from the previous site to this app.
