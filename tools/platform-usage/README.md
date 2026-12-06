<!-- Copyright 2026 Adobe. All rights reserved. -->

# platform-usage

`report.mjs` runs the design-data CLI once per platform manifest in `platforms/*/manifest.json` and prints a Markdown report (or writes JSON and Markdown with `--out`). The output is sorted and carries no timestamp, so two runs on the same commit diff clean.

```bash
# --cli defaults to sdk/target/release|debug/design-data in this repo; build one with `cargo build -p design-data-cli`
node tools/platform-usage/report.mjs --cli path/to/design-data \
  [--out dir] [--date YYYY-MM-DD] [--groups groups.json] [--swc-repo path/to/spectrum-web-components] \
  [--no-stability-check]
```

A whole-repo run takes about 12 s with a release CLI (6 s with `--no-stability-check`) and about 51 s with a debug CLI (30 s), so the AVA tests use small in-memory fixtures and a golden file (`test/golden.txt`; regenerate with `UPDATE_GOLDEN=1 pnpm exec ava`) instead of a real-repo smoke test. Run the command above as the manual check.

## What it reports

Denominator: live (not deprecated), non-wireframe foundation token records.

Per implementation: applied records, foundation records excluded, **shipped** share of the denominator, overridden records, platform-only (extension) records, names whose value differs from the foundation across light/dark x desktop/mobile (via `query --format dtcg`), SPEC-076 recipe gaps (`.github/scripts/platform-recipe-gaps-baseline.json`), wireframe records still applied, and pairwise Jaccard overlap plus shared by all / none.

**Kept legacy names**: the names a platform README lists under "Legacy aliases", split by how the deprecation replaced them (value-changing, same-value rename, no replacement; replacement deprecated and unresolved are reported separately). A platform without a README list prints `not computed`. The same-value test compares the raw value after following `$ref` (record uuid or concept id) to the replacement's value for the same scale; it does not compare the four modes, so `#fff` versus `#ffffff` counts as value-changing. A name is unresolved when a `$ref` in the data points at no record.

**Used** is measured only for web-components, from `token("...")` and `var(--swc-...)` in the component CSS under `gen2/packages/swc` of a local `--swc-repo` checkout (read only; dot directories such as `.storybook` are skipped). Names are mapped to records through `dump-legacy-keys` (most records derive their name). The share is live foundation records whose legacy name is referenced; one name can match several records (modes, scales). `var(--swc-*)` names that match no live token are listed as component-local custom properties, and `token()` names that match nothing are listed separately. Without the flag, and for every other platform, it prints `not measured`.

**Stability.** The CLI can resolve some DTCG values differently from run to run (iOS today). Unless `--no-stability-check` is given, the DTCG runs and the record query are repeated; DTCG entries that differ between the two runs are left out of the value-difference numbers and counted as unstable, and a platform whose records differ is marked. The check covers DTCG-derived value differences (and the record query), nothing else.

**Stale manifests.** A platform whose manifest foundation pin differs from the pin most platforms use is marked `STALE MANIFEST: figures not comparable`, in its column, in the overlap rows and in the rollups that include it.

**Platform level** groups implementations (default `web` = web-components + react-spectrum, `mobile` = ios + android; override with `--groups`, a JSON object of group to member ids). A group computes from the members that exist and says which are missing. It reports union, intersection, per-implementation unique and beyond-intersection counts, and the web-only / mobile-only / both / neither foundation split.

The "as of" block lists the repo commit, CLI version, each manifest's foundation pin and the `name@sha` source reference read from the platform README, or `not recorded` with the reason; a tag and date are added when the README gives them next to the reference. The JSON carries `schemaVersion`.

## History

`node tools/platform-usage/report.mjs history [--history path] [--date YYYY-MM-DD] [--cli ...] [--swc-repo ...]` runs the report and writes its compact metrics as one sorted-key JSON line to `platforms/metrics/history.jsonl` (schema: `platforms/metrics/history.schema.json`). The snapshot key is `--date`, else the repo commit; re-running for the same key replaces that line. The file is validated before it is written. The docs-site page "Platform alignment" renders this file at build time. Both the line and the schema accept additional fields.
