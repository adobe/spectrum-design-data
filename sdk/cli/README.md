# [**@adobe/design-data**](https://github.com/adobe/design-data)

CLI tool for working with [Adobe Spectrum](https://spectrum.adobe.com) design tokens and component schemas.

## Install

**Homebrew (macOS):**

```sh
brew tap adobe/spectrum-design-data https://github.com/adobe/spectrum-design-data
brew install adobe/spectrum-design-data/design-data
```

Homebrew is the supported install for now. Native installers for other
operating systems are future work.

> The `@adobe/design-data` npm package is JS/wasm library glue, not the CLI —
> `npm install -g @adobe/design-data` does **not** install the `design-data` command.

## Usage

```sh
# Get a structural overview of the Spectrum dataset (great for AI agent sessions)
design-data primer --format json

# Query tokens by name or property
design-data query "property=color*"

# `query` prints a compact result by default: name, resolved value, uuid, component and
# property, at most 25 matches (a note says when output was truncated). Raise the cap with
# --limit N. `--detail full` prints the complete record output, unlimited unless --limit is set.
design-data query --filter "component=button" --detail full

# Get AI-powered token suggestions for a given intent
design-data suggest "primary background color"

# Show a token's specificity and its narrower/broader same-property tokens
design-data refinements neutral-subdued-content-color-hover

# Resolve a token's value for a given mode-set context
design-data resolve color-background-layer-1 --color-scheme light

# Print a component schema
design-data component button

# Validate a design-data directory
design-data validate ./my-tokens

# Propose contexts for live relationship records that have none (SPEC-092), into a
# review file. Never writes the dataset; prints how well each tier matches the
# existing human contexts.
design-data suggest-context --out /tmp/context-review.json [--exclude-typography] [COMPONENT...]

# Export a component spec sheet: JSON (default, the component-spec-sheet model) or Markdown
# (the same sheet for tickets, PRs and AI tooling). With --all, --format markdown writes
# <component>.md files next to index.json.
# Markdown omits what only a tool needs (scenes, render callout markers, per-row source, token
# uuids, block record counts, specVersion, datasetRevision); the JSON output carries them.
design-data spec-sheet action-button --format markdown -o action-button.md
```

## Read-only value-resolution batches

`design-data resolve-values` reads a JSON batch from standard input. It does not
load an embedded dataset, apply a platform manifest, or write files. Reporting
adapters supply the records and declared mode contexts explicitly.

```sh
design-data resolve-values < comparison-input.json
```

The input has `records`, `modeSets`, and `queries` arrays. Each record contains `id`, `source`,
and a canonical token object in `raw`. Each query contains the record `id` and a
`context` object, such as `{"colorScheme":"dark","contrast":"regular"}`.
Optional `selectConcept: true` selects the context-appropriate sibling of the
starting record's concept; by default the starting record is exact.
Each mode-set declaration supplies `name`, `modes`, and `default`; a mode is a
string or a `{ "name": ..., "uuid": ... }` object, as in dataset mode sets.

The JSON result has one entry per query: `id`, `selectedId`, `label`, `context`,
`value`, `chain`, and `issue`. Concept selection uses the core cascade resolver:
filter incompatible contexts, then apply declared-default specificity. UUID
references retain exact targets. Unavailable targets, cycles, duplicate ids or
UUIDs, null values, ambiguous siblings, and missing or incompatible contexts
return a null value and a diagnostic; tied or incomplete selections also return
a null `selectedId` and `label`. When `modeSets` is not empty, a context axis or
mode it does not declare is a diagnostic. They never substitute an arbitrary
value. The command always prints JSON to standard output and reads only
standard input. Malformed batches fail the command with a nonzero exit status.

## Configuration

Drop a `.design-data.toml` in your project root to point at a specific dataset version:

```toml
[source]
type = "github"
repo = "adobe/spectrum-design-data"
tag = "@adobe/spectrum-tokens@14.11.0"
```

Without configuration, the embedded Spectrum snapshot is used automatically (offline, zero-setup).

To apply a platform manifest, register it under `[platforms]` and select it with
`--platform <id>` (after the subcommand), `DESIGN_DATA_PLATFORM`, or
`default_platform`. `design-data catalog export --out DIR` writes the
platform-merged component and guideline catalogs. A project that commits generated
output can pin the CLI with a top-level `cli_version = ">=0.36.5, <0.38.0"`.
`design-data platform doctor` checks a platform repo's whole setup in one go.
`design-data platform diff <id>` shows what the manifest changes, and
`design-data platform apply <id> --out <dir>` writes the applied dataset. See
[Configuring design-data for your platform](https://opensource.adobe.com/spectrum-design-data/articles/configuring-design-data-for-your-platform/).

## License

Apache-2.0 — see the [project repository](https://github.com/adobe/spectrum-design-data) for details.

<!-- capabilities:start (generated by tools/design-data/scripts/capabilities.js) -->

## Which surface to use

Use the native `design-data` CLI for local work: authoring, anything that writes files, and platform moves. Use `@adobe/design-data-wasm` when the code runs in a web experience, or when a Node process only reads (query, resolve, validate, diff, render) in process. The CLI ships as GitHub release binaries and a Homebrew formula, not on npm. The npm packages (`@adobe/design-data-wasm`, `@adobe/design-data`, `@adobe/design-data-mcp`, `@adobe/spectrum-design-data-mcp`) run wasm in process; `@adobe/design-data-agent-mcp` also spawns the native CLI for authoring and writes. Install the CLI with `brew tap adobe/spectrum-design-data https://github.com/adobe/spectrum-design-data && brew install adobe/spectrum-design-data/design-data`. A project that commits generated output should pin it with a top-level `cli_version` range in its config, and an entry marked "since X" needs CLI or wasm X or newer.

| Capability          | Native CLI                                                                                                                              | wasm                                                                                     |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| validate            | `design-data validate` (since 0.12.0)                                                                                                   | `Dataset.validate` (since 0.4.2)                                                         |
| diff                | `design-data diff` (since 0.12.0); `design-data platform diff` (since 0.64.1)                                                           | `Dataset.diff` (since 0.4.2); `Dataset.diffPlatform` (since 0.50.0)                      |
| apply               | `design-data platform apply` (since 0.64.1)                                                                                             | `Dataset.applyPlatform` (since 0.12.0); `Dataset.applyPlatformChecked` (since 0.49.0)    |
| promote-demote-move | `design-data platform promote` (since 0.64.2); `design-data platform demote` (since 0.64.2); `design-data platform move` (since 0.64.3) | No. Writes files; use the CLI.                                                           |
| resolve-values      | `design-data resolve-values` (since 0.64.3)                                                                                             | `ValueResolver.resolveValues` (since 0.51.0)                                             |
| render              | `design-data render` (since 0.14.0)                                                                                                     | `Dataset.renderComponentSvg` (since 0.20.0); `Dataset.renderComponentPng` (since 0.21.0) |
| doctor              | `design-data platform doctor` (since 0.49.0)                                                                                            | No. Reads the local filesystem and git state; use the CLI.                               |

<!-- capabilities:end -->
