<!-- Copyright 2026 Adobe. All rights reserved. -->

# Content sources in `docs/site/src/`

This directory holds Markdown and SVG inputs consumed by two systems:

* **Live standalone site (`docs/site/app/` and `docs/site/scripts/site-docs.mjs`):**
  * `src/pages/ai.md` — rendered directly on the AI setup page.
  * `src/articles/*.md` — compiled into `generated/guides.json` for `/articles/`.
  * `src/assets/images/*.svg` — bundled into article illustrations.
* **Markdown generator (`tools/markdown-generator/src/pages.js`):**
  * `src/pages/**/*.md` (including the top-level stubs `404.md`, `index.md`, `articles/index.md`, `components/index.md`, `registry/index.md`, and `tokens/index.md`) — copied into `docs/markdown/pages/` for chatbot and offline Markdown indexing.

Do not delete the `src/pages/` stubs until `tools/markdown-generator` no longer reads them.
