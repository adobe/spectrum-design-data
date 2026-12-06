<!-- Copyright 2026 Adobe. All rights reserved. -->

# tools/platform-usage

Deterministic report of how much of the foundation each platform ships (names from `platforms/<id>/usage.json`, manifest figures beside them). No AI in any data path. The report script uses no network and reads the committed `usage.json` files, never an implementation checkout; the Figma extractor makes GET-only requests (see the README); `usage-extract.mjs` reads local implementation checkouts read only (iOS and Android: local checkouts only, no network, no credentials, no remote URLs in any file).

* **Audience:** maintainer. **Lifecycle:** active. **npm:** not published.
* Repository-wide rules are in [the root AGENTS.md](../../AGENTS.md). The [repository index](../../docs/repo-index.md) lists every project.

## Commands

```bash
moon run platform-usage:test
node tools/platform-usage/report.mjs --cli <design-data binary>
node tools/platform-usage/usage-extract.mjs --check                 # local checkouts under ~/Spectrum
node tools/platform-usage/usage-extract.mjs --remote --check         # tags from GitHub, no checkout needed
node tools/platform-usage/include-names.mjs --cli <design-data binary>   # platforms/web-components/include-names.json from usage.json (--check: exit 2 when stale)
```

The Figma extractor writes `platforms/figma/<id>.figma.json` and `<id>.snapshot.json` (reduced raw form for `design-data figma diff --snapshot`). Keep the snapshot to the fields the diff loader reads (`reduce` in `lib/figma.mjs`); a new field the diff starts to read needs a `reduce` change and a test. Never call a non-GET endpoint: the token has write scope.

The report's Figma section (`lib/figma-report.mjs`) runs the committed snapshots through the CLI with the per-file flags in `DIFF_FLAGS`; the AVA tests pin its numbers against the real CLI when one is found (`DESIGN_DATA_CLI`, or `sdk/target/{release,debug}`) and skip that test otherwise. A change to the flags, the counters or the history `figma` fields needs the schema (`platforms/metrics/history.schema.json`), `lib/history.mjs`, the docs page (`docs/site/config/platform-alignment.js`) and the golden files updated together. It is report only: nothing gates on it.
