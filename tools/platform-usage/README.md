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

**Kept legacy names**: the names a platform README lists under "Legacy aliases", split by how the deprecation replaced them (value-changing, same-value rename, no replacement; replacement deprecated and unresolved are reported separately). A platform without a README list prints `not computed`. The same-value test compares the raw value after following `$ref` (record uuid, concept id or scale-set `setUuid`: the same targets SPEC-055 accepts, but members are picked by scale, and when several records match one scale their values are all compared, where the engine takes one) to the replacement's value for the same scale; a legacy record with no scale is compared per scale (desktop with desktop, mobile with mobile); it does not compare the four modes, so `#fff` versus `#ffffff` counts as value-changing. A name is unresolved when its `replacedBy` is not a single record id (20 records in the data use an array of ids, which the classifier does not follow) or points at no record, or a value cannot be followed to the end (no `value`, or a `$ref` that names no uuid, concept id or `setUuid`). No `$ref` in the data is dangling today, so the remaining unresolved names are those `replacedBy` cases.

**Used** is measured only for web-components, from `token("...")` and `var(--swc-...)` in the component CSS under `gen2/packages/swc` of a local `--swc-repo` checkout (read only; dot directories such as `.storybook` are skipped). Names are mapped to records through `dump-legacy-keys` (most records derive their name). The share is live foundation records whose legacy name is referenced; one name can match several records (modes, scales). `var(--swc-*)` names that match no live token are listed as component-local custom properties, and `token()` names that match nothing are listed separately. Without the flag, and for every other platform, it prints `not measured`.

**Stability.** The CLI can resolve some DTCG values differently from run to run (iOS today). Unless `--no-stability-check` is given, the DTCG runs and the record query are repeated; DTCG entries that differ between the two runs are left out of the value-difference numbers and counted as unstable, and a platform whose records differ is marked. The check covers DTCG-derived value differences (and the record query), nothing else.

**Stale manifests.** A platform whose manifest foundation pin differs from the pin most platforms use is marked `STALE MANIFEST: figures not comparable`, in its column, in the overlap rows and in the rollups that include it.

**Platform level** groups implementations (default `web` = web-components + react-spectrum, `mobile` = ios + android; override with `--groups`, a JSON object of group to member ids). A group computes from the members that exist and says which are missing. It reports union, intersection, per-implementation unique and beyond-intersection counts, and the web-only / mobile-only / both / neither foundation split.

The "as of" block lists the repo commit, CLI version, each manifest's foundation pin and the `name@sha` source reference read from the platform README, or `not recorded` with the reason; a tag and date are added when the README gives them next to the reference. The JSON carries `schemaVersion`.

## Figma extractor

`figma-extract.mjs` writes one normalized file per platform, `platforms/figma/<id>.figma.json` (`web`, `ios`, `android`), from the official Figma main files (`S2 / Web with Variables`, `S2 / iOS`, `S2 / Android`; never a branch or the exporter's POC file). No AI in the data path. It sends GET requests only: the HTTP layer (`lib/figma-http.mjs`) refuses any other method and any path that is not `/v1/files/<key>/meta` or `/v1/files/<key>/variables/local` (an allow-list regex, so `..`, `%` and query strings are rejected). It does not follow redirects, caps `Retry-After` at 60 s and times out each request, retries 429 with `Retry-After` or backoff, and never puts the token in an error.

```bash
node tools/platform-usage/figma-extract.mjs            # fetch all three, rewrite only the files whose variables changed
node tools/platform-usage/figma-extract.mjs --check    # no writes; exit 0 unchanged, 2 changed
node tools/platform-usage/figma-extract.mjs --only ios
node tools/platform-usage/figma-extract.mjs --force    # rewrite even if unchanged (byte-identical when Figma is unchanged)
```

The token is `FIGMA_TOKEN` from the environment, else from a file holding a `FIGMA_TOKEN=` line (`--token-file <path>`; quotes and an inline `# comment` are not part of the value). The token must be printable ASCII; otherwise the run stops with a message that does not show it. An empty `FIGMA_TOKEN` is an error. Tests use hand-made fixtures and never need it.

**Change detection.** Per file: `GET /v1/files/:key/meta` (version, last modified), then `GET /v1/files/:key/variables/local`. A file is regenerated only when `contentHash` differs. It hashes the key-sorted variables response (with `variableIds` order normalized, because Figma returns it in a different order per call) together with the schema and rules versions, so a change to the name rules or schema also rewrites the files. An unchanged file is not rewritten. There is no `fetchedAt`: the file carries the `version` and `lastModified` of the fetch that last changed it, so an unchanged Figma file gives a byte-identical file.

**Schema (`schemaVersion` 1).**

| Field                                                        | Meaning                                                                                                                                                                                                                                                                                                                                |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `platform`, `fileKey`, `fileName`, `version`, `lastModified` | Stamp of the fetch that produced the content                                                                                                                                                                                                                                                                                           |
| `rule`                                                       | Name rule: `strip-first-segment` (web: drop the first path segment, keep case) or `codesyntax-web` (iOS, Android: `codeSyntax.WEB`, else drop the first segment, lowercase, `/` to `-`). Both live in `NAME_RULES` in `lib/figma.mjs`; the file uses the platform's rule.                                                              |
| `contentHash`                                                | Regeneration hash (see above)                                                                                                                                                                                                                                                                                                          |
| `structureHash`                                              | Hash of sorted local collection names, mode names and first path segments. Compare it with the previous value to run a structure review only when the structure moved.                                                                                                                                                                 |
| `counts`                                                     | `variables`, `local`, `hidden`, `remote`, `names`, `nameCollisions` (names produced by more than one variable: modes merged; per mode the first resolved value by sorted variable name then id wins), `unresolvedRemoteAliases` (alias to a remote or absent variable: value `null`), `unresolvedOtherAliases` (cycle or missing mode) |
| `collections`                                                | Local collections with their mode names                                                                                                                                                                                                                                                                                                |
| `names`                                                      | `{ name: { mode: value } }`, sorted. Aliases are followed per mode name (default mode as fallback); the color-with-opacity shape folds a 0 to 100 opacity into the alpha. Colors are `#rrggbb` or `#rrggbbaa` (8-bit alpha); numbers, strings and booleans are as stored. Hidden and remote variables are not listed, only counted.    |

Remote library variables (System Colors, the remote `S2.Color-theme`) are not resolved; the unresolved count is the report. Typography name exceptions in the web rule are not applied here.

**Exit codes.** 0 unchanged (or written, without `--check`), 2 changed (`--check` only), 1 usage or config (bad flag, unknown platform, missing or invalid token), 3 network or HTTP error (including rate-limit give-up and redirects), 4 malformed response (nothing is written).

**Daily schedule (not created by this slice).** On the machine that holds the token, run once a day:

```bash
node tools/platform-usage/figma-extract.mjs --check; rc=$?
if [ $rc -eq 2 ]; then node tools/platform-usage/figma-extract.mjs; else exit $rc; fi
```

Run `--check` first and the full extractor only on exit code 2 (changed); exit 0 ends the job quietly and any error code is passed on. Any scheduler works, for example cron (`0 7 * * * cd <repo> && <command above>`) or a launchd agent with `StartCalendarInterval` at hour 7 that runs the same command from the repo root, with `FIGMA_TOKEN` in its environment or env file. The job only rewrites files and reports; opening a PR is a later slice.

## History

`node tools/platform-usage/report.mjs history [--history path] [--date YYYY-MM-DD] [--cli ...] [--swc-repo ...]` runs the report and writes its compact metrics as one sorted-key JSON line to `platforms/metrics/history.jsonl` (schema: `platforms/metrics/history.schema.json`). The snapshot key is `--date`, else the repo commit; re-running for the same key replaces that line. The file is validated before it is written. The docs-site page "Platform alignment" renders this file at build time. Both the line and the schema accept additional fields.
