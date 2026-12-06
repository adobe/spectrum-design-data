<!-- Copyright 2026 Adobe. All rights reserved. -->

# platform-usage

`report.mjs` runs the design-data CLI once per platform manifest in `platforms/*/manifest.json` and prints a Markdown report (or writes JSON and Markdown with `--out`). The output is sorted and carries no timestamp, so two runs on the same commit diff clean.

```bash
# builds the CLI into ~/sdd-targets/metricsreport when --cli is not given
node tools/platform-usage/report.mjs --cli path/to/design-data \
  [--out dir] [--date YYYY-MM-DD] [--groups groups.json] [--swc-repo path/to/spectrum-web-components]
```

A whole-repo run takes about 30 s, so the AVA tests use small in-memory fixtures and a golden file (`test/golden.txt`; regenerate with `UPDATE_GOLDEN=1 pnpm exec ava`) instead of a real-repo smoke test. Run the command above as the manual check.

## What it reports

Denominator: live (not deprecated), non-wireframe foundation token records.

Per implementation: applied records, foundation records excluded, **shipped** share of the denominator, overridden records, platform-only (extension) records, names whose value differs from the foundation across light/dark x desktop/mobile (via `query --format dtcg`), SPEC-076 recipe gaps (`.github/scripts/platform-recipe-gaps-baseline.json`), wireframe records still applied, and pairwise Jaccard overlap plus shared by all / none.

**Kept legacy names**: the names a platform README lists under "Legacy aliases", split by how the deprecation replaced them (value-changing, same-value rename, no replacement; replacement deprecated and unresolved are reported separately). A platform without a README list prints `not computed`. A name is unresolved when a `$ref` in the data points at no record.

**Used** is measured only for web-components, from `token("...")` and `var(--swc-...)` in the `gen2/packages/swc` CSS of a local `--swc-repo` checkout (read only). Referenced names that match no live foundation record (mostly component-local `--swc-` custom properties) are counted as unresolved and do not feed the share. Without the flag, and for every other platform, it prints `not measured`.

**Platform level** groups implementations (default `web` = web-components + react-spectrum, `mobile` = ios + android; override with `--groups`, a JSON object of group to member ids). A group computes from the members that exist and says which are missing. It reports union, intersection, per-implementation unique and beyond-intersection counts, and the web-only / mobile-only / both / neither foundation split.

The "as of" block lists the repo commit, CLI version, each manifest's foundation pin and the `name@sha` source reference read from the platform README, or `not recorded`.
