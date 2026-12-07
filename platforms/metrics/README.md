<!-- Copyright 2026 Adobe. All rights reserved. -->

# Platform metrics history

`history.jsonl` holds one JSON line per release snapshot of the platform report (`tools/platform-usage`). The docs-site page "Platform alignment" renders it at build time and never recomputes. Weekly `next` snapshots are CI artifacts and are not committed here.

Append the current snapshot (needs a built `design-data` CLI):

```bash
node tools/platform-usage/report.mjs history --cli path/to/design-data --date YYYY-MM-DD
```

Re-running for the same snapshot key (the `--date` value, else the repo commit) replaces that line. Lines are validated against `history.schema.json`, which allows additional properties so new sections (for example Figma) can be added without a schema break.

Each platform entry records where its shipped figure came from (`shippedSource`: `usage.json` with the repo, ref, sha and date of the extraction, or `manifest` for a platform with no `usage.json`), the names the package defines split by how the foundation carries them (`shippedNames`) and, for the used share, `usedSource`. Lines written before `usage.json` was the source carry none of these fields and measured shipped from the manifest, so their shipped numbers are not comparable with later lines; `shipped.manifestLive` and `shipped.manifestShare` hold the manifest figure next to the new one. A platform with no manifest (Android) has `null` for the manifest-derived counts. The web-components `used` in lines written before `usage.json` was the source (864 records / 47.4% on 2026-12-05) also counted token-to-token references inside `tokens.css` and is not comparable with later lines. Committed lines are never rewritten; a new line is a separate step.

A line may also carry a top-level `figma` object (per Figma file id: file name, version, last-modified date, the match and mismatch counts, `compared` and `share`), the report-only Figma alignment figures. Lines written before it existed have none; the docs page shows n/a for them. Committed lines are never rewritten.

Lines are kept sorted by source date (oldest first); undated lines (keyed by repo commit) sort last, and the page treats the last line in that order as the newest. A write goes through a temp file and a rename. Readers (the docs-site page) use `readHistory` from `tools/platform-usage/lib/validate-history.mjs`, which fails with the file, line and field of the first problem.

Regenerate the current snapshot, for example after the report's logic changes (this replaces the line with the same date):

```bash
node tools/platform-usage/report.mjs history --cli path/to/design-data --date 2026-12-05
```

Concurrent runs: a write takes an exclusive lock file (`history.jsonl.lock`, created with the `wx` flag and removed when the run ends, even on failure). A second run that finds a fresh lock stops with a clear message instead of waiting, so one update can never silently overwrite another; a lock older than 60 seconds is treated as left behind by a crashed run and replaced. A failed write leaves the history byte-identical and no temp file. I chose the lock over a README warning because the cost is a few lines and the failure (a lost snapshot) would be silent.

`--from-report <platform-metrics.json>` (a report written with `--out`) appends from an existing report instead of running the CLI again.

Regenerating the same snapshot always produces a small diff: the iOS value-difference cells are unstable (the report's own check leaves out 168 to 174 names that resolve differently on repeat runs, and the counted names vary between 133 and 140). Regenerate only when the report's numbers have really changed.

Operational notes on the lock:

* The lock file holds a random owner token and only its owner removes it. Taking over a stale lock happens inside a second mutex (`history.jsonl.lock.takeover/`, an exclusively created directory) that re-checks the lock's age before removing anything, so two runs cannot both take a stale lock and a fresh lock is never deleted.
* A run killed with SIGKILL leaves its lock behind and blocks retries until the lock is 60 seconds old; delete `history.jsonl.lock` to retry sooner.
* The lock is held for the whole read, validation and write, so a slow disk lengthens the wait for other runs, which stop instead of queueing.
* The age check compares the lock file's modification time with the local clock, so on a network file system with clock skew between machines a lock can look stale early or late. Run `history` from one machine.
* Shares in the history (`unionShare`, `intersectionShare`, `shipped.share`, `used.share`) are percentages from 0 to 100; `jaccard` is from 0 to 1. Platform keys must match `^[a-z0-9][a-z0-9-]*$`.
* The lock, takeover directory and temp files are git-ignored.

## Adoption counts

`adoption.json` (schema `adoption.schema.json`) holds counts of distinct public GitHub repositories and owners that reference design-data, written by `node tools/platform-usage/adoption.mjs`. It is separate from `history.jsonl` and does not change its schema. Counts only, no repository names; `sources` is an array so another source can be added later. See the "Adoption signals" section of `tools/platform-usage/README.md` for the queries, limits and what it does not measure.
