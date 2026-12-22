# Dataset layout

**Spec version:** `1.0.0-draft` (see [Overview](index.md))

This document defines the normative **directory layout** of a conformant design-data **dataset**: which directories are required, which are optional but registered, how files in each directory are named and validated, how tooling **discovers** a dataset on disk, and the optional root **descriptor** a dataset MAY carry.

A **dataset** is a directory tree that holds design tokens and the optional catalogs (components, fields, mode sets, registry vocabulary) that describe them. The Spectrum foundation dataset lives at `packages/design-data/`, but any design system MAY publish a dataset in this layout.

## Directory layout

A dataset is rooted at a single **dataset root** directory. The following table defines the directories tooling recognizes:

| Directory     | Status                | Contents                                                             | Schema                                                            |
| ------------- | --------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `tokens/`     | **Required**          | Cascade-format token files, named `*.tokens.json`.                   | [`cascade-file.schema.json`](../schemas/cascade-file.schema.json) |
| `components/` | Optional (registered) | One component declaration per `*.json` file.                         | [`component.schema.json`](../schemas/component.schema.json)       |
| `fields/`     | Optional (registered) | Name-object field declarations, one or more `*.json` files.          | [`field.schema.json`](../schemas/field.schema.json)               |
| `mode-sets/`  | Optional (registered) | Mode set declarations, one per `*.json` file.                        | [`mode-set.schema.json`](../schemas/mode-set.schema.json)         |
| `registry/`   | Optional (registered) | Registry value collections (vocabulary), one or more `*.json` files. | [`registry-value.json`](../schemas/registry-value.json)           |
| `guidelines/` | Optional (registered) | One guideline document per `*.json` file.                            | [`guideline.schema.json`](../schemas/guideline.schema.json)       |
| `icons/`      | Optional (registered) | One icon set (path geometry keyed by icon id) per `*.json` file.     | [`icon-set.schema.json`](../schemas/icon-set.schema.json)         |

**NORMATIVE:** A conformant dataset **MUST** contain a `tokens/` directory holding at least one `*.tokens.json` file. A dataset with no `tokens/` directory, or a `tokens/` directory containing no `*.tokens.json` file, is **not** conformant.

**NORMATIVE:** When a **registered** directory name (`components/`, `fields/`, `mode-sets/`, `registry/`) is present, the files it contains **MUST** validate against the schema named above. Tooling validating a dataset **MUST** validate the files in every registered directory that is present.

**RECOMMENDED:** A registered directory that exists **SHOULD** contain at least one conformant `*.json` file. An empty registered directory is permitted but **SHOULD** produce a warning, since it usually indicates incomplete data rather than intent.

**NORMATIVE:** Directory names not listed above carry no special meaning and are ignored by dataset-layout validation. Tooling **MUST NOT** treat an unrecognized sibling directory as an error.

### File-naming patterns

| Directory     | Pattern            | Notes                                                                          |
| ------------- | ------------------ | ------------------------------------------------------------------------------ |
| `tokens/`     | `**/*.tokens.json` | May be nested in subdirectories; only `*.tokens.json` files are token sources. |
| `components/` | `*.json`           | One declaration per file.                                                      |
| `fields/`     | `*.json`           | The catalog MAY be split across multiple files.                                |
| `mode-sets/`  | `*.json`           | One declaration per file.                                                      |
| `registry/`   | `*.json`           | One value collection per file.                                                 |
| `guidelines/` | `*.json`           | One declaration per file.                                                      |
| `icons/`      | `*.json`           | One set per file; by convention named after its `set` (`ui.json`).             |

## Dataset discovery

Tooling that operates on "the current dataset" (rather than an explicit path) **MUST** resolve the dataset root using the following precedence. The first match wins; later tiers are only consulted when an earlier tier does not resolve a value.

1. **Explicit override** — a path passed directly by the caller (CLI positional argument or `--*-path` flag, environment variable). Explicit overrides always win.
2. **Config file** — a `.design-data.toml` discovered by walking **up** the ancestor chain from the working directory. A `[source]` block names where the foundation dataset comes from: `type = "path"` (a dataset root resolved relative to the config file's directory) or `type = "github"` (a repo pinned by exactly one of `tag`, `branch`, or `sha`, fetched as a release tarball over HTTPS). Layer 2 platform manifests are configured outside `[source]` via named `[platforms.<id>]` entries (with optional `default_platform`) or the legacy single top-level `manifest` key; see [Platform manifest profiles](#platform-manifest-profiles). This is the explicit, portable way to point a project at a dataset outside its own tree.
3. **In-repo probing** — when running inside a monorepo checkout, probe for the standard layout relative to the working directory (`packages/design-data/tokens` and one level up). This preserves the in-repo workflow with zero configuration.
4. **Embedded snapshot** — when no dataset is found on disk, tooling MAY fall back to a snapshot of the foundation dataset embedded in the binary, materialized to a local cache directory.

**NORMATIVE:** The required directory (`tokens/`) and registered optional directories are resolved **relative to the dataset root** determined above. A discovery tier that resolves a dataset root **MUST** look for `tokens/`, `components/`, `fields/`, `mode-sets/`, `registry/`, `guidelines/`, and `icons/` directly under that root.

The reference implementation of this algorithm lives in the SDK at `sdk/core/src/data_source/mod.rs` (`resolve`, `from_root`, and `probe_cwd`).

### Platform manifest profiles

In `.design-data.toml`, Layer 2 platform manifests are configured at the project level (independent of `[source]`) in one of two ways:

- **`[platforms]` with optional `default_platform`** (for repositories that configure one or more named platforms side by side). Each entry under `[platforms]` maps a platform id to either a local `manifest.json` path (resolved relative to `.design-data.toml` unless absolute) or a remote GitHub pin (`repo`, plus exactly one of `tag`, `branch`, or `sha`, and optional `manifest_path` defaulting to `"manifest.json"`):

  ```toml
  default_platform = "react-spectrum"

  [platforms]
  react-spectrum = "platforms/react-spectrum/manifest.json"

  [platforms.ios]
  repo = "owner/spectrum-ios-design-data"
  tag = "v1.0.0"
  manifest_path = "manifest.json"
  ```

- **Legacy top-level `manifest` key** (supported indefinitely for single-manifest repositories):

  ```toml
  manifest = "platforms/ios/manifest.json"
  ```

When selecting a manifest, `--manifest <FILE>` takes precedence over both forms, followed by `--platform <id>`, the `DESIGN_DATA_PLATFORM` environment variable, `default_platform`, and finally the legacy top-level `manifest` key. See `sdk/core/src/data_source/mod.rs` (`resolve_platform_manifest`) for the exact implementation.

## Root descriptor

A dataset **MAY** carry a root **descriptor** to make its structure and target spec version explicit. Two forms are recognized:

* **`.design-data.toml`** — a project-level config (TOML) that primarily declares where the dataset lives (`[source]`) and cache overrides. It is consumed during [discovery](#dataset-discovery) tier 2.
* **`dataset.json`** — an OPTIONAL JSON descriptor placed at the dataset root that **MAY** declare which optional directories are present, pin the spec version the dataset targets, and override default discovery paths. It **MUST** conform to [`dataset.schema.json`](../schemas/dataset.schema.json) (canonical `$id`: `https://opensource.adobe.com/spectrum-design-data/schemas/v0/dataset.schema.json`).

A `dataset.json` **MAY** carry `layoutRevision`, an integer naming the visual layout revision its recipes were authored against (see [Component visuals](component-visuals.md)). A renderer whose own revision differs **SHOULD** warn, because the same recipe can lay out differently. A dataset without the field is revision 0.

A `dataset.json` **MAY** carry `requires.cli`, the oldest design-data CLI that can read the dataset correctly, as an exact version (`"0.40.0"`), not a range. A dataset can say what it needs, not what future CLIs will do, so there is no maximum; a layout change that breaks older engines is covered by `layoutRevision`. The CLI is 0.x, where a minor release can break, so "this CLI or newer" is a promise about the floor only. A CLI older than `requires.cli`, or whose layout revision is older than `layoutRevision`, **MUST NOT** read the dataset without being told to: the `design-data` CLI exits with an error, and `--ignore-data-requirements` (command line only, never a config file) reads it anyway and warns on every run. A dataset without `requires` asks for nothing, so data released before the field existed is not checked.

**NORMATIVE:** Neither descriptor is required. A dataset with a conformant `tokens/` directory and no descriptor is fully conformant. When a `dataset.json` is present it **MUST** validate against `dataset.schema.json`, but its absence **MUST NOT** be treated as an error.

## Structural validation

**NORMATIVE:** Validators implementing rule **`SPEC-044`** (`dataset-structure`) **MUST** report an **error** when a dataset path lacks a `tokens/` directory containing at least one `*.tokens.json` file. The check **MUST** fire **before** token- and component-level rules so that downstream rules can assume the dataset structure is present, and so that an incomplete dataset produces a clear "dataset structure is incomplete" diagnostic rather than a cascade of confusing per-file errors.

**RECOMMENDED:** Validators implementing `SPEC-044` **SHOULD** emit a **warning** when a registered optional directory is present but contains no conformant `*.json` file. See `rules/rules.yaml` for the full rule definition.

## Record extensions

**NORMATIVE:** A token, relationship, component, mode-set, field or registry-value record **MAY** carry an `$extensions` object (the DTCG convention) for vendor or tool state, such as editor-only data that must survive a round trip.

* Every key **MUST** be a reverse-DNS namespace (`com.adobe.spectrum-studio`), matching `^[a-z][a-z0-9-]*(\.[a-z0-9-]+)+$`. Values are any JSON. The schemas enforce the key shape; there is no validation rule.
* Validators, renderers, resolvers and exporters **MUST NOT** read or interpret it. It is not part of record identity.
* Tools **MUST** preserve it untouched when they move, promote or apply a record, and a manifest copies it with the record (state, not history).

## References

* [#1114 — Define normative dataset-directory layout and add SPEC-044 structural pre-check](https://github.com/adobe/spectrum-design-data/issues/1114)
* [#1113 — Consolidate Spectrum design data into a single package](https://github.com/adobe/spectrum-design-data/pull/1113)
* [#714 — Design Data Specification (umbrella)](https://github.com/adobe/spectrum-design-data/discussions/714)
* [#715 — Distributed Design Data Architecture](https://github.com/adobe/spectrum-design-data/discussions/715)
