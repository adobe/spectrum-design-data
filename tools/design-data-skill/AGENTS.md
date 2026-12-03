<!-- Copyright 2026 Adobe. All rights reserved. -->

# [**@adobe/design-data-skill**](https://github.com/adobe/design-data-skill)

Read-only Spectrum lookup plugin (skill + pinned MCP server config). Update `.mcp.json` only through `moon run design-data-skill:sync-pin`; tests keep the pin, manifest, and tool names consistent.

* **Audience:** consumer. **Lifecycle:** active. **npm:** published.
* Repository-wide rules are in [the root AGENTS.md](../../AGENTS.md). The [repository index](../../docs/repo-index.md) lists every project.
* `llms.txt` in this directory is generated; edit `README.md` or `.ai/inventory.json` and run `pnpm ai:sync`.
* `skills/design-data/references/` is a generated snapshot of the Spectrum data (do not edit). It is regenerated at release time: the Version Packages PR runs `design-data-skill:snapshot` (before `version`) and the release workflow runs `snapshot-check` before publishing. Ordinary PRs do not regenerate it, so main can lag unreleased data by up to one release. Regenerate by hand with `moon run design-data-skill:snapshot`.
* This package is published: user-visible changes need a changeset.

## Commands

```bash
moon run design-data-skill:test
pnpm --filter @adobe/design-data-skill test
```
