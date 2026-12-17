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
node tools/platform-usage/drift.mjs [--format json]                  # are the committed usage.json files stale? exit 0 current, 2 behind
node tools/platform-usage/adoption.mjs [--check|--dry-run|--list]    # public GitHub code-search adoption counts -> platforms/metrics/adoption.json (uses the gh login; read-only GETs; exit 2 changed)
```

Drift schedule (MacBook, daily): `git fetch --tags` in each clone, then `drift.mjs --require-all --format json` (`--require-all`: a skipped clone exits 2). Exit 2: run `usage-extract.mjs --only <id>` for the platforms the table lists; run the AI structure check only when the extractor reports a changed `structureHash`. Mobile clones are read locally only; a missing clone prints `skipped: no local clone` and does not count toward the exit code.

Drift exit codes: `0` every platform that ran is current, `2` any `newer-release`, `stale-by-age` or `no-usage-file`, `1` usage or config (bad flag, unknown platform, missing clone with `--only`, mobile with `--remote`, none could run), `4` malformed stamp or a tag that is not a version. A platform skipped for a missing clone does not count. An unchanged release is never flagged by age; age matters only for the weekly `next` snapshot (14 days) or a clone with no tags. Pre-release tags are ignored by drift while a stable tag exists (the extractor's `latestTag` still counts them; harmless). `usage.next.json` is not committed, so the `next` age rule is local-only (silent in CI and clean checkouts).

The Figma extractor writes `platforms/figma/<id>.figma.json` and `<id>.snapshot.json` (reduced raw form for `design-data figma diff --snapshot`). Keep the snapshot to the fields the diff loader reads (`reduce` in `lib/figma.mjs`); a new field the diff starts to read needs a `reduce` change and a test. Never call a non-GET endpoint: the token has write scope.

The report's Figma section (`lib/figma-report.mjs`) runs the committed snapshots through the CLI with the per-file flags in `DIFF_FLAGS`; the AVA tests pin its numbers against the real CLI when one is found (`DESIGN_DATA_CLI`, or `sdk/target/{release,debug}`) and skip that test otherwise. A change to the flags, the counters or the history `figma` fields needs the schema (`platforms/metrics/history.schema.json`), `lib/history.mjs`, the site view (`docs/site/app/scenes/platforms/AlignmentView.tsx`), and the golden files updated together. The site reads the committed `platforms/metrics/history.jsonl`; it is report only, and nothing gates on it.
