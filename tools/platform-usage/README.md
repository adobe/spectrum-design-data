<!-- Copyright 2026 Adobe. All rights reserved. -->

# platform-usage

`report.mjs` runs the design-data CLI once per platform manifest in `platforms/*/manifest.json`, reads the committed `platforms/<id>/usage.json` of each platform that has one (see the usage extractors below), and prints a Markdown report (or writes JSON and Markdown with `--out`). The output is sorted and carries no timestamp, so two runs on the same commit diff clean.

```bash
# --cli defaults to sdk/target/release|debug/design-data in this repo; build one with `cargo build -p design-data-cli`
node tools/platform-usage/report.mjs --cli path/to/design-data \
  [--out dir] [--date YYYY-MM-DD] [--groups groups.json] \
  [--no-stability-check]
```

A whole-repo run takes about 12 s with a release CLI (6 s with `--no-stability-check`) and about 51 s with a debug CLI (30 s), so the AVA tests use small in-memory fixtures and a golden file (`test/golden.txt`; regenerate with `UPDATE_GOLDEN=1 pnpm exec ava`) instead of a real-repo smoke test. Run the command above as the manual check.

## What it reports

Denominator: live (not deprecated), non-wireframe foundation token records.

**Shipped and used.** Shipped is the share of the denominator whose legacy name the platform package defines: `names` in `platforms/<id>/usage.json`, mapped to records through `dump-legacy-keys` (a name can match several records: modes, scales). It is the figure the headline shows. Used is the share of the denominator referenced by component code; it is read from `usage.json` `referenced` and exists only for web-components (`token("...")` and `var(--swc-...)` in component CSS). React Spectrum, iOS and Android print `not measured (no component-code references recorded)`. Each defined name is counted once as live, deprecated-only (only a deprecated record carries it), other entries (wireframe or non-token entries), or in no foundation record (platform-owned): the deprecated-only count is the deprecated reliance of the package itself. A platform without a `usage.json` falls back to the records its manifest applies; the report labels those cells manifest-applied and says so in its "as of" line. Where both exist, the manifest-applied share is printed next to the usage.json one for comparison. The report prints the source ref, sha and date of every `usage.json` it read; a `usage.json` with another `schemaVersion`, a missing or empty field, a symlink, a non-file or a file over 10 MB stops the run with the file named. Report only: nothing gates on these numbers.

**Platforms without a manifest** (Android) get shipped, the defined-name classes and the as-of line from `usage.json`, shown per implementation only: they are left out of the pairwise overlap and the platform-level rollups (the mobile group is computed from iOS and says Android is missing) until a manifest exists; applied, overridden, platform-only, wireframe and value-difference figures are `n/a`. A platform whose manifest exists but is not in `.design-data.toml` is handled the same way and the report says so in its notes. A platform directory with neither a manifest nor a `usage.json` is listed as skipped.

Per implementation: applied records (manifest), foundation records excluded (manifest), **shipped** share of the denominator, overridden records (manifest records that differ from the foundation and that the platform ships), platform-only (extension) records, names whose value differs from the foundation across light/dark x desktop/mobile (via `query --format dtcg`), SPEC-076 recipe gaps (`.github/scripts/platform-recipe-gaps-baseline.json`), wireframe records still applied, and pairwise Jaccard overlap plus shared by all / none.

**Kept legacy names**: the names a platform README lists under "Legacy aliases", split by how the deprecation replaced them (value-changing, same-value rename, no replacement; replacement deprecated and unresolved are reported separately). A platform without a README list prints `not computed`. The same-value test compares the raw value after following `$ref` (record uuid, concept id or scale-set `setUuid`: the same targets SPEC-055 accepts, but members are picked by scale, and when several records match one scale their values are all compared, where the engine takes one) to the replacement's value for the same scale; a legacy record with no scale is compared per scale (desktop with desktop, mobile with mobile); it does not compare the four modes, so `#fff` versus `#ffffff` counts as value-changing. A name is unresolved when its `replacedBy` is not a single record id (20 records in the data use an array of ids, which the classifier does not follow) or points at no record, or a value cannot be followed to the end (no `value`, or a `$ref` that names no uuid, concept id or `setUuid`). No `$ref` in the data is dangling today, so the remaining unresolved names are those `replacedBy` cases.

**Used** is mapped as described above. The share is live foundation records whose legacy name is referenced; one name can match several records (modes, scales). `var(--swc-*)` names that match no live token are listed as component-local custom properties, and `token()` names that match nothing are listed separately. The web-components used figure counts component CSS only, not `tokens.css`, where tokens reference other tokens. The earlier figure (864 records / 47.4% in the 2026-12-05 history line) also counted those token-to-token references and is not comparable with the current one: a lower number is not a drop in use. While the newest history line was written that way, the report says so in its notes. The `--swc-repo` flag is gone: the references come from the committed `usage.json`, so a report no longer needs a checkout of the web-components repository.

**Figma alignment (report only).** For each of `web`, `ios`, `android` that has a committed `platforms/figma/<id>.snapshot.json`, the report runs `design-data figma diff` on it (offline: no token, no network, the same CLI as the other figures) and prints a "Figma alignment (report only)" section: the Figma file name and key and the file version and last-modified date from `<id>.figma.json`, then the counts and the share matched of those compared. A platform without a snapshot is left out; with none, the section is absent. It compares design intent in Figma with design data, not what a platform ships, and nothing gates on it. The web file is the official `S2 / Web` file; the three platforms stay separate. Counts: matched (equal in every mapped mode), value mismatch (single-mode token, values differ), multi-mode mismatch (differs in at least one mode), Figma only (variable with no design-data token of that name), design data only (token with no variable) and skipped (the CLI's `skipped-uncovered` and `partially-uncovered` classes: variables it could not compare; not part of the share). Any other class, an entry without a string name, or a `counts` figure that is not an integer equal to the tally of the entries (checked on both stability runs) stops the run. Compared is matched plus both mismatch kinds; the share is labeled "of compared" (matched over compared) and sits beside "Figma only, % of file" (Figma only over compared + Figma only + skipped, whole percent, `n/a` when nothing was compared; today iOS 28%, Android 25%, web 2%) so the unlike bases show in the same row; the second figure is derived at render time, not stored. The shares are not coverage figures and do not share a baseline: iOS is compared with the tokens its manifest resolves, Android and web with the whole foundation, and Figma-only variables (and, for web, the design-data-only tokens) are outside every denominator, so compare a file only with its own earlier figures. Design data only is `n/a` for iOS and Android (stored as `null`): the CLI runs that pass for the web file only, so a zero there would mean not computed. The report and the docs page say what each file is compared with (`lib/figma-basis.mjs`). The flags per file are in `lib/figma-report.mjs` (`DIFF_FLAGS`; the name rule comes from `<id>.figma.json`): iOS `--manifest platforms/ios/manifest.json --mode-map ios --contrast regular`, Android `--mode-map android --contrast regular` (no manifest), web the defaults; the committed data gives 351 / 0 / 6 / 138 / n/a for iOS, 88 / 11 / 10 / 37 / n/a for Android and 3,097 / 22 / 60 / 76 / 998 for web (matched / value mismatch / multi-mode mismatch / Figma only / design data only). With the stability check on, the diff runs twice and entries that differ between the runs are left out and counted. Each CLI call has a 120 s timeout and a 64 MB output cap; a CLI without `figma diff --snapshot` is reported as too old. A snapshot that is not a JSON object with `variables` and `variableCollections`, a missing `<id>.figma.json`, an unusable CLI output or a failing CLI stops the run with an error that names `platforms/figma/<id>.snapshot.json` (or the `figma.json`). `--cli` must name an existing file.

**Stability.** The CLI can resolve some DTCG values differently from run to run (iOS today). Unless `--no-stability-check` is given, the DTCG runs and the record query are repeated; DTCG entries that differ between the two runs are left out of the value-difference numbers and counted as unstable, and a platform whose records differ is marked. The check covers DTCG-derived value differences (and the record query), nothing else.

**Stale manifests.** A platform whose manifest foundation pin differs from the pin most platforms use is marked `STALE MANIFEST: figures not comparable`, in its column, in the overlap rows and in the rollups that include it.

**Platform level** groups implementations (default `web` = web-components + react-spectrum, `mobile` = ios + android; override with `--groups`, a JSON object of group to member ids). A group computes from the members that exist and says which are missing. It reports union, intersection, per-implementation unique and beyond-intersection counts, and the web-only / mobile-only / both / neither foundation split.

The "as of" block lists the repo commit, CLI version, each manifest's foundation pin and the `name@sha` source reference read from the platform README, or `not recorded` with the reason; a tag and date are added when the README gives them next to the reference. The JSON carries `schemaVersion`.

## Figma extractor

`figma-extract.mjs` writes two files per platform, `platforms/figma/<id>.figma.json` (normalized) and `platforms/figma/<id>.snapshot.json` (reduced raw, see below) for `web`, `ios`, `android`, from the official Figma main files (`S2 / Web`, `S2 / iOS`, `S2 / Android`; never a branch or the exporter's POC file). No AI in the data path. It sends GET requests only: the HTTP layer (`lib/figma-http.mjs`) refuses any other method and any path that is not `/v1/files/<key>/meta` or `/v1/files/<key>/variables/local` (an allow-list regex, so `..`, `%` and query strings are rejected). It does not follow redirects, caps `Retry-After` at 60 s and times out each request, retries 429 with `Retry-After` or backoff, and never puts the token in an error.

```bash
node tools/platform-usage/figma-extract.mjs            # fetch all three, rewrite only the files whose variables changed
node tools/platform-usage/figma-extract.mjs --check    # no writes; exit 0 unchanged, 2 changed
node tools/platform-usage/figma-extract.mjs --only ios
node tools/platform-usage/figma-extract.mjs --force    # rewrite even if unchanged (byte-identical when Figma is unchanged)
```

The token is `FIGMA_TOKEN` from the environment, else from a file holding a `FIGMA_TOKEN=` line (`--token-file <path>`; quotes and an inline `# comment` are not part of the value). The token must be printable ASCII; otherwise the run stops with a message that does not show it. An empty `FIGMA_TOKEN` is an error. Tests use hand-made fixtures and never need it.

**Change detection.** Per file: `GET /v1/files/:key/meta` (version, last modified), then `GET /v1/files/:key/variables/local`. A file is regenerated only when `contentHash` differs. It hashes the key-sorted variables response (with `variableIds` order normalized, because Figma returns it in a different order per call) together with the schema and rules versions, so a change to the name rules or schema also rewrites the files. An unchanged file is not rewritten. There is no `fetchedAt`: the file carries the `version` and `lastModified` of the fetch that last changed it, so an unchanged Figma file gives a byte-identical file.

**Reduced raw snapshot (`<id>.snapshot.json`).** A `VariablesMeta` (`variableCollections` and `variables`, keys sorted, prettier-formatted) that `design-data figma diff --snapshot` accepts unchanged, so the platform alignment numbers can be reproduced offline. It keeps only what the diff loader reads: per variable `id`, `key` (the loader requires it), `name`, `resolvedType`, `variableCollectionId`, `valuesByMode`, plus `remote` and `hiddenFromPublishing` when true and `codeSyntax.WEB` when present; per collection `id`, `key`, `name`, `defaultModeId`, `modes`, plus `remote` when true. Descriptions, scopes, `variableIds`, other `codeSyntax` platforms and collection flags are dropped. It is written by the same run, is compared by content (a missing or stale snapshot is rewritten and counts as changed for `--check`, without touching an unchanged `figma.json`), and a rerun on unchanged Figma data is byte-identical.

```bash
design-data figma diff --snapshot platforms/figma/ios.snapshot.json --manifest platforms/ios/manifest.json \
  --name-rule codesyntax-web --mode-map ios --contrast regular        # 351 match, 6 multi-mode mismatch, 138 figma-only
design-data figma diff --snapshot platforms/figma/android.snapshot.json \
  --name-rule codesyntax-web --mode-map android --contrast regular    # 88 match, 11 value mismatch, 10 multi-mode mismatch, 37 figma-only
```

The snapshot carries no Figma version stamp (a stamp would add a field the diff loader does not read; the version and date are in `<id>.figma.json`). It includes remote-library variable keys, ids and collection names: identifiers only, from public Figma data. The numbers are for the committed data (iOS version `2428815285578071184`, Android `2429248474906256990`); they move when the snapshots are refreshed. The web file uses the default flags. `test/figma-snapshot.test.js` asserts the iOS and Android numbers through the real CLI when a built `design-data` is found (`DESIGN_DATA_CLI`, or `sdk/target/{release,debug}`), and skips that test otherwise.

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

## Usage extractors (`usage-extract.mjs`)

Deterministic extractors that write `platforms/<id>/usage.json` for the two web implementations and the two mobile ones (iOS, Android): the design-data token names the implementation ships. No AI is in the data path, the implementation repos are read only (files come out of `git archive` into a scratch directory, never from the working tree), and a rerun on the same ref is byte-identical (no timestamps; `source.date` is the commit date).

```bash
node tools/platform-usage/usage-extract.mjs                       # latest release tag of every platform -> platforms/<id>/usage.json
node tools/platform-usage/usage-extract.mjs --check               # tags only: exit 0 unchanged, 2 changed
node tools/platform-usage/usage-extract.mjs --diff --cli path/to/design-data   # report only, writes nothing
node tools/platform-usage/usage-extract.mjs --only react-spectrum --ref main   # snapshot -> usage.next.json (kind next)
```

Options: `--only <id[,id]>` (`web-components`, `react-spectrum`, `ios`, `android`), `--repo <path>` (one platform; default `~/Spectrum/spectrum-web-components`, `~/Spectrum/react-spectrum`, `~/Spectrum/spectrum-tokens-ios`, `~/Spectrum/spectrum-tokens-android`), `--remote` or `--remote-url <url>` (read tags and a shallow blobless clone from GitHub instead of a local checkout; no secret is needed; a remote must be an `https://` or `file://` url or an absolute path, and a ref may not start with `-` or contain whitespace, so neither can reach git as an option; the two mobile platforms refuse both flags: their repositories are private and are read from a local checkout only). Without `--only`, `--remote` and `--remote-url` cover only the platforms that can be read remotely (the two web ones). Without `--only` and without a remote flag every platform is considered, and a mobile platform whose clone is missing prints `<id>: skipped: no local clone at <path>` and is left out; the exit code follows the platforms that ran, and a run in which none ran exits 1. With `--only`, a missing clone is an error, `--ref <tag|branch>`, `--kind release|next` (default `release` for a release tag, else `next`; `next` on a release tag is rejected), `--tokens-json <variables.json>` (React Spectrum; otherwise `npm pack @adobe/spectrum-tokens@<pin>` into a scratch directory, where the pin is read from the s2 `package.json`), `--out <file>`, `--force` (rewrite even when unchanged), `--force-jump`.

Exit codes: `0` unchanged or written, `2` changed (`--check`, `--diff`), `1` usage or config, `3` network, `4` unrecognized structure.

### Schema

```json
{
  "schemaVersion": 1,
  "source": {
    "repo": "adobe/react-spectrum",
    "ref": "@react-spectrum/s2@1.9.0",
    "sha": "...",
    "kind": "release",
    "date": "2026-12-01"
  },
  "extractor": { "name": "usage-extract/rsp", "version": "1" },
  "structureHash": "...",
  "names": ["sorted", "legacy-key", "names"]
}
```

`names` are legacy token keys, the form the manifests and `design-data platform names` use. Extra fields per platform:

* **web-components** (`gen2-*` tags): `names` are the `--swc-*` names defined in `gen2/packages/swc/stylesheets/tokens.css` (shipped: 1,771 at `gen2-2.0.0-beta.7`). `referenced.tokenCalls` are the `token("...")` names and `referenced.cssVars` the `var(--swc-...)` names in component CSS (every `.css` under `gen2/packages/swc` except `tokens.css`, plus `gen2/packages/icons/src/stylesheets`; comments stripped, `node_modules` and dot directories skipped; `TOKEN(` matches too, as CSS function names are case-insensitive, and custom property names are case-sensitive, so `--swc-theme--sizeM` is kept whole). A `cssVars` name can be a component-local custom property rather than a token; the report intersects it with the foundation.

* **react-spectrum** (`@react-spectrum/s2@*` tags): `literals` are the first string argument of `getToken`, `colorToken`, `weirdColorToken`, `fontSizeToken`, `shadowToken` and `rawColorToken` in `packages/@react-spectrum/s2/style/*.ts` (173), `scalePrefixes` are the `colorScale('<p>')` and `simpleColorScale('<p>')` prefixes (26), and `names` is every `<prefix>-<number>` token plus the literals, closed over `{alias}` references in the pinned `@adobe/spectrum-tokens` `variables.json` (587). The scan covers the s2 `style/` and `src/` directories (`src/` holds no token helper call today; a call added there is picked up). It leaves out `@react-spectrum/ai` and `s2/scripts/buildPageCss.mjs`, which reference 5 more names (`accent-content-color-down`, `accent-content-color-hover` and three margin multipliers): those are separate packages and a docs build script, not the s2 style macro. `tokensPackage` records that pin. `generateOverlayColorScale` adds no names: it reads `transparent-white-*`, which `simpleColorScale` already covers.

* **ios** (tags `x.y.z`): `names` are the `designName:` values of the metadata switch in `Sources/SpectrumTokens/GeneratedFiles/SP*Token.generated.swift`, verbatim: Swift's camelCase case names are not used, the design names are already the kebab legacy keys (2,272 at `2.7.0`, equal to `.github/scripts/fixtures/ios-shipped-names.json`). `deprecated` lists the names whose `deprecatedComment` is set (170; they are still shipped, so they stay in `names`). `irregularNames` lists names that are not plain kebab-case, kept as written: `button-trailing-list-\u26d4icon-only-h-padding` carries a U+26D4 character in the package itself, so no manifest name can match it (it shows as "used but not applied" in `--diff`). Each token file's `/// Represents the design token, **`x`**.` doc line must agree with its metadata.

* **android** (tags `v<x>.<y>.<z>`; betas are not releases): `names` are the `Design token \`x\`.`KDoc names of the enum entries in`spectrum\_tokens\_core/.../core/generated/Spectrum\*Token.generated.kt`(154 at`v1.0.0`: color 118, font size 20, relative measurement 9, font weight 4, font family 2, font style 1). The other six enums (gradient stop, measurement, multiplier, opacity, text align, text transform) are empty at `v1.0.0\`; the fingerprint records which files are empty, so one that gains entries changes it. Each entry's camelCase name must match its KDoc name. The Figma path of the Android repo is not read: it needs a token and is a separate slice.

`usage.json` is the latest release; a `--ref main` snapshot goes to `usage.next.json` and is not committed.

Comments are removed with a string-aware scanner before any pattern runs (`/* */` in CSS; `/* */` and `//` in TypeScript), so a commented-out `--swc-*` definition or `getToken('x')` adds nothing and a trailing `// getToken(bar)` raises nothing. `export const <name>Token = ...` in `tokens.ts` is recognized as a helper declaration like `export function`. A repository with no tags works with an explicit `--ref`; without one it exits 1 (no release tag: fetch the tags or pass `--ref`). `npm pack` runs with `--ignore-scripts`, and scratch directories are removed on SIGINT and SIGTERM (exit 130 and 143).

### Failing loudly

The extractor exits 4 instead of writing a wrong set when: a path it reads is missing; `tokens.css` has no `:root` block or no names; a `token()` call has a non-literal argument; `tokens.ts` stops exporting one of the helpers, or exports a new `*Token` or `*ColorScale` helper; a helper name appears outside `tokens.ts` other than as `helper('literal')` (an alias, an indirect or computed use, a non-literal argument); a file imports a name `tokens.ts` does not export, or aliases one; the referenced SWC `token()` set is empty or either referenced set drops more than 10% from the committed file; a literal name is not in `variables.json`; an alias target is missing; the s2 package does not pin the tokens package exactly; or the name count moves more than 10% from the committed file (`--force-jump` after a human has looked). The `structureHash` is a SHA-256 over what the extractor relies on (paths, regexes, helper names, which files call them), not over the names. When it changes between runs the run says so: that is the signal for an AI check of the new structure, and nothing else needs one.

### Diff against the manifest

`--diff` prints names added and removed against the committed `usage.json`, and, with `--cli`, against the applied manifest. The applied set is `design-data platform names <id>` (token legacy keys and relationship uuids) with each relationship uuid mapped to its legacy key through `dump-legacy-keys`. That list holds foundation records only, so names the platform adds itself (`extensions/tokens/*.json`, 43 for web-components) never appear in it; the diff lists them as platform-owned, not as missing. Applied names that only a deprecated relationship record carries are counted apart from live ones. For iOS it also lists the platform-owned extension names the package does not ship (the button and switch stopgap records the recipes still bind, and records keyed by property name: 68 of 388 at `2.7.0`, counted as unique names and printed per source file: 23 button stopgap, 16 switch stopgap (the 39 stopgap names the iOS README lists), 29 in `imported.tokens.json`). Android has no manifest: with `--cli`, `--diff` compares its names with the foundation instead (`dump-legacy-keys`): live names, names only a deprecated record carries, and names no foundation record has (30 at `v1.0.0`). A missing committed `usage.json` means every name counts as added, so `--diff` exits 2 there, as `--check` does. Nothing here edits a manifest. `platforms/android/` holds only `usage.json`; `report.mjs` and the validators skip a platform directory without a manifest.

### Schedule recipe (documented, not wired)

Web platforms run from a scheduled workflow with `--remote`. iOS and Android run on a machine that has local clones of the two token repositories (a MacBook schedule), because their repositories are private and the extractor uses no network and no credentials; refresh the clones first (`git fetch --tags`), since tags are read from the local clone.

1. Daily: `usage-extract.mjs --check` (web: `--remote --check`). Exit 0: stop. Exit 2: run `usage-extract.mjs` for the changed platform (`--only ios`, `--only android`) and open a review with the changed `usage.json` (report only until the manifests read `usage.json`).
2. Weekly: `usage-extract.mjs --only ios --ref main --kind next` (and `android`), which writes `usage.next.json` (not committed).
   Tags are read from the local clone and nothing here touches the network, so the schedule must run `git fetch --tags` in each clone first. A run on a local clone also prints warnings (never errors): the newest release tag is more than 90 days old, `FETCH_HEAD` is missing or older than 7 days, or the release tag's commit is on none of `origin/HEAD`, `origin/main`, `origin/master`, `main`, `master` (a tag cut from a release branch is accepted, because the data is still that release's).
   `--check` compares tags only, for every extractor: it reads no file contents. A file removed from a clone between tags (a small change under the 10% guard) is seen when the tag moves: the full run reports a changed `structureHash` (or the name diff), and `--diff` shows the name changes at any time.
3. When a run prints that the structure fingerprint changed, or exits 4, run the AI structure check before trusting the output. The `structureHash` change is the only trigger for it.

`--check` compares `source.{repo,ref,sha,kind}` only. After changing an extractor, rerun with `--force`.

### Handover

A platform team copies `lib/usage/<platform>.mjs` and `lib/usage/common.mjs` (or runs the CLI), runs it in its own release workflow, and commits `usage.json` next to the manifest. The schema above is the contract; the extractor name and version identify what produced a file.

## Drift check (`drift.mjs`)

One command that says whether each platform's committed `usage.json` is stale. It reads the `source` stamp of `platforms/<id>/usage.json` (and `usage.next.json` when present), reads release tags from a local clone (or `--remote` for the two web platforms), and writes nothing. It never reads credentials or remote URLs of the private mobile repositories, and tags come from the local clone only (run `git fetch --tags` first).

```bash
node tools/platform-usage/drift.mjs                       # table, local clones under ~/Spectrum
node tools/platform-usage/drift.mjs --format json         # machine readable
node tools/platform-usage/drift.mjs --remote              # web platforms from GitHub tags; mobile is not read
node tools/platform-usage/drift.mjs --only ios --repo path/to/clone --max-age-days 30
```

Options: `--only <id[,id]>` (no empty or unknown ids, duplicates dropped; rows are always sorted by platform id), `--repo <path>` (one platform; a working checkout or a bare repository), `--remote`, `--require-all` (a platform skipped for a missing clone exits 2), `--max-age-days N` (default 45; positive whole numbers only), `--next-max-age-days N` (default 14, applied to `usage.next.json` when it exists), `--format table|json`, `--now YYYY-MM-DD` (a real calendar date; fixed clock for reproducible output). A stamp dated more than a day after the clock is malformed. Tag comparison and clone access reuse `lib/usage/git.mjs`.

| Status          | Meaning                                                                                                                                                                 |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `current`       | Latest release tag is the stamped ref (or older), and the stamp and `next` snapshot are young                                                                           |
| `newer-release` | The clone has a newer release tag than the stamped ref                                                                                                                  |
| `stale-by-age`  | The `next` snapshot is older than `--next-max-age-days`, or the clone has no release tags (latest unknown) and the stamped `source.date` is older than `--max-age-days` |
| `no-clone`      | No local clone, so nothing to compare (without `--only`); printed as `skipped: no local clone`                                                                          |
| `no-usage-file` | `platforms/<id>/usage.json` does not exist                                                                                                                              |
| `error`         | A tag matches the platform pattern but is not a version (the row carries an `error` field naming it); the other rows are still evaluated and the exit code is 4         |

Only releases count: pre-release tags (`-alpha.1`, `-beta.7`) are ignored when choosing the latest release, as long as the platform has a stable tag; a series with only pre-releases (today `gen2-*`) is compared as is. The extractor's `latestTag` still counts pre-releases, so running the extractor at an alpha is harmless: drift keeps saying `current`. A tag that matches the platform pattern but has no version (for example `gen2-foo`) makes that platform's row `error` (naming the tag); the other rows are still evaluated and the exit code is 4 after all rows print.

`usage.next.json` is never committed: the 14-day `next` rule is a local-only signal that fires only on a machine that ran `usage-extract --ref main --kind next`. In CI and on a clean checkout the file is absent, `next` is `null` and that rule is silent. A committed `usage.json` must be a release stamp (`kind` `release`); a `next` stamp there is malformed (exit 4). Usage files must be regular files (no symlinks) under 10 MB.

`ageDays` is days since the stamped commit date (not since the last run). It decides the status only when the clone has no release tags: a release that is still the latest (for example iOS `2.7.0`) is never drift, so a daily run does not alarm on it. `--max-age-days` applies to that fallback. The JSON has `schemaVersion`, `asOf`, the thresholds, `exit` and one object per platform (`id`, `status`, `ref`, `date`, `latestTag`, `ageDays`, `next`, and `error` on an `error` row only).

Exit codes: `0` every platform that ran is current, `2` any `newer-release`, `stale-by-age` or `no-usage-file`, `1` usage or config (bad flag, unknown platform, a missing clone with `--only`, a mobile platform with `--remote`, none could run), `4` a malformed stamp, an unreadable usage file or a tag that is not a version. Platforms skipped for a missing clone do not count, unless `--require-all`. `--only <id>` with a missing clone, and `--remote` with a mobile platform, are `1` (never `2`).

**Schedule recipe (documented, not wired).** On the MacBook that holds the mobile clones, once a day:

```bash
for c in ~/Spectrum/*/; do git -C "$c" fetch --tags --quiet; done
node tools/platform-usage/drift.mjs --require-all --format json > drift.json; rc=$?
```

The schedule uses `--require-all`, so a missing mobile clone shows up as exit 2 instead of hiding behind a current web platform. Exit 0: stop. Exit 2: read the rows, run `usage-extract.mjs --only <id>` for each platform that is `newer-release` (for `stale-by-age`, refresh the clone tags or the `next` snapshot) and open a review with the changed `usage.json`; run the AI structure check only when that run prints that the `structureHash` changed. Exit 1 or 4: the schedule or a file is broken, report it.

**Later: the report.** `report.mjs` can read the same JSON (`drift.json`, or call `evaluate` from `lib/drift.mjs`) and print a "usage data freshness" line per platform next to the "as of" block. That is not done here.

## Declared names (`include-names.mjs`)

Writes `platforms/<platform>/include-names.json` (`{"tokens": [...]}`, sorted): the names in the platform's committed `usage.json` that are foundation token legacy keys, read with `dump-legacy-keys` from `--cli`. It is the source of the manifest's `includeNames`.

```bash
node tools/platform-usage/include-names.mjs --cli path/to/design-data          # write (default platform web-components; `--platform react-spectrum` for React Spectrum)
node tools/platform-usage/include-names.mjs --check --cli path/to/design-data  # write nothing; exit 2 when stale
```

Exit codes: 0 written or current, 1 `usage.json` has no `names` array (nothing is written), 2 stale (`--check`). `--dir` points at another platform directory.

## History

`node tools/platform-usage/report.mjs history [--history path] [--date YYYY-MM-DD] [--cli ...]` runs the report and writes its compact metrics as one sorted-key JSON line to `platforms/metrics/history.jsonl` (schema: `platforms/metrics/history.schema.json`). The snapshot key is `--date`, else the repo commit; re-running for the same key replaces that line. The file is validated before it is written. The docs-site page "Platform alignment" renders this file at build time. Both the line and the schema accept additional fields.

The line also records a top-level `figma` object, keyed by Figma file id (`web`, `ios`, `android`): `fileName`, `version`, `lastModified`, `matched`, `valueMismatch`, `multiModeMismatch`, `figmaOnly`, `designDataOnly` (null for iOS and Android), `skipped`, `compared` and `share` (additive; counts are integers from 0 to 1,000,000, `share` 0 to 100, and the validator checks that `compared` is matched plus both mismatch kinds and that `share` is 100 times matched over compared to one decimal). Lines committed before the section existed have none, and the docs page reads n/a for them.

The line also records `shippedSource`, `shippedNames` and `usedSource` per platform (additive; see `platforms/metrics/README.md`). Platforms with no manifest have `null` manifest-derived counts, which the schema allows. Lines committed before `usage.json` became the shipped source measured shipped from the manifest, so their numbers differ from a rerun today.

## Adoption signals (`adoption.mjs`)

Counts how many distinct public GitHub repositories and owners reference design-data, from GitHub's public code search only. Nothing in our tools is instrumented, and the numbers are mentions, not users.

```bash
node tools/platform-usage/adoption.mjs                 # query, rewrite platforms/metrics/adoption.json when counts changed
node tools/platform-usage/adoption.mjs --check         # no writes; exit 0 unchanged, 2 changed
node tools/platform-usage/adoption.mjs --dry-run       # print the would-be file to stdout, write nothing (exit 2 when it differs)
node tools/platform-usage/adoption.mjs --list          # also print the matching repository names to stdout (never committed)
```

Options: `--org <name>` (repeatable, lower-cased, deduped and sorted: append `org:<name>` to every query; see below), `--out <file>` (a plain `.json` file directly inside `platforms/metrics`; traversal, symlinks and other directories are refused), `--date YYYY-MM-DD` (the `queriedAt` stamp, default today UTC), `--max-pages N` (1 to 10, default 10; 100 results per page), `--interval-ms N` (whole milliseconds between requests, default 7000). `--date` must be a real calendar date.

Exit codes: 0 unchanged or written, 2 changed (`--check`, `--dry-run`), 1 usage or config (bad flag, `gh` not installed), 3 network or HTTP (including a rate-limit give-up), 4 malformed response or a malformed committed file (nothing is written).

**Auth.** It shells out to `gh api --hostname github.com -i -X GET search/code`, so it uses the GitHub CLI's existing login and nothing else. Every call names `github.com`, and the child process gets a sanitized environment: `GH_HOST`, `GH_ENTERPRISE_TOKEN`, `GITHUB_ENTERPRISE_TOKEN`, `GH_REPO`, `GH_DEBUG` and `GH_FORCE_TTY` are removed (a `GH_HOST` pointing at an internal GitHub Enterprise would otherwise redirect the search and write internal counts as `github-public`), prompts and the pager are off, and each request is killed after 60 s (exit 3). `GH_TOKEN` and `GITHUB_TOKEN` pass through and are only ever sent to github.com. no token is read, passed, logged or written by this code, and tests assert none reaches any output. GET search endpoints only. Run `gh auth status` first.

**Queries.** Ids and what they look for (`buildQueries` in `lib/adoption.mjs` is the list; each committed entry carries its exact query strings):

| Id                                                                                           | Looks for                                                                                                                                      |
| -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm:<package>` (8)                                                                          | the package name in `package.json`, `package-lock.json`, `pnpm-lock.yaml`, `yarn.lock` (one query per file; repos are unioned across the four) |
| `cli-install`                                                                                | `design-data-cli` in `.github/workflows`, `*.sh`, `Makefile`, `Dockerfile`                                                                     |
| `platform-manifest`                                                                          | `manifest.json` under a `platforms/` path containing `specVersion` and `foundationVersion`                                                     |
| `agent:mcp-json`, `agent:agents-md`, `agent:claude-md`, `agent:cursor-rules`, `agent:skills` | `spectrum-design-data` or `design-data-mcp` in `.mcp.json`, `AGENTS.md`, `CLAUDE.md`, `.cursor/rules`, a `skills` path                         |
| `any`                                                                                        | distinct repositories across the `npm:*`, `cli-install` and `platform-manifest` ids: references to the packages, CLI and manifests             |
| `mentions`                                                                                   | distinct repositories across the `agent:*` ids: text citations or notices that name the project (many are not installs)                        |

The npm packages are `@adobe/design-data-mcp`, `-skill`, `@adobe/design-data` (core), `-spec`, `-wasm`, `@adobe/spectrum-tokens`, `@adobe/spectrum-design-data-mcp` and `@adobe/design-data-agent-mcp`. Bare `design-data` is not used for agent config: it matches unrelated projects. Search tokenizes loosely (`"@adobe/design-data"` also hits `@adobe/design-data-mcp`), so a hit is kept only when its text-match fragments contain the exact name (a hit with no fragments is kept).

Org-less queries are accepted by the search API, so the default scope is every public repository. If GitHub ever starts rejecting them, `--org adobe --org <other>` scopes each query to those orgs; the scope is recorded in the file.

**Counting.** `distinctRepos` and `distinctOwners` dedupe by repository `full_name`, case-insensitively (owner = the part before the slash; `--list` prints lower-case names). `adobe/spectrum-design-data` and any hit the API marks as a fork are excluded (code search leaves forks out by default anyway). `totalCount` is the API's file count summed over the id's queries, own repository included, so it is larger than the repository count. `truncated` is true when fewer results were read than the API's total (the 1,000-result cap, `--max-pages`, an empty or rejected later page) or the API said `incomplete_results`: the counts are then a floor. A response with an invalid repository name, a non-array `text_matches` or a bad `total_count` stops the run with exit 4; a 403 that is not a rate limit (no `Retry-After`, remaining quota, or rate-limit message) stops at once with exit 3 instead of retrying.

**Rate limits.** Code search allows about 10 requests a minute when authenticated. Requests are spaced 7 s apart; a rate-limit 403 or 429 waits for `Retry-After` (seconds or an HTTP date) or the `x-ratelimit-reset` time, else 15 s doubling, up to five tries, and a wait over 120 s stops with exit 3. A full run is about 45 requests and takes five to six minutes.

**Output.** `platforms/metrics/adoption.json` (schema `platforms/metrics/adoption.schema.json`, validated before every write and on read). It holds counts only; names go to stdout with `--list`. Shape: `{ schemaVersion, sources: [ { source: "github-public", scope, queries: { <id>: { distinctRepos, distinctOwners, totalCount, truncated, queriedAt, queries } } } ] }`. `sources` is an array so a second source (the internal GitHub Enterprise org, anonymized counts) can be added later without a schema break: a run replaces only the `github-public` entry and keeps any other. A write goes to a random-named temp file created exclusively, then a rename, so a crash leaves the committed file intact; a symlink, a directory or a file over 1 MB in its place is refused (exit 4). A file is rewritten only when a count, flag or query string changes (`queriedAt` alone does not), so a rerun on identical API results is byte-identical.

**Schedule (documented, not wired).** Monthly, on the MacBook where `gh` is logged in:

```bash
node tools/platform-usage/adoption.mjs --check; rc=$?
if [ $rc -eq 2 ]; then node tools/platform-usage/adoption.mjs; elif [ $rc -ne 0 ]; then exit $rc; fi
```

Then review the diff and open a PR with the changed file.

**Feeding the history later.** Not done here, and `history.schema.json` is unchanged. A later step can add an optional top-level `adoption` object to a history line (`{ source, queriedAt, distinctRepos, distinctOwners }` taken from the `any` entry); the history schema already allows additional properties, so it needs no schema break.

**Reading the numbers.**

* `any` is a **floor**, not a census: default branch only, forks excluded, files over 384 KB skipped, indexing lag, 1,000 results per query, and other `adobe/*` repositories still count. It is the number to quote for "references to the packages, CLI or manifests", never for use.
* It is dominated by the older `@adobe/spectrum-tokens` package. In the first run (2026-12-06) 20 of the 22 `any` repositories came from it; the newer design-data packages had 0 or 1 repository each (`@adobe/design-data-spec` 1, the other six packages 0), `cli-install` 0 and `platform-manifest` 1. So the headline overstates adoption of the new tools: read the per-id rows, and treat `npm:@adobe/spectrum-tokens` as the legacy package and every other `npm:*` id as the current ones.
* `mentions` is text citations (NOTICE files, awesome-lists, articles that name the project). It must not be quoted as adoption.

**Limits of public code search.** It indexes the default branch only, with a lag of hours to days; it skips forks and files over 384 KB (most large lockfiles); each query returns at most 1,000 results; matching is token-based, not a regex; and private repositories and other forges are invisible. Repositories that vendor, rename or bundle the packages are missed.

**What this does not measure.** Use. A repository that lists a package, a manifest or a skill may never run it, and one that runs it from a private repo, a monorepo lockfile over the size limit, a fork or a non-default branch is not seen. The `agent:*` ids are kept out of `any` and counted as `mentions`, and many are citations or copied notices rather than installs. People who use the CLI, MCP server or data without committing a reference (a one-off `npx`, a download) leave no trace. Counts of distinct repos are not counts of people or teams, and an owner can be a person or an organization. npm download counts are a floor at best and are out of scope: weekly counts spread evenly across versions suggest mirrors or CI rather than people.
