<!-- Copyright 2026 Adobe. All rights reserved. -->

# site

Standalone React and Vite application for the Spectrum Design Data production site.

* **Audience:** consumer. **Lifecycle:** active. **npm:** not published.
* Repository-wide rules are in [the root AGENTS.md](../../AGENTS.md). The [repository index](../../docs/repo-index.md) lists every project.

## Commands

```bash
moon run site:dev-app
moon run site:lint-app
moon run site:test
moon run site:build
moon run site:verify-output
```

`site:build` writes to the repository-level `site/` directory and does not clear it. Deployment cleans that directory once before building the site and sibling applications.

`src/pages/**/*.md`, `src/articles/*.md`, and `src/assets/images/*.svg` are source inputs for the Markdown generator. Do not remove them when changing the site renderer.

The full `site:test` suite uses generated indexes and renderer WASM; `site:test-data` is the pure Node builder-test target.
