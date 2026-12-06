<!-- Copyright 2026 Adobe. All rights reserved. -->

# Platform metrics history

`history.jsonl` holds one JSON line per release snapshot of the platform report (`tools/platform-usage`). The docs-site page "Platform alignment" renders it at build time and never recomputes. Weekly `next` snapshots are CI artifacts and are not committed here.

Append the current snapshot (needs a built `design-data` CLI):

```bash
node tools/platform-usage/report.mjs history --cli path/to/design-data --date YYYY-MM-DD
```

Re-running for the same snapshot key (the `--date` value, else the repo commit) replaces that line. Lines are validated against `history.schema.json`, which allows additional properties so new sections (for example Figma) can be added without a schema break.

Lines are kept sorted by source date (oldest first); undated lines (keyed by repo commit) sort last, and the page treats the last line in that order as the newest. A write goes through a temp file and a rename. Readers (the docs-site page) use `readHistory` from `tools/platform-usage/lib/validate-history.mjs`, which fails with the file, line and field of the first problem.

Regenerate the current snapshot, for example after the report's logic changes (this replaces the line with the same date):

```bash
node tools/platform-usage/report.mjs history --cli path/to/design-data --date 2026-12-05 --swc-repo path/to/spectrum-web-components
```
