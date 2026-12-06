<!-- Copyright 2026 Adobe. All rights reserved. -->

# tools/platform-usage

Deterministic report of how much of the foundation each platform manifest ships. No AI. The report needs no network; `usage-extract.mjs` reads local implementation checkouts read only.

* **Audience:** maintainer. **Lifecycle:** active. **npm:** not published.
* Repository-wide rules are in [the root AGENTS.md](../../AGENTS.md). The [repository index](../../docs/repo-index.md) lists every project.

## Commands

```bash
moon run platform-usage:test
node tools/platform-usage/report.mjs --cli <design-data binary>
node tools/platform-usage/usage-extract.mjs --check
```
