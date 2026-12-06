<!-- Copyright 2026 Adobe. All rights reserved. -->

# tools/platform-usage

Deterministic report of how much of the foundation each platform manifest ships. The report script uses no network and no AI; the Figma extractor makes GET-only requests (see the README).

* **Audience:** maintainer. **Lifecycle:** active. **npm:** not published.
* Repository-wide rules are in [the root AGENTS.md](../../AGENTS.md). The [repository index](../../docs/repo-index.md) lists every project.

## Commands

```bash
moon run platform-usage:test
node tools/platform-usage/report.mjs --cli <design-data binary>
```
