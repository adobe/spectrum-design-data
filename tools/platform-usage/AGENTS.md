<!-- Copyright 2026 Adobe. All rights reserved. -->

# tools/platform-usage

Deterministic report of how much of the foundation each platform ships (names from `platforms/<id>/usage.json`, manifest figures beside them). No AI in any data path. The report script uses no network and reads the committed `usage.json` files, never an implementation checkout; the Figma extractor makes GET-only requests (see the README); `usage-extract.mjs` reads local implementation checkouts read only (iOS and Android: local checkouts only, no network, no credentials, no remote URLs in any file).

- **Audience:** maintainer. **Lifecycle:** active. **npm:** not published.
- Repository-wide rules are in [the root AGENTS.md](../../AGENTS.md). The [repository index](../../docs/repo-index.md) lists every project.

## Commands

```bash
moon run platform-usage:test
node tools/platform-usage/report.mjs --cli <design-data binary>
node tools/platform-usage/usage-extract.mjs --check                 # local checkouts under ~/Spectrum
node tools/platform-usage/usage-extract.mjs --remote --check         # tags from GitHub, no checkout needed
node tools/platform-usage/include-names.mjs --cli <design-data binary>   # platforms/web-components/include-names.json from usage.json (--check: exit 2 when stale)
```
