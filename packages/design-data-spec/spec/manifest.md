# Platform manifest

**Spec version:** `1.0.0-draft` (see [Overview](index.md))

This document defines the **platform manifest**: how a platform implementation repository declares its relationship to **foundation** design data — version pin, inclusion filters, typed overrides, and extensions.

## Glossary of manifest kinds

"Manifest" is used loosely in the CLI, the wasm API and older docs. This glossary fixes the names. There are three kinds, one per cascade layer.

| Kind       | Layer | Document                                               | Tooling today                                                       |
| ---------- | ----- | ------------------------------------------------------ | ------------------------------------------------------------------- |
| foundation | 1     | The foundation dataset (tokens, components)            | `validate`, `query`, `render`                                       |
| platform   | 2     | One platform manifest (`manifest.json`, this document) | See [Which names act on which kind](#which-names-act-on-which-kind) |
| product    | 3     | A [product context](product-context.md) document       | None. No command or API reads or validates it yet.                  |

* **Implementation is not a kind.** `extensions/implementations/` is a section of a platform manifest (see [`extensions/` directory](#extensions-directory)), as are `extensions/fields/`, `extensions/mode-sets/` and `extensions/registry/`.
* **Proposed is a qualifier, not a kind.** Any kind can be proposed: a change to it that is not yet adopted, stated against a base ref. The intended base ref is a git revision or a file under `docs/proposals/`. Only the file form ships: today `--proposal` on `platform promote`, `demote` and `move` takes a file under `docs/proposals/` and nothing else. There is no fourth or fifth kind.

### Two meanings of "platform"

1. **One platform manifest**: the Layer 2 document of a single platform, named by its `platform` id. `platform apply`, the wasm `applyPlatform` and `--platform <id>` mean this.
2. **The cascade layer**: Layer 2 as a whole (`Layer::Platform` in `sdk/core/src/graph.rs`), as opposed to Foundation (1) and Product (3).

When a sentence says "platform" without a layer or an id, read it as meaning 1.

### Which names act on which kind

| Name                                                                                                    | Acts on                                                            |
| ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `design-data validate-manifest`                                                                         | One platform manifest (`--manifest`, `--peer` for other platforms) |
| `diagnoseManifest`, `diagnosePlatformManifest` (wasm)                                                   | One platform manifest                                              |
| `applyPlatform`, `applyPlatformChecked`, `applyPlatformManifest`, `applyPlatformManifestChecked` (wasm) | A platform manifest applied to the loaded foundation               |
| `diffPlatform`, `diffPlatformManifest` (wasm)                                                           | A platform manifest against the foundation                         |
| `design-data platform list`, `show`, `doctor`, `diff`, `apply`                                          | Configured `[platforms.<id>]` manifests                            |
| `design-data platform promote`                                                                          | A record moves from a platform manifest to the foundation          |
| `design-data platform demote`                                                                           | A record moves from the foundation to a platform manifest          |
| `design-data platform move`                                                                             | A record moves between two platform manifests                      |

No name in this table acts on a product context document.

A platform diff reports a token the manifest adds as one `added` row whose `fields` list one row per leaf field the token sets (`value`, `$ref`, `name.<key>` and the rest, never `uuid`), each with no original value and the new value as `new_value`, the shape an override's rows have. A removed token keeps an empty `fields` list.

Published names stay. If a name is renamed later, the old name remains as a deprecated alias for two minor releases.

## Capability matrix

The manifest supports a fixed, enumerated set of operations against the foundation — it does **not** allow overriding, aliasing, or removing arbitrary foundation artifacts. Support is concentrated on tokens; translations and schemas have no manifest-level override mechanism at all.

| Operation                                                 | Supported?                                                   | Field                                                         | Applies to                                   |
| --------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------- | -------------------------------------------- |
| Remove / exclude                                          | Yes                                                          | `exclude`                                                     | Tokens only                                  |
| Include / whitelist                                       | Yes                                                          | `include`                                                     | Tokens only                                  |
| Include by name (ship only what is listed)                | Yes                                                          | `includeNames`                                                | Tokens and relationships                     |
| Override value (type-preserving)                          | Yes                                                          | `overrides[].value`                                           | Tokens only                                  |
| Override → re-alias                                       | Yes                                                          | `overrides[].$ref`                                            | Tokens only                                  |
| Rename a token (same `uuid`)                              | Yes                                                          | `overrides[].name`                                            | Tokens only                                  |
| Deprecate a token on one platform                         | Yes                                                          | `overrides[].deprecatedIn`, `deprecatedComment`, `replacedBy` | Tokens only                                  |
| Add new tokens (may alias via `$ref`)                     | Yes                                                          | `extensions/tokens/`                                          | Tokens                                       |
| Add / replace components                                  | Yes                                                          | `extensions/components/`                                      | Components                                   |
| Add / replace field declarations                          | Yes                                                          | `extensions/fields/`                                          | Fields                                       |
| Add / replace guideline documents                         | Yes                                                          | `extensions/guidelines/`                                      | Guidelines                                   |
| Declare / replace platform-local mode set                 | Yes                                                          | `extensions/mode-sets/`                                       | Mode sets                                    |
| Add / remove / retarget a single mode; remove a set       | Yes                                                          | `extensions/mode-sets/` (`op`)                                | Mode sets                                    |
| Add relationships/CTRs; override/remove by `uuid`         | Yes                                                          | `extensions/relationships/`                                   | Relationships (CTRs)                         |
| Add / remove naming exceptions                            | Yes                                                          | `namingExceptions`                                            | Naming validation                            |
| Annotate existing terminology (cannot add new ids)        | Yes                                                          | `extensions/platform-extensions/`                             | Existing registry ids or modes               |
| Add terms to an existing registry                         | Yes                                                          | `extensions/registry/`                                        | Registries the implementation knows          |
| Upsert / remove own implementation mappings               | Yes                                                          | `extensions/implementations/`                                 | Component `implementations`                  |
| Add / replace a component's visual recipe                 | Yes (loaded into the graph; `render` and `site` read it)     | `extensions/visuals/`                                         | Visual recipes                               |
| Record where the platform cannot match a recipe           | Yes (loaded and validated; no renderer reads it)             | `extensions/deviations/`                                      | Component, part, property, state or option   |
| Alias a foundation component name to a platform component | Field and SPEC-081 enforced; renderers apply it              | `componentAliases`                                            | `render`, `site`, WASM render, recipe lookup |
| Restrict allowed mode-set values                          | Yes                                                          | `modeSetRestrictions`                                         | Mode sets                                    |
| Reformat name serialization                               | Schema-declared only, not yet applied by the reference SDK   | `formatting`                                                  | Token name strings                           |
| Override/remove/alias translations                        | No                                                           | —                                                             | —                                            |
| Override Layer-1 schemas                                  | No (decided; see [spike](manifest-schema-override-spike.md)) | —                                                             | —                                            |

## Manifest document

A manifest **MUST** conform to [`manifest.schema.json`](../schemas/manifest.schema.json) (canonical `$id`: `https://opensource.adobe.com/spectrum-design-data/schemas/v0/manifest.schema.json`).

## Required fields

| Field               | Type   | Description                                                                                                                                                                                               |
| ------------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `specVersion`       | string | **MUST** be `1.0.0-draft` for documents targeting this draft.                                                                                                                                             |
| `foundationVersion` | string | Pin to a released foundation version (semver or tag string). Spectrum platforms use the canonical package tag `@adobe/spectrum-design-data@<version>`, not the generated legacy `@adobe/spectrum-tokens`. |

## Optional fields

| Field                 | Type             | Description                                                                                                                                                                                                 |
| --------------------- | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `platform`            | string           | Machine-readable platform implementation id (e.g. `"react-spectrum"`, `"web-components"`, `"ios"`), matching an id in the platform-implementations registry. See [Identity fields](#identity-fields) below. |
| `platformVersion`     | string           | Human-readable description of the platform implementation, e.g. `"React Spectrum 3.x"`. Distinct from `foundationVersion`.                                                                                  |
| `repository`          | string           | URL of the repository that owns (or will eventually own) this platform manifest.                                                                                                                            |
| `include`             | array of string  | Semantic **queries** selecting subsets of foundation tokens to materialize.                                                                                                                                 |
| `includeNames`        | object or string | Token legacy keys and relationship uuids the platform ships; see [`includeNames`](#includenames).                                                                                                           |
| `exclude`             | array of string  | Queries removing tokens from the included set.                                                                                                                                                              |
| `overrides`           | array of object  | Typed overrides; each entry **MUST** preserve the target token’s **value type**.                                                                                                                            |
| `extensionsDir`       | string           | Path (relative to the manifest) to the platform's `extensions/` directory. Default: `"extensions"`. See [`extensions/` directory](#extensions-directory) below.                                             |
| `namingExceptions`    | object           | Platform-local overlay on the base naming-exceptions set: names to add and/or remove for this platform's naming validation.                                                                                 |
| `formatting`          | object           | Rules for serializing structured name objects into platform-specific token name strings.                                                                                                                    |
| `componentAliases`    | object           | Maps a foundation component name to a component the platform declares. See [`componentAliases`](#componentaliases).                                                                                         |
| `modeSetRestrictions` | object           | Mode set restrictions for this platform; see [Mode Sets — Platform restrictions](mode-sets.md#platform-restrictions).                                                                                       |
| `$extensions`         | object           | Optional namespaced tool data on the manifest root; see [Manifest extensions](#manifest-extensions).                                                                                                        |

### Manifest extensions

**NORMATIVE:** The manifest root, each `overrides[]` entry and each `modeSetRestrictions` entry **MAY** carry an `$extensions` object, with the same rules as [record extensions](dataset-layout.md#record-extensions): every key **MUST** be a reverse-DNS namespace (`^[a-z][a-z0-9-]*(\.[a-z0-9-]+)+$`), and the engine and every conforming implementation **MUST** ignore the content and **MUST NOT** fail on a reverse-DNS key it does not know. A tool **MAY** validate its own keys. `includeNames`, `namingExceptions`, `formatting`, `componentAliases` and `extensions/*` fragments stay closed: a tool marks those at the root.

### `include` / `exclude`

**NORMATIVE:** Each entry **MUST** be a non-empty string that parses as a valid query expression per [Query](query.md). A manifest query is more permissive than the general query language in one way: a key **MAY** be any field of the token name object (`colorFamily`, `scaleIndex`, `object`, and so on), not only the [supported query keys](query.md#supported-keys). A name field matches exactly like the listed keys: the same operators, the same glob, the same case-sensitive comparison, and a numeric value compares as its decimal text. The same holds for an [`overrides`](#overrides) `target` written as a query.

**NORMATIVE:** A key that is neither a supported query key nor a field carried by the name object of some token in the foundation dataset, taken before `include` and `exclude` apply (or declared in the fields catalog) is a Layer 2 conformance error (SPEC-039 `manifest-query-parseable`), and an implementation applying the manifest **MUST** fail with an error naming the key rather than treat it as matching nothing. An entry that fails to parse is the same error.

See [Query — Formal grammar](query.md#formal-grammar) for the EBNF and [Query — Supported keys](query.md#supported-keys) for the general key list.

> **Migration note (from earlier `1.0.0-draft` revisions):** Prior revisions instructed implementations to treat manifest query values as opaque identifiers. That clause is lifted as of this revision. Any manifest that uses non-query strings in `include`/`exclude` must be updated to use valid query notation; the SPEC-039 rule reports column-level parse errors to guide migration.

### `includeNames`

A platform that ships a small part of the foundation can list what it ships instead of excluding what it does not. A record the foundation adds later then stays out of the platform until the platform names it.

```json
{
  "specVersion": "1.0.0-draft",
  "foundationVersion": "1.0.0",
  "platform": "example",
  "includeNames": {
    "tokens": ["button-background-color", "button-color"],
    "relationships": ["5ba88741-0552-5c3a-a729-1f772241514b"]
  }
}
```

`includeNames` is an object with two optional arrays, or a string: a path, relative to the manifest, to a JSON file holding that same object (a long list reads better as a file).

* **`tokens`** are token **legacy keys**, the flat key a token has in legacy output and in `legacyKey` ([Taxonomy — Default serialization](taxonomy.md#default-serialization-legacy-format)). One name selects every record that has that key, so its `desktop` and `mobile` and its color-scheme and contrast variants stay together. The platform manifests today select with name-field queries, which have no flat form; the legacy key is the only flat name a token has.
* **`relationships`** are relationship record `uuid`s. A relationship record has no name; `uuid` is the identity that `extensions/relationships/` `override` and `remove` already use. A foundation relationship without a `uuid` cannot be named, so it is dropped when `relationships` is present.

**NORMATIVE:** Presence narrows. When `includeNames.tokens` is present, only tokens whose legacy key is listed stay. When `includeNames.relationships` is present, only foundation relationships whose `uuid` is listed stay. An absent array narrows nothing; an empty array keeps nothing. The two arrays narrow independently.

**NORMATIVE:** `includeNames` applies after `include` and before `exclude`, so a token must pass both `include` and `includeNames`, and `exclude` still removes from what is left. Overrides and `extensions` apply afterward and see only the narrowed set; relationships a platform adds in `extensions/relationships/` are never narrowed, and an `override` or `remove` there targets the narrowed set.

**NORMATIVE:** Names are checked against the foundation set as it is before `include`, `exclude` or any override. A name that matches nothing is a Layer 2 conformance error (SPEC-133 `manifest-include-name-matches`), and an implementation applying the manifest **MUST** fail with an error naming it, so a typo or a renamed record is caught. A name that matches a record `include` or `exclude` then removes is not an error.

**NORMATIVE:** Each array **MUST** hold distinct, non-empty strings, and the object **MUST NOT** have keys other than `tokens` and `relationships`. An implementation **MUST** fail with an error that names the duplicate (or the names file, for the file form). For the file form, the path **MUST** be relative, **MUST NOT** contain `..`, and **MUST** resolve (after following symbolic links) to a location inside the platform directory.

**Converting from `exclude`.** `design-data platform names [id]` prints the applied names as JSON in the `includeNames` shape. It lists foundation names only: tokens and relationships the platform adds in `extensions/` are never narrowed and are not names to include (SPEC-133 would reject them). A platform converts by writing that output to a file, replacing its name-level `exclude` entries and relationship `remove` ops with `"includeNames": "<file>"`, and running the command again: the two outputs **MUST** be identical. An `extensions/relationships` `override` whose target the names no longer list targets a record that is gone, which is an error (MANIFEST-004): drop the override, or keep it and add its target uuid to `includeNames.relationships`. Mode-level excludes such as `colorScheme=wireframe` stay in `exclude`, because one name keeps all of a token's variants.

### `overrides`

Each override object **MUST** include enough information to identify a target token and supply a replacement **value**, a replacement **$ref** compatible with the target’s type, a new **name** ([renaming a token](#renaming-a-token)), or a rename together with one of the other two. It **MAY** instead, or also, [deprecate the token](#overriding-a-tokens-lifecycle) with `deprecatedIn`, `deprecatedComment` and `replacedBy`. An entry **MUST NOT** carry both `value` and `$ref`. It **MAY** also carry [`reason` and `basis`](#canonical-form).

**NORMATIVE:** Overrides **MUST NOT** change the resolved type of the token (aligns with [Cascade — type safety](cascade.md)).

#### Application order

**NORMATIVE:** An implementation **MUST** apply a manifest in this order: `include`, then `includeNames`, then `exclude`, then component renames ([renaming a component](#renaming-a-component)) and mode-set renames ([renaming a mode set](#renaming-a-mode-set)), then `overrides` (an entry's `value`, `$ref` and `name` together, entries in file order), then `extensions` tokens. The `extensions` registry terms are applied before all of these. Overrides apply before the other `extensions` and the platform records that follow them: components, implementations, visuals, platform extensions, relationships and deviations. Overrides therefore see only tokens that survived `include`, `includeNames` and `exclude`, under the names a component or mode-set rename left, and a token removed by `exclude` is not restored by an override that targets it.

**NORMATIVE:** An `overrides` entry whose target matches no token at that point has no effect. A validator **SHOULD** report it as a warning (SPEC-132 `manifest-override-matches-a-token`), most often a target that `exclude` or `includeNames` removed.

An override **replaces** the foundation record for that platform's graph: the replacement keeps the target's key and `uuid`, sits at the **platform** layer, and keeps every other field of the original record (`$schema`, `$valueType`, `lifecycle`, `description`, `conceptId`, and so on). Only `value`, `$ref`, `name` and the [lifecycle fields below](#overriding-a-tokens-lifecycle) change; an override that supplies `$ref` removes `value`, and one that supplies `value` removes `$ref`. The foundation package on disk is untouched. [Query](query.md) returns one record per token, and [`resolve` / `resolve_property`](cascade.md) still apply `Foundation < Platform < Product` precedence, so a platform override beats the foundation value and a product override beats both.

**Provenance.** A replaced record carries two in-memory markers so tooling can tell where it came from:

| Field            | Value                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `overriddenBy`   | `{ "platform": "<manifest platform>" }` when the manifest sets `platform`; otherwise `{ "manifest": "manifest.json" }` (the literal file name; the manifest's real path is not recorded).                                                                                                                                                                                                                                                                    |
| `overriddenFrom` | `{ "value": <foundation value> }` or `{ "$ref": <foundation $ref> }`, plus `"name": <foundation name object>` when the entry renames the token (and only that key when it renames without changing the value). The first override's history is kept, so it is always the foundation value, even when a token is overridden more than once (in a manifest that breaks the [one-entry-per-target rule](#canonical-form) the last override wins for the value). |

These markers exist only on the platform's in-memory records. They are not written to token files and are **not** serialized in legacy output.

#### Overriding a token's lifecycle

An `overrides[]` entry **MAY** set `deprecatedIn`, `deprecatedComment` and `replacedBy` on the foundation token it targets. They land in the applied record's `lifecycle` object, next to the foundation's other lifecycle fields; they carry the meaning and format they have in the [token schema](token-format.md). No other lifecycle field (`introduced`, `plannedRemoval`, `moves`) can be set by an override, and a `lifecycle` object is not accepted in an entry.

The deprecation is that [platform manifest's](#glossary-of-manifest-kinds) alone: the foundation record, and every other platform manifest that holds the same token, stay live. An entry that sets only lifecycle fields leaves the value, `$ref` and name as they are. To merge token A into token B, one entry for A sets `$ref` to B, `deprecatedIn`, and `replacedBy` to B's `uuid`; a later manifest release adds A to `exclude`.

```json
{
  "target": "bf24d15e-ad86-4b6a-a9e0-e8fd49a5ae30",
  "$ref": "9c1d0f5e-5b1e-4e67-8a3c-0a5f3f6a7d11",
  "deprecatedIn": "3.2.0",
  "deprecatedComment": "Merged into corner-radius-100 on this platform.",
  "replacedBy": "9c1d0f5e-5b1e-4e67-8a3c-0a5f3f6a7d11",
  "reason": "One radius scale on this platform"
}
```

A platform diff reports a lifecycle override as an `updated` token row whose `fields` hold one row per lifecycle field that differs (`lifecycle.deprecatedIn`, `lifecycle.deprecatedComment`, `lifecycle.replacedBy`), with `original_value` and `new_value` as for any other override row, and attributes it to the `overrides[]` entry that sets it. A token only one of two compared platforms deprecates shows the rows only for that platform. A deprecation or its removal between base and head that no manifest entry causes (the foundation moved) shows the same rows with no provenance. `platform impact` lists each token the manifest deprecates under `deprecations` (token name and uuid, `deprecated_in`, `deprecated_comment`, each `replaced_by` target by uuid and name, and the `/overrides/<i>` pointer that writes it), so a consumer sees the migration; a deprecation is not a break and does not change the exit status.

**NORMATIVE (`MANIFEST-020`):** A validator **MUST** report an error for an entry that:

* sets `deprecatedComment` or `replacedBy` without `deprecatedIn`;
* sets `replacedBy` as an array without `deprecatedComment`, as in the token schema;
* names in `replacedBy` the target itself, or a `uuid` that no foundation token and no `extensions/tokens` entry holds;
* sets a lifecycle field on a `target` that matches no foundation token (a record the manifest does not override).

A `replacedBy` target that is itself deprecated is a warning: a deprecated record is a frozen archive ([Evolution](evolution.md)), so point at its replacement. Promoting a deprecation into the foundation, and its display in diff and impact output, are not specified yet.

#### Renaming a token

An `overrides[]` entry with a `name` renames the token it targets. `name` is a complete [name object](token-format.md) and replaces the foundation's whole name object; it is not a patch. The entry targets the token **by `uuid`**, which is the identity a rename keeps.

```json
{
  "target": "bf24d15e-ad86-4b6a-a9e0-e8fd49a5ae30",
  "name": { "property": "corner-radius", "shape": "pill" },
  "basis": { "name": { "property": "corner-radius", "scaleIndex": 100 } },
  "reason": "iOS calls this the pill radius"
}
```

**NORMATIVE:** `name` **MAY** be combined with `value` or `$ref` in one entry; one entry still covers one target ([`MANIFEST-012`](#canonical-form)). The type-preservation rule applies to the value the entry sets, not to the name.

**NORMATIVE:** In the applied graph the token keeps its `uuid`, its value (unless the entry also sets one) and every other field, and holds the new `name`. Its `legacyKey`, and any other key derived from the name, is derived from the new name. A reference **by `uuid`** (a `$ref`, a relationship) still resolves to the token. The old name **MUST NOT** resolve: a lookup by the old legacy name, or by a query on the old name fields, finds no token. A `$ref` or relationship that names the token by its old name is therefore unresolved, and a validator reports it where it reports any unresolved reference (`MANIFEST-003` for a platform relationship).

**NORMATIVE:** An implementation **MUST** apply a rename before it resolves later `overrides[]` entries. A later entry that still targets the token by its old name matches nothing (SPEC-132, a warning), and one that targets it by `uuid` still matches. `include`, `includeNames` and `exclude` run before overrides and see the foundation names.

**NORMATIVE:** A rename **MUST** target exactly one token: a `uuid`, or a query or name that matches exactly one token. A `target` that is a query matching several tokens, or a legacy name or set-level id shared by several tokens (the members of a `scale` or `colorScheme` set), with a `name`, is an error: lookup would pick one member and leave the others, so a rename of a set names each member by `uuid`. A rename whose new name is already held by another token (the same name object, or the same legacy key in the same `scale` and `colorScheme`) is an error. Both are reported as `MANIFEST-013` and the manifest does not apply. The collision check is made at that point in the file order, against the names the earlier entries left. A swap of two names is therefore refused (each new name is still held by the other token) and needs a temporary name, which takes a rename in an earlier foundation release or manifest, since one manifest holds one entry per target.

**NORMATIVE:** In a name object, `scaleIndex` is an integer (`200`), never its decimal text (`"200"`). A token that writes it as text or as a fraction, in the foundation or in `extensions/`, is an error (SPEC-137, and the token schema for `extensions/` fragments); the foundation holds integers (the 18 text values were converted for consistency). The two comparisons in a manifest differ. The rename collision check above ignores number versus text, so `200` and `"200"` are the same name there. `basis.name` compares each field it lists with strict JSON equality, so a `basis.name` of `"200"` against a foundation record that holds `200` is reported as drift (`MANIFEST-011`). A writer copies `scaleIndex` from the foundation record as an integer.

**NORMATIVE:** A tool that writes a rename **SHOULD** record the old name object in `basis.name` (it MAY list only the fields that differ). `basis.name` is checked like any other `basis` field (`MANIFEST-011`), so a foundation that renamed the token since is reported as drift.

**Promoting a rename (not yet specified).** A rename is a divergence on the name, keyed by `uuid`. Promoting it into the foundation renames that foundation record in place, which changes its `legacyKey` and therefore the legacy output: a breaking change under [Evolution](evolution.md), to be made with its deprecation window. `design-data platform promote` refuses it, naming the `legacyKey` change, and **MUST NOT** rewrite names silently ([Artifact moves](artifact-moves.md#the-commands)).

### Canonical form

Three sources hold design data: the **foundation** (`packages/design-data`), a **platform manifest** (`platforms/<id>/`), and a **new dataset** (a product, or an authoring tool such as Studio, which is a platform and writes a manifest like any other). Each stores only what it owns. Everything else is derived: applied datasets, deltas, promotion PRs.

#### Canonical form of a divergence

| What the manifest holds                                                                | Canonical form                                                                                                                                                                              |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A record the manifest **owns** (a new token, component, relationship, mode set, field) | **The full record**, in the foundation's own schema, one file per artifact under `extensions/<kind>/`. Moving it to another source is a file move with no translation.                      |
| A change to a **foundation-owned** record (a value, a `$ref`)                          | **One entry per target** in `overrides[]`, keyed by the target's identity, holding only the changed fields, plus `basis` (the foundation values it replaced, a name included) and `reason`. |
| Taking something **out**                                                               | An op: `exclude` / `includeNames` for tokens, `op: remove` for relationships, mode sets and modes. There is no record to hold.                                                              |

Mode-set ops that change a foundation set (`addMode`, `setDefault`) are field-level divergence entries and stay as they are. A whole set the manifest owns is a full record.

**`reason` and `basis`.** Every `overrides[]` entry and every `extensions/*` entry **MAY** carry:

| Field    | Type   | Meaning                                                                                                                                                                                                                                                |
| -------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `reason` | string | Why the platform diverges here, in a sentence. Non-empty when present.                                                                                                                                                                                 |
| `basis`  | object | On an `overrides[]` entry: the foundation values the entry replaced, as `{ "value": ... }`, `{ "$ref": ... }` and, for a rename, `"name"` (the old name object). It is the persisted form of the in-memory `overriddenFrom`. Not set on a full record. |

On an `extensions/*` file, `reason` and `basis` belong to the manifest's entry, not to the record: a loader validates the record against the foundation schema with those two fields removed, so a record moves between sources without translation.

**NORMATIVE:** A tool that **writes** a manifest (an authoring tool, a promote or demote command) **MUST** emit `reason` on every entry it adds, and `basis` on every `overrides[]` entry. A validator **MUST NOT** fail a manifest only because an existing entry has no `reason`: manifests written before this form existed stay valid. The schema keeps `reason` optional for that reason; the requirement is on writers, and it becomes a validator error when `specVersion` reaches 1.0.0.

**NORMATIVE:** A manifest states an **end state**, not a history. Applying the same manifest twice gives the same dataset, and file order does not change the result. An entry's identity is **(kind, target identity)**: a token by `uuid`, a relationship by `uuid`, a component by `uuid` (a `replace` entry by the `uuid` the foundation holds under its `name`, or by its `name` when the foundation has none), other records by name. Two entries for one target in one manifest are reported as `MANIFEST-012`: a warning while `specVersion` is below 1.0.0, an error from 1.0.0. Two entries are for one target when they name the same target string, or when each resolves to the same single record (a `uuid` and a legacy name for the same token). A query that matches many tokens plus a more specific entry inside it are two decisions, not a duplicate.

#### Replacing a foundation record

An `extensions/components/`, `extensions/mode-sets/` or `extensions/fields/` entry whose `name` is the name of a foundation record replaces that record for this platform. The entry says so with an explicit `"op": "replace"`, next to `reason`:

```json
{
  "op": "replace",
  "name": "interfaceLevel",
  "modes": ["base", "elevated", "high"],
  "default": "base",
  "reason": "Studio adds a high level"
}
```

**NORMATIVE:** `op: "replace"` belongs to the manifest's entry, not to the record, like `reason` and `basis`. A loader **MUST** accept it on a `components/`, `fields/` or `mode-sets/` entry, validate the record against the foundation schema with `op` removed, and **MUST NOT** keep `op` on the stored record. `replace` is the only `op` a `fields/` entry may carry, and `replace` and [`rename`](#renaming-a-component) the only ones a `components/` entry may; any other value is a manifest error. On a `mode-sets/` entry `replace` is a whole-set add/replace, [`rename`](#renaming-a-mode-set) renames a set, ordered with the entries that have no `op` (before `addMode`, `removeMode`, `setDefault` and `remove`).

**NORMATIVE:** A validator **MUST** report `MANIFEST-016` for an entry in `extensions/components/`, `extensions/mode-sets/` or `extensions/fields/` whose `name` is a foundation record's name and that does not carry `op: "replace"`. It is a warning while `specVersion` is below 1.0.0 and an **error from `specVersion` 1.0.0**. The entry still applies as before (it replaces the record). An entry with `op: "replace"` replaces the record and is not reported. An entry whose `name` the foundation does not have is a new record and needs no `op`.

**NORMATIVE:** `op: "replace"` on an entry whose `name` the foundation does not have replaces nothing, so the entry is added as a new record; a validator **MUST** report `MANIFEST-016` as a warning (the likely cause is a misspelt name). It stays a warning at 1.0.0.

**NORMATIVE:** Matching is by `name`. A field entry that carries the `uuid` of a foundation record under a different `name` is a rename, which this revision does not support: a validator **MUST** report `MANIFEST-016` as a warning, and the entry is added as a new record. A manifest author **MUST NOT** rely on a rename of a field until a later revision defines one. A component or mode-set entry that carries a foundation record's `uuid` under another name without `op: "rename"` is the same warning, and its message points at `op: "rename"` ([component](#renaming-a-component), [mode set](#renaming-a-mode-set)).

**NORMATIVE:** A validator that holds no record of a category (a host that loaded no components, mode sets or fields) **MUST NOT** report the unknown-name warning for that category, since it cannot tell an unknown name from an unloaded catalog.

#### Renaming a component

An `extensions/components/` entry with `"op": "rename"` renames a foundation component for this platform. It names the component **by `uuid`** (the identity a rename keeps) and holds the new `name`, and it holds no other part of the record:

```json
{
  "op": "rename",
  "uuid": "0b67ab36-5674-4aea-95f6-953758d5d9d3",
  "name": "pill-button",
  "basis": { "name": "button" },
  "reason": "the platform ships this component as pill-button"
}
```

The only fields are `op`, `uuid`, `name`, `basis` and `reason`; any other field is a manifest error. `name` follows the component name pattern (`^[a-z][a-z0-9-]*$`). `op`, `basis` and `reason` belong to the manifest's entry, not to a record. A rename entry is not validated against the component schema, because it is not a component record.

**NORMATIVE:** An implementation **MUST** apply every component rename in one pass after `include`, `includeNames` and `exclude` and before `overrides`, and before it applies the other `extensions` (a component entry that adds or replaces, `implementations`, `visuals`, `platformExtensions`, `componentAliases`). The pass **MUST** work on the applied graph only: the foundation records on disk, and any cache of them, are not changed. A manifest therefore names renamed components by their **new** names in the rest of its `extensions`, and an `overrides[]` entry that targets a token of a renamed component by its legacy name uses the name the rename left (a `uuid` target is unaffected).

**NORMATIVE:** The renamed component keeps its `uuid` and every other field, holds the new `name`, and sits at the **platform** layer. Every place the old name was used as a component reference **MUST** follow, so no component reference of the applied graph still holds the old name (the places listed next; the known places that do not follow are listed after the table):

| Where                 | What changes                                                                                                 |
| --------------------- | ------------------------------------------------------------------------------------------------------------ |
| components            | the record's `name`; `anatomy[].component`, `slots[].demo[].component` and `slots[].accepts[]`               |
| visuals and behaviors | the recipe's or contract's `component`, and a contract's `composes.*.component` and string `collection.item` |
| relationships         | `scope.component`                                                                                            |
| tokens                | `name.component`; the token's key too, when its key is its own legacy name                                   |

**Not followed.** These places hold text that can equal a component name without being a reference, or are outside the pass, and are not rewritten: `$id` and `displayName` of the renamed component (the applied component keeps `$id` `.../components/button.json`, `displayName` "Button", and its `button` id in `registry/components.json`), anatomy part names, ARIA roles, registry term ids and aliases, guideline `tags` and prose, `documentBlocks`, and the `vector.component` of a behavior-bindings suite. A record a manifest writes in `extensions/` with the **old** component name is not rewritten and not reported: the manifest states an end state, so it names the new name.

**NORMATIVE:** A pinned `legacyKey` **MUST NOT** change. A relationship's `legacyKey`, and a token name object's `legacyKey`, keep the value they hold, so legacy output stays stable when a platform renames a component. A token key derived from the name (no pin) is derived from the new name, as in [renaming a token](#renaming-a-token). A tool **MUST NOT** rewrite a pin to follow a rename.

**NORMATIVE:** A rename **MUST** name a `uuid` that a foundation component holds. An entry whose `uuid` no foundation component has, and an entry that names a foundation component that has no `uuid` (such a component cannot be renamed), is an error. A rename whose new name another component already has (a foundation component the manifest does not rename, a component the manifest adds or replaces, or the new name of another rename) is an error, and so are two renames of one component. A swap of two components' names is allowed: the check is made against the end state. All of these are reported as `MANIFEST-013` and the manifest does not apply. A rename to the name the component already has changes nothing and is reported as `MANIFEST-010`.

**NORMATIVE:** One entry per component: a rename plus a `replace` of the same component (the same `uuid`, or the old name), and two `replace` entries of one name, are reported as `MANIFEST-012`. `basis.name`, when present, is the old name; it is checked against the foundation component found by `uuid` (`MANIFEST-011`).

**NORMATIVE:** A host that holds no components (a dataset loaded from tokens only, as the WebAssembly `Dataset.fromTokens`) cannot tell an unknown `uuid` from an unloaded catalog, so it skips the pass and reports no error for it. The entry is never added as a component.

Renaming a mode, a field or a registry term is not defined yet. `op: "rename"` on a `fields/` entry is an error.

#### Renaming a mode set

An `extensions/mode-sets/` entry with `"op": "rename"` renames a mode set of the applied graph (a foundation mode set, or one an earlier layer carries). It has the same shape as a [component rename](#renaming-a-component): `op`, `uuid` (the set's), `name` (the new name, `^[a-zA-Z][a-zA-Z0-9]*$`), and optionally `basis` (`{ "name": <old name> }`) and `reason`. Any other field is a manifest error, and the entry is not validated against the mode-set schema.

**NORMATIVE:** An implementation **MUST** apply every mode-set rename in the same pass position as component renames: after `include`, `includeNames` and `exclude`, before `overrides` and the other `extensions`. The set keeps its `uuid`, its modes and its default. Every place the old name is a key **MUST** follow: the mode-set record and its identity (`uuid`, mode uuids), the key of every token `name` object, the key of every relationship `scope.options`, the `modeSetRestrictions` key, and `platformExtensions[].extends`. The order of the keys in a name object is kept. A manifest names the set by its **new** name in the rest of its `extensions`, including `addMode`, `removeMode`, `setDefault` and `remove` entries; a rename may sit beside those on one set. A `modeSetRestrictions` key that still holds the old name is read as the new name, unless that name is the new name of some set (a swap), where it means that set. A `modeSetRestrictions` that names a renamed set by both its old and its new name is `MANIFEST-013`.

**NORMATIVE:** A rename **MUST NOT** name the foundation mode sets `colorScheme`, `scale` or `contrast`: legacy output, Figma routing and the reserved name-object keys name them, so the manifest is refused with `MANIFEST-013`. Any other mode set can be renamed. A rename whose `uuid` no mode set holds (or a set without a `uuid`), whose new name another mode set has (or a `replace` or add entry of the manifest adds), or a second rename of one set is `MANIFEST-013`, and the manifest does not apply. So is a new name that is a name-object key a token already uses for something else (`property`, `component`, `variant`, `state`, `uuid`, `value`, `legacyKey`, the other reserved keys of the name object) or a field name, and a rename that would make a token's `name` or a relationship's `scope.options` hold one key twice. The check is made against the end state, as for components: a swap of two sets' names, and a chain (`A` to `B` while `B` goes to `C`), are allowed, and each set keeps its `uuid` and its modes' uuids under its new name. A rename to the set's own name changes nothing and is `MANIFEST-010`. `basis.name` is checked against the set found by `uuid` (`MANIFEST-011`). A rename plus an `op: "replace"` of the same set is `MANIFEST-012`; a rename beside `addMode`, `removeMode` or `setDefault` is not. A host that holds no mode sets skips the pass.

The field of the same name as a mode set (for example the `colorScheme` field) is not renamed with it.

The severity switch at `specVersion` 1.0.0 (here and for `MANIFEST-012`) takes effect once the manifest schema accepts a `specVersion` of 1.0.0; today it requires `1.0.0-draft`.

Example: an entry that changes a foundation token, and a manifest-owned record.

```json
{
  "target": "bf24d15e-ad86-4b6a-a9e0-e8fd49a5ae30",
  "value": "8px",
  "basis": { "value": "4px" },
  "reason": "iOS control radius"
}
```

```json
{
  "name": { "property": "elevation", "component": "card-studio" },
  "value": "4px",
  "uuid": "9c858f9c-1d90-4f1a-8c1a-1f1a1f1a1f22",
  "reason": "prototype from Studio"
}
```

#### Ids and collisions

**NORMATIVE:** An id is minted once, in the source that creates the record, and is never minted again. Export, apply, promote and demote copy ids. A move between sources keeps identity, which is why only records identified by a `uuid` move cleanly; a record identified by a name (a component, mode set, mode, term, field) is identified by a string a rename changes.

| Case                                                                                 | Result                                                                                                                                                                                                                                                                                                                                                              |   |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | - |
| A manifest-owned token or relationship whose `uuid` already exists in the foundation | Error `MANIFEST-008`, unless the foundation record is the deprecated stub a demotion to this platform leaves ([Artifact moves](artifact-moves.md#demotion)). The foundation record wins and the manifest's is ignored (tokens) or doubled (relationships). To change a foundation record, write a divergence entry.                                                 |   |
| Two entries for one target in one manifest                                           | `MANIFEST-012`, above.                                                                                                                                                                                                                                                                                                                                              |   |
| A full record with a foundation **name** and no explicit replace                     | `MANIFEST-016` (warning, error from 1.0.0); an explicit `op: replace` is silent. See [Replacing a foundation record](#replacing-a-foundation-record).                                                                                                                                                                                                               |   |
| The same registry term `id` in two manifests                                         | `MANIFEST-009`: different content is an error that blocks a move or promote, identical content is an info (a candidate to share). See [`extensions/registry/`](#extensionsregistry).                                                                                                                                                                                |   |
| `MANIFEST-016`                                                                       | An `extensions/` component, mode set or field that replaces a foundation record without `op: "replace"`. Warning below `specVersion` 1.0.0, error from 1.0.0. Also warnings for `op: "replace"` on an unknown name and a `uuid` match under another name. See [Replacing a foundation record](#replacing-a-foundation-record).                                      |   |
| `MANIFEST-017`                                                                       | An `extensions/fields` entry whose `serialization.position` a foundation field the manifest does not replace holds (error), or that another manifest field holds (warning). See [`extensions/fields/`](#extensionsfields).                                                                                                                                          |   |
| `MANIFEST-018`                                                                       | An `extensions/fields` entry that is not a field declaration: no `name`, no `serialization.position`, or an unknown `impliesTokenTier`. Error; the manifest does not apply.                                                                                                                                                                                         |   |
| `MANIFEST-019`                                                                       | A token in `extensions/tokens` whose `name` object holds a field that neither the foundation field catalog nor the manifest's `extensions/fields` declares (warning). A declared field holding a value of the wrong type is `SPEC-137` (error). See [`extensions/fields/`](#extensionsfields).                                                                      |   |
| `MANIFEST-020`                                                                       | An `overrides[]` entry whose lifecycle fields are inconsistent: no `deprecatedIn`, an array `replacedBy` without `deprecatedComment`, a `replacedBy` that is the target or matches no token, or a target the manifest does not override (error); a `replacedBy` that is deprecated (warning). See [Overriding a token's lifecycle](#overriding-a-tokens-lifecycle). |   |
| The same token or relationship `uuid` in two manifests                               | `MANIFEST-009` with a peer (`validate-manifest --peer`): identical content is an info (promotion evidence), different content is an error that blocks a move. `platform promote` and `platform demote` report it for every other platform of the project.                                                                                                           |   |

#### Deriving a delta

The rules below constrain a validator; the commands that use them (`promote`, `demote`, a manifest-to-manifest diff) are not yet specified.

1. **Normalize.** Apply each manifest to the foundation it pins. To compare against the foundation itself, apply nothing.
2. **Match by identity**: `uuid` for tokens and relationships, name for the rest. **MUST NOT** match by label or value.
3. **Classify** each identity: only in A, only in B, in both and different (list the changed fields), or in both and equal.
4. **Attribute** each difference to the entry that caused it, so a delta row names the entry to move.

**NORMATIVE:** A component that keeps its `uuid` and changes its name between A and B is one **renamed** row, never a removed row plus an added row. A component, a relationship, a token or a mode set matches by `uuid` when both sides carry one, and two different `uuid`s are two records even under one name; a record matches by name only when one side has no `uuid`, so a renamed record without one is still a removal plus an addition. A visual recipe follows its component: it matches under the component's name, and under the new name after a rename. A mode set is a record of its own layer (`mode-set`, identified by `uuid`), so a mode set rename is also one renamed row.

**NORMATIVE:** A row that changed only because a component was renamed (the same record with the old component name replaced by the new one in a component reference, that is a `component`, `item` or `accepts` field: a relationship's `scope.component`, a token's `name.component`, a recipe's `component`, another component's slot `accepts` or `demo`; the same text in any other field, such as a `context`, is not a reference) **MUST NOT** be a row of its own. It is listed under the rename row (`cascade`), and the entry that renames the component is the one cause of all of them. A row that also changes something else stays a row of its own, attributed to the entry that changed that.

**RATIONALE:** One rename rewrites hundreds of records; reporting each as a change hides the one manifest entry a reviewer must read.

`validate-manifest` and `platform doctor` apply the same comparison to the foundation:

* an `overrides[]` entry whose `value`, `$ref` and `name` all equal the foundation's is **redundant** (`MANIFEST-010`, warning);
* an entry whose `basis` no longer matches the foundation has **drifted** (`MANIFEST-011`, warning). Drift is reported and never merged silently.

Both compare against the foundation the data source resolves to; whether that matches `foundationVersion` is the separate `MANIFEST-002` check.

### Identity fields

`platform`, `platformVersion`, and `repository` are optional and have no effect on the
Foundation→Platform cascade — they exist so a manifest is self-describing wherever it
lives. This matters once a manifest is one of several configured in the same repo (via named
`[platforms.<id>]` profiles, see [Dataset layout - Platform manifest profiles](dataset-layout.md#platform-manifest-profiles)) or is fetched
from a remote repository: without `platform`, a manifest fetched by URL has no stable
identity of its own.

A single-platform repo with exactly one manifest **MAY** omit all three; the pattern
becomes worth adopting the moment a manifest is expected to move (incubating in a
monorepo ahead of a hand-off to its owning team) or coexist with siblings.

`platform`, when present, **SHOULD** match an id in the platform-implementations registry
(distinct from the token-level `platforms.json` registry, which enumerates *device
targets* like `desktop`/`mobile`, not *implementations* like `react-spectrum`).

### `extensions/` directory

**NORMATIVE:** Platform-local additions are declared as a sibling **directory** next to
`manifest.json` (default name `extensions/`; override with the top-level `extensionsDir`
field), not as an inline object in the manifest. This mirrors how the foundation dataset
(`packages/design-data/`) splits its own catalogs into one file per artifact, and lets a
platform's extension set grow without every addition colliding in one JSON object.

```
extensions/
  tokens/               *.tokens.json          cascade-format token files
  components/           <component>.json       one component per file
  fields/                <field>.json          one field declaration per file
  mode-sets/             <mode-set>.json       one mode set per file
  relationships/         <component>.json      one CTR set per file
  guidelines/             <topic>.json         one guideline per file
  platform-extensions/   <platform>-<registry>.json
  implementations/       <component>.json      one component's implementation rows
  visuals/               <component>.json      one visual recipe per file
  deviations/            <component>.json      one component's deviations
  registry/              <registry>.json       terms added to the registry the file names
```

**NORMATIVE:** Each subdirectory is discovered by a recursive glob for `*.json` files (for
`tokens/`, `**/*.tokens.json`), with no index file — the same convention used by
`discover_json_files` in `sdk/core/src/discovery.rs` for the foundation dataset. Matched files
are processed in **sorted path order**; this is the sole basis for precedence below. A missing
or empty subdirectory contributes nothing and is not an error.

**NORMATIVE:** Merge semantics by subdirectory:

* **`tokens/`** — every `*.tokens.json` file is cascade-format (same shape as a foundation
  cascade token file) and **MUST** validate against `cascade-file.schema.json`. Files are
  **deep-merged** into one tokens object, in sorted path order. Entries **MAY** carry a `$ref`
  to alias an existing token instead of a literal value.
  **NORMATIVE:** An entry **MAY** carry `$schema`, exactly as a foundation token does, and when
  it does the value **MUST** be the URL of one of the 20 schemas in `schemas/token-types/`; any
  other value is a schema error. A DTCG export derives the token's `$type` from it. A literal entry
  without `$schema` is emitted without a `$type`; an alias (`$ref`) entry takes its `$type` from the
  token it resolves to.
* **`components/`, `fields/`, `guidelines/`, `mode-sets/`, `platform-extensions/`** — one artifact per file.
  Entries across all files in the subdirectory are concatenated, in sorted path order, and
  injected into the corresponding catalog **add-or-replace by name** (for
  `platform-extensions/`, by `termId`; see below). When two files declare the same name,
  **the entry from the later file (in sorted path order) wins.**
* **`implementations/`** — one component's implementation rows per file, merged row-by-row into
  that component's existing `implementations` array (never whole-array replaced). See
  [`extensions/implementations/`](#extensionsimplementations) below.

**NORMATIVE:** Each fragment file **MUST** validate against its category's real JSON schema at
load time — this is enforced reference-SDK behavior, not an aspirational goal:

* **`components/`** → `component.schema.json`
* **`fields/`** → `field.schema.json` (see [`extensions/fields/`](#extensionsfields) below)
* **`guidelines/`** → `guideline.schema.json`
* **`mode-sets/`** → `mode-set.schema.json` (see [`extensions/mode-sets/`](#extensionsmode-sets) below)
* **`relationships/`** → `relationship.schema.json` (see the Add/Override/remove rules above)
* **`platform-extensions/`** → `platform-extension.json` (see
  [`extensions/platform-extensions/`](#extensionsplatform-extensions) below)
* **`implementations/`** → `implementation-mapping.schema.json` (see
  [`extensions/implementations/`](#extensionsimplementations) below)
* **`tokens/`** → `cascade-file.schema.json` (see above)
* **`registry/`** → `registry-extension.schema.json` (see
  [`extensions/registry/`](#extensionsregistry) below)
* **`deviations/`** → `platform-deviation.schema.json` (see
  [`extensions/deviations/`](#extensionsdeviations) below)

A fragment that fails validation against its category schema is a manifest error — the
reference SDK rejects the load rather than silently skipping the malformed file.

* **`relationships/`** — Component/Token Relationship (CTR) entries. Relationships have no
  inherent stable key — only an optional `uuid` — so add and override/remove use different
  identity rules:
  * **Add:** an entry with no `op` field is a full relationship object (validated against
    `relationship.schema.json`), appended at the platform layer, in sorted path order.
  * **Override / remove:** targeting an existing relationship **MUST** carry a `uuid`.
    **NORMATIVE:** an entry with `"op": "override"` or `"op": "remove"` that omits `uuid` is a
    manifest error — the reference SDK rejects it rather than silently skipping it. `"op":
    "override"` also carries a `value` (the replacement relationship object); `"op": "remove"`
    drops the matching record. Override/remove ops apply, in sorted path order, against the
    accumulated set of added relationships (across all files, foundation and platform-local).

#### `extensions/fields/`

Platform-local field declarations, injected into the field catalog. **NORMATIVE:** each file
**MUST** validate against `field.schema.json`. Note: a top-level `formatting.conceptOrder` (if
declared) references field names by string — a platform that renames or removes a field it
also references there is self-inconsistent; that is a manifest-authoring concern, not enforced
by the reference SDK.

**NORMATIVE:** In the applied graph the field catalog gains each declared field's position, validation, scope, whether it has a registry, `valueType`, `excludeFromLegacyKey`, `allowedTokenTiers` and `impliesTokenTier`; naming (structured name, legacy key) and specificity read them as they read a foundation field's. A field that omits `impliesTokenTier` implies no tier; the foundation catalog is stricter, and every foundation field **MUST** declare it (the registry codegen refuses one that does not), so a missing value there is a mistake rather than a choice.

**NORMATIVE:** A token's name object holds a manifest field as its `valueType` says (`string`, `integer`, or an array of strings); the token schema admits all three (an array is non-empty) and SPEC-137 reports a value of the wrong type, or an empty array, in the applied graph or an applied dataset directory; `validate-manifest` does not read a manifest's tokens. An integer or array field **MUST** set `excludeFromLegacyKey: true` for now: the legacy key reads only string values, so such a field adds nothing to it and two tokens that differ only in that field would share a key.

**NORMATIVE:** A field entry **MUST** have a `name` and a `serialization.position`. A validator **MUST** report an entry without them as `MANIFEST-018`, an error, and the manifest does not apply. A host that checks the schema first **MUST** still report that code, not only a schema error. A validator **MUST** report `MANIFEST-017` for an entry whose `serialization.position` a foundation field holds, unless the same manifest replaces that foundation field: it is an error, as the foundation's own order and every legacy key derived from it would change. It **MUST** report `MANIFEST-017` as a warning for an entry whose position another entry of the same manifest holds under a different name, because the order between them (manifest order) is defined but easy to get wrong. A field entry that reuses a foundation field's `name` without `op: "replace"` is `MANIFEST-016` (see [Replacing a foundation record](#replacing-a-foundation-record)); its own previous position is not a collision.

**NORMATIVE:** A manifest `include`, `exclude` or override query MAY name a field the same manifest declares. Fields at the same `serialization.position` are ordered foundation fields first, then manifest entries in manifest order, and a legacy key follows that order.

**NORMATIVE (`MANIFEST-019`):** A validator **MUST** report, as a warning, a token in `extensions/tokens` whose `name` object holds a key that the field catalog does not declare, with the manifest's own `extensions/fields` merged into the catalog first. Two kinds of key are exempt: `legacyKey` (the pin of the legacy name), and the name of a mode set, whether the foundation declares it or the manifest adds it in `extensions/modeSets`. When the manifest's `extensions/fields` cannot be merged into the catalog, the validator **MUST NOT** report the manifest's tokens under this rule; the field error is reported by the apply step. A host that gives the manifest its own catalog (not the foundation's) judges the token against that one. A validator **MUST** also judge the same tokens' name-object values against the `valueType` of the merged catalog with the check of `SPEC-137`, and report a wrong type as `SPEC-137`, an error, with the same message `validate` gives; it **MAY** do so in a diagnostics-only pass over the manifest, without an applied dataset.

#### `extensions/mode-sets/`

Platform-local mode-set declarations and edits, injected into the mode-set catalog for this
platform's resolution. A mode set's `name` is its lookup key (it **MAY** also carry an optional `uuid`,
which does not replace the name as the key) — every entry, add or op alike, identifies its target by `name`:

* **Add / replace:** an entry with no `op` field, or with `"op": "replace"` ([Replacing a foundation record](#replacing-a-foundation-record)), is a full mode-set object (**NORMATIVE:** MUST
  validate against `mode-set.schema.json`, requiring `name`, `modes`, `default`). A `name` not
  already in the foundation catalog is a clean new platform axis (e.g. `interfaceLevel: [base,
  elevated]`); a `name` matching a foundation mode set replaces it, for this platform only — the
  foundation catalog is untouched. A replace without `"op": "replace"` is reported as `MANIFEST-016`.
* **`"op": "addMode"`** — appends one mode value (`mode`) to an existing set, without restating its
  other modes. **NORMATIVE:** the target set (by `name`) MUST already exist and MUST NOT already
  contain `mode`; either condition failing is a manifest error.
* **`"op": "removeMode"`** — drops one mode value (`mode`) from an existing set. **NORMATIVE:** the
  target MUST exist, MUST contain `mode`, `mode` MUST NOT be the set's current default (retarget the
  default first with `setDefault`), the set MUST have more than one mode remaining afterward, and no
  token in the resolved graph MAY still carry `mode` as that mode set's value — each violation is a
  manifest error. (This mirrors the reference SDK's authoring-time `remove_mode` guard, which checks
  the same "still referenced" condition against cascade token files.)
* **`"op": "setDefault"`** — retargets an existing set's default mode (`default`). **NORMATIVE:**
  the target MUST exist and `default` MUST already be one of its modes.
* **`"op": "remove"`** — drops the whole set (by `name`) from this platform's resolution.
  **NORMATIVE:** the target MUST exist, and no token in the resolved graph MAY still carry this mode
  set's `name` as a key — either violation is a manifest error.

Add/replace entries are applied before op entries, regardless of file sort order, so a set declared
in one file can be edited by an op in another file within the same `extensions/mode-sets/`
directory. Ops within each group apply in sorted path order. Any other `op` value, or an op entry
missing its required field (`mode` for `addMode`/`removeMode`, `default` for `setDefault`), is a
manifest error — the reference SDK rejects the load rather than silently skipping it, consistent
with `extensions/relationships/`'s override/remove ops above. `default ∈ modes` remains a Layer 2
concern for the resolved graph as a whole, enforced by SPEC-005 against whichever mode sets end up
there, foundation or platform-declared alike.

##### Mode values

A token carries a mode as a name-object key that is a mode set (`"interfaceLevel": "elevated"`). A manifest names a mode value in three places: an `extensions/tokens` token's `name`, an `overrides[]` rename's `name`, and a `modeSetRestrictions` `allowed` list. The mode-set ops (`addMode`, `removeMode`, `setDefault`, `remove`) already reject a mode that is not in the set at apply time, so those never reach a token.

**NORMATIVE:** A mode value in those three places **SHOULD** be a mode of the set it names, judged against the set as the manifest leaves it: after every `addMode`, `removeMode`, `setDefault`, `remove` and whole-set replace, whatever the file order. A value outside the set is reported as `MANIFEST-014` (warning). The manifest still applies, because cascade matching compares a token's mode with the context's and never with the set's `modes`, so the value is kept and only a context that names it selects it; for every mode of the set the token never applies. A reader **MUST NOT** treat the warning as the engine having dropped the value.

The check does **not** cover a mode named in an `exclude` or `include` selector (`colorScheme=wireframx`; that matches nothing, which `SPEC-132` reports for an `overrides[]` target only), a misspelled name key on an extension token (`colrScheme` is not a mode-set key, so it is not read as one), or a `modeSetRestrictions` entry for a set that does not exist (`SPEC-041` warns).

Contrast with `modeSetRestrictions` ([Mode Sets — Platform restrictions](mode-sets.md#platform-restrictions)), a top-level manifest field that only *narrows* the allowed values of an
existing mode set at resolution time — it cannot add, remove, or retarget a mode value, or declare
a new axis.

#### `extensions/registry/`

Terms the platform **adds** to a foundation registry. **NORMATIVE:** each file **MUST** validate
against `registry-extension.schema.json`: an object whose `values` array holds full registry term
records (the shape of an entry in a foundation registry file, `registry-value.json`
`$defs/value`, so `id` and `label` are required). The file name without `.json` names the
registry (`states.json` adds to the states registry; a field name such as `state.json` names the
same registry). A name that is not a registry the implementation knows is a manifest error, and
so is a term that fails the schema. Files naming one registry are concatenated in sorted path
order.

**NORMATIVE:** An added term is part of the registry for the rest of the manifest and for
validation of the applied graph: a token or a `platform-extensions/` `termId` **MAY**
use it, and an id that is in neither the foundation registry nor this directory is still
rejected with the same message as before. The foundation registry file is not changed. A term
with a name the foundation registry already holds is not added; see the first-record-wins rule
below. A manifest author **SHOULD NOT** rely on a skipped term being accepted:
it is reported as `MANIFEST-015` (warning; see below).

**NORMATIVE:** A term is added whole only when none of its names is already held. If its `id` or
any alias equals an id or alias the foundation registry holds, or one an earlier term of this
manifest added, the whole term is skipped: **the first record wins** (the foundation first, then
manifest terms in file sort order, then array order within a file). Two records with one `id` in
one fragment therefore keep the first.

**NORMATIVE:** A validator **MUST** report each skipped term as `MANIFEST-015` (warning), naming
the id or alias that was already held and whether the foundation or an earlier term of the
manifest held it. This covers a term whose `id` or alias is a foundation id or alias, a second
record with one `id` in a fragment (or across fragments naming one registry), and an alias
collision. The manifest still applies; the first record is the one in force. The check judges a
manifest against the foundation with no manifest applied, so it is stable under file order.

**NORMATIVE (`MANIFEST-009`):** When a validator is given other manifests to compare against
(its peers), a registry term of this manifest whose `id` is also the `id` of a term in the same
registry of a peer **MUST** be reported. Registries are compared by registry, so `state.json`
and `states.json` name one. If the two records are equal as JSON values (object key order and
whitespace ignored, array order significant) the finding is an **info**: both manifests own the
same term, a candidate to move into a shared source. If they differ in any field the finding is
an **error**, and a move or promote of the term **MUST NOT** proceed until the manifests agree.
Only the `id` is compared for identity; an alias that equals a peer's id or alias is not
reported. A validator run with no peers raises no `MANIFEST-009`, so `validate` alone never
reports it; the reference CLI takes peers with `validate-manifest --peer <FILE>` (repeatable,
each a manifest file merged like `--manifest`). `platform doctor` and the wasm host (`diagnoseManifest`) take one manifest and cannot supply peers, so they never report `MANIFEST-009`. `validate-manifest` prints the info finding (a JSON `infos` array, and a note in the pretty output) without changing its exit code.

#### Same uuid in two manifests

**NORMATIVE (`MANIFEST-009`):** When a validator is given peers, a token or a plain-add relationship (an entry with no `op`) in this manifest's `extensions/tokens/` or `extensions/relationships/` whose `uuid` a peer also holds in the same place **MUST** be reported. The records are compared as JSON values with `reason` and `basis` (the manifest's notes, not part of the record) left out. Equal records are an **info**: both manifests own the same record, a candidate to promote. Records that differ are an **error**, and a promote of the record **MUST NOT** proceed until the manifests agree. `design-data platform promote` and `platform demote` run this comparison against every other platform of the project and refuse on an error ([Artifact moves](artifact-moves.md#the-commands)).

**Data carried.** A manifest may add terms to every registry. The term's `id` and `aliases`
become valid values (for `anatomy-terms` only the `id` is a value; an alias is recorded as an
alias, SPEC-035). Beyond that, `tokenName` (such as `sizes`), `precedence` (`states`),
`standaloneScope` and aliases (`anatomy-terms`), and `deprecated` (`property-terms`) are read.
Four registries carry more than names, and a term for them carries that data:

| Registry                | Required                                                                         | Optional                                            |
| ----------------------- | -------------------------------------------------------------------------------- | --------------------------------------------------- |
| `facets`                | `values` (non-empty array of strings), `source` (`interaction` or `state-group`) | `stateName`, `blocksInteraction` (array of strings) |
| `environment`           | `values` (non-empty array of strings), `initial` (one of `values`)               |                                                     |
| `relationship-contexts` | `label` (non-blank string)                                                       | `aliases` (array of strings)                        |
| `behavior-exemptions`   | `reason` (non-empty string)                                                      |                                                     |

**NORMATIVE:** A term for one of these four registries that lacks a required field, or whose
field has the wrong type, **MUST** be rejected at manifest load with
`registry "<name>": <what is missing>`; it would otherwise be a valid id with an empty record.
An applied term is visible wherever the graph's registry is read, that is on the graph-apply
paths: the Rust API (`TokenGraph::apply_platform_manifest`) and the wasm `applyPlatform`. There a
facet is seen by the behavior rules, an environment property (its `initial` seeds every behavior
run on that graph) likewise, a relationship context by the context checks (the lower-cased words
of its `label` and `aliases` resolve to it), and a behavior exemption by SPEC-123. The reference
CLI does not apply manifest registries on every path yet: `behavior test` and
`validate-dataset --platform` read the foundation registries only, so a manifest-added facet is
still reported there (SPEC-118).

A `relationship-contexts` term any of whose label or alias words, compared lower-cased with
whitespace collapsed, another term already holds is skipped whole under first-record-wins,
because the word would otherwise change what the other term's contexts mean. A compound word
(`a and b`, `a, b`) is tried whole before it is split, so it collides with each constituent word
another term holds. An alias **MUST NOT** be blank. `MANIFEST-009` and `MANIFEST-015` apply to
these registries as to any other; `MANIFEST-009` compares by id only, so two peers giving one
label word to different ids are not reported.

**Inline form.** An implementation that takes the manifest as one object (the wasm
`diagnoseManifest`, `applyPlatform` and `applyPlatformChecked`, which read no files) reads `extensions.registry` as an object keyed by
registry name whose values are arrays of term records:
`{ "extensions": { "registry": { "states": [{ "id": "long-pressed", "label": "Long pressed" }] } } }`.
Inline terms are not checked against `registry-extension.schema.json`; only a string `id` is
required, an unknown registry name is an error as above, and a value that is not an array is
ignored.

Worked example. `extensions/registry/states.json`:

```json
{
  "values": [
    { "id": "long-pressed", "label": "Long pressed", "aliases": ["held"] }
  ]
}
```

adds `long-pressed` (and its alias `held`) to the states registry. A
`platform-extensions/ios-states.json` with `extends: "states"` and
`{ "termId": "long-pressed", "platformTerm": "longPress" }` then validates, where without the
registry file it fails with "termId "long-pressed" … does not exist".

**NORMATIVE:** `extensions/registry/` is applied first, before `include`, `includeNames`,
`exclude` and `overrides`, and so before everything in [Application order](#application-order)
that follows (extension tokens, components, implementations, visuals, fields, mode-sets,
platform extensions, guidelines, relationships, deviations). Every later step, and validation of
the applied graph, sees the registry already completed by the manifest's terms.

#### `extensions/platform-extensions/`

Platform terminology annotations for **existing** registry entries or mode-set values (for
example, platform-specific state or contrast names). **NORMATIVE:** each file **MUST**
validate against `platform-extension.json`. `extends` **MUST** name a foundation registry
(by field name or registry-file basename) or an active mode set. Every `termId` **MUST**
exist in that registry (including the terms [`extensions/registry/`](#extensionsregistry) adds) or
the mode set's `modes`, after applying the manifest's mode-set edits. This mechanism annotates
existing ids and modes; it does **NOT** introduce new ones.

#### `extensions/implementations/`

Platform-owned refinements of a component's
[`implementations`](component-format.md#implementations) — the packages, import paths, and
exported names a platform ships. Foundation component data carries canonical **default** rows;
a platform manifest refines only its own rows, so the implementation team that owns the
manifest also owns its mappings, and they travel with the manifest when it is ejected.

```json
{
  "component": "button",
  "implementations": [
    {
      "platform": "web",
      "componentName": "Button",
      "package": "@react-spectrum/s2"
    },
    {
      "op": "remove",
      "componentName": "Button",
      "package": "@react-spectrum/button"
    }
  ]
}
```

**NORMATIVE:** each file **MUST** validate against `implementation-mapping.schema.json`.
`component` **MUST** name a component in the catalog after `extensions/components/` has been
applied (so a fragment may target a platform-local component); an unknown component is a
manifest error. Entries apply in array order, files in sorted path order.

**NORMATIVE:** each entry has an *owner*: its own `implementation` field if present, otherwise
the manifest's top-level `platform` id. A manifest only matches rows its owner owns — rows
stamped with the same `implementation` id, or unstamped foundation defaults. Rows stamped with
a different `implementation` id are never modified or removed.

* **Upsert** (no `op`) — a full implementation row. When the entry omits `implementation` and
  the manifest declares `platform`, the stored row is stamped with that id. The row replaces the
  first existing row with the same `platform` and `componentName` that either carries the same
  `implementation` id, or is an unstamped foundation default sharing a `package` or `importPath`
  value. Otherwise it is appended.
* **Remove** (`"op": "remove"`) — a selector of `componentName` plus any of `platform`,
  `implementation`, `package`, `importPath`. It deletes every owned row whose values equal every
  selector field given. A remove that matches no owned row is a manifest error.

#### `extensions/deviations/`

> **Status:** the reference SDK loads `extensions/deviations/` and enforces SPEC-109 to SPEC-111. `render-compare`, `validate-manifest` / `platform doctor` (`MANIFEST-007`) and `platform impact` do not read deviations yet ([Proposal 019](../../../docs/proposals/019-platform-deviations.md)).

Records where the platform cannot match a component's foundation recipe, for example because its renderer has no API for a focus-visible stroke. A deviation changes no value and no scene; it is a declaration other tools read. (A token `override` changes the value; a deviation does not.) One file per component:

```json
{
  "component": "switch",
  "deviations": [
    {
      "id": "track-focus-stroke",
      "part": "track",
      "property": "stroke",
      "when": {
        "states": ["keyboard-focus"],
        "options": { "isSelected": false }
      },
      "status": "accepted",
      "reason": "No focus-visible stroke API; the stroke stays at its rest color.",
      "upstream": "https://github.com/anomalyco/rune/issues/106"
    }
  ]
}
```

**NORMATIVE:** each file **MUST** validate against `platform-deviation.schema.json`. As for every other category, the reference SDK rejects the manifest load on a file that fails it (a manifest error, with no rule id) rather than reporting a diagnostic.

| Field                    | Required | Description                                                                                                                               |
| ------------------------ | -------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `component`              | yes      | The component. A foundation name, a platform-local name, or a key of `componentAliases`. No wildcard: repeat an entry for each component. |
| `deviations[].id`        | yes      | Slug, unique within the file.                                                                                                             |
| `deviations[].status`    | yes      | `accepted` (the platform will not match) or `planned` (it expects to).                                                                    |
| `deviations[].reason`    | yes      | Why.                                                                                                                                      |
| `deviations[].part`      | no       | An anatomy part. Absent means any part.                                                                                                   |
| `deviations[].property`  | no       | A visual property. Absent means documentation only: nothing is matched against it.                                                        |
| `deviations[].when`      | no       | `states`, `options`, `modes`, the shape of a recipe condition without `position`. Absent keys mean any.                                   |
| `deviations[].upstream`  | no       | URI of the blocking issue.                                                                                                                |
| `deviations[].tolerance` | no       | Largest difference a tool treats as the deviation.                                                                                        |

**NORMATIVE:** a renderer **MUST NOT** read a deviation (see [Component visuals](component-visuals.md)). Files are processed in sorted path order; a file is a list of independent entries, so there is no merge between files.

Rules ([rules.yaml](../rules/rules.yaml)), enforced by the reference SDK. Limits today: the SDK applies the platform manifest before checking, so `component` may be a foundation name, an alias key or a platform-declared component, and SPEC-110 and SPEC-111 read the platform's anatomy and recipe; SPEC-111 reads a foundation recipe only when recipes are loaded (`--visuals-path`) and skips properties `render-compare` does not compare yet:

* **SPEC-109** (Layer 1, error): the file validates against the schema and `id` is unique within the file.
* **SPEC-110** (Layer 2, error): `component` resolves directly or through `componentAliases`; `part` is in the resolved anatomy; every `when.states` value is a state of the component; every `when.options` key is an option and every value one of its values; every `when.modes` key and value is a known mode set and mode (the pattern of SPEC-060 and SPEC-061).
* **SPEC-111** (Layer 2, warning): `property`, when present with `part`, is a property the effective recipe sets for that part.

**RECOMMENDED** tool behavior, not implemented yet (follow-up PRs):

* `render-compare` matches a difference to a deviation by `part`, `property` and `when`. A matched difference is reported as a known deviation with its `id`, `reason` and `upstream`, gets no gap suggestion and does not fail `--fail-on-diff`. A deviation whose selector was compared and produced no difference is reported as stale (a warning: the platform now matches). A deviation that was not compared in the run is not evaluated, never stale. A deviation with no `property` is listed only.
* `validate-manifest` and `platform doctor` report `MANIFEST-007` for a deviation whose component, part, state or option no longer resolves.
* `platform impact` reports a deviation whose selector names something the change removed (`deviation-dangling`), and one whose part or property the change touched (`deviation-review`).

### `componentAliases`

The field, `TokenGraph::canonical_component` and SPEC-081 are implemented; `render`, `site`, WASM render and recipe lookup call it, so a request for the alias key draws the target's recipe ([Proposal 014](../../../docs/proposals/014-platform-owned-visual-recipes.md)). A map from a foundation component name to a component the platform declares in `extensions/components/`, for example `{ "button": "button-ios" }`.

* **Applies to** commands that show a component by its user-facing name: `render`, `site`, WASM render and recipe lookup. The name resolves to the target.
* **Does not apply to** `query`, `validate`, `diff` and `export`, which inspect data under real names. `query` prints a one-line hint when it names an aliased component.
* **Never rewrites** a token, a relationship scope, a recipe file name or a diagnostic. Both components stay in the graph; diagnostics name the target.
* SPEC-081 (error): the key **MUST** be a foundation component; the target **MUST** be declared by the platform; aliases **MUST NOT** chain or form a cycle; a key **MUST NOT** also be replaced by `extensions/components/<key>.json`.

### `namingExceptions`

Platform-local overlay on the base naming-exceptions set used by naming validation.
**NORMATIVE:** the reference SDK applies `remove` before `add`, so a name listed in both
ends up present (add wins) rather than silently dropped. Absent this key, the base set
(embedded or file-loaded) is used unchanged.

| Field    | Type            | Description                                                  |
| -------- | --------------- | ------------------------------------------------------------ |
| `add`    | array of string | Names to add to the naming-exceptions set for this platform. |
| `remove` | array of string | Names to remove from the base naming-exceptions set.         |

### `formatting`

A platform **MAY** declare formatting rules that control how structured name objects are serialized into flat token name strings for that platform. See [Taxonomy — Platform formatting configuration](taxonomy.md#platform-formatting-configuration) for motivation and examples.

| Field           | Type            | Description                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --------------- | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `conceptOrder`  | array of string | Ordered list of name object field names for serialization. Each entry **MUST** be a declared field name from the design system's [field catalog](../fields/) (see [Token format — Name object](token-format.md#name-object)). Omitted fields are appended in the default order defined by each field declaration's `serialization.position` (see [Taxonomy — Default serialization](taxonomy.md#default-serialization-legacy-format)). |
| `casing`        | string          | One of: `kebab-case`, `snake_case`, `camelCase`, `PascalCase`, `SCREAMING_SNAKE_CASE`. Default: `kebab-case`. `snake_case` is lowercase words joined by `_`; it equals `kebab-case` with delimiter `_`, which stays valid.                                                                                                                                                                                                             |
| `delimiter`     | string          | Character(s) separating concepts in the serialized string (e.g. `-`, `_`, `.`, `/`). Default: `-` (`_` when `casing` is `snake_case`).                                                                                                                                                                                                                                                                                                 |
| `abbreviations` | object          | Map of full term → abbreviated form (e.g. `{ "background": "bg" }`). Abbreviations are applied after concept ordering and before casing.                                                                                                                                                                                                                                                                                               |
| `prefix`        | string          | Literal string prepended to the fully-formatted token name, applied after `casing`/`delimiter` and unaffected by either — for platform naming conventions that wrap the token name rather than reshape it (e.g. CSS custom properties like `--spectrum-`).                                                                                                                                                                             |

**NORMATIVE:** When `formatting` is absent, the default serialization defined in [Taxonomy](taxonomy.md#default-serialization-legacy-format) is used.

**NORMATIVE:** A formatter applying `formatting` **MUST** produce deterministic output — the same name object and formatting configuration **MUST** always yield the same string.

## Validation

**NORMATIVE:** Manifests **MUST** pass Layer 1 JSON Schema validation.

**NORMATIVE:** A manifest **MUST** apply to the foundation dataset. A validator that cannot apply it, for example because it extends a mode set that was not loaded, **MUST** report an error (SPEC-082 `platform-manifest-applies`) and not skip the platform rules silently.

**RECOMMENDED:** Validators resolve `foundationVersion` against a registry or lockfile and report mismatches as errors or warnings per product policy.

**RECOMMENDED:** Validators confirm the resolved `foundationVersion` provides a cascade-format
dataset (`packages/design-data/*`), not a pre-cascade legacy release predating the structured
`name` object, mode sets, and UUIDs — a manifest cascaded against a pre-cascade pin is not
meaningful. Report a pre-cascade pin as an error per product policy.

**RECOMMENDED:** The reference CLI's `validate-manifest` and `platform doctor` also report these manifest diagnostics. `MANIFEST-001` to `MANIFEST-007` and `MANIFEST-018` are not registry rules, so `validate` does not run them. `MANIFEST-008` to `MANIFEST-017` and `MANIFEST-019` (except `MANIFEST-009`, which needs peers) are registry rules (`rules/rules.yaml`), so `validate` runs them when a manifest is in scope; `validate-manifest` and `platform doctor` report them too. Warnings never change `validate-manifest`'s exit code. `SPEC-137` also judges the name-object values of the tokens a manifest adds against the catalog with the manifest's own fields merged, so a wrong-typed value is reported by these tools and not only by `validate` on an applied dataset. The reference SDK runs all of them, and the foundation pin check, through one pure function over a loaded graph (`design_data_core::manifest::diagnose_manifest`) that returns structured findings (code, severity, message, target, entry), so a non-CLI host such as a browser tool can call it.

| Id             | Reports                                                                                                                                                                                               |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MANIFEST-001` | A platform recipe binding a token or relationship the data does not have.                                                                                                                             |
| `MANIFEST-002` | `foundationVersion` and the project's `[source]` pin naming different releases.                                                                                                                       |
| `MANIFEST-003` | A relationship the platform adds or overrides whose component, option value, state or `$ref` does not resolve (SPEC-051 to SPEC-055, on the platform's records only).                                 |
| `MANIFEST-004` | An `extensions/relationships` `override` or `remove` whose `uuid` targets no record.                                                                                                                  |
| `MANIFEST-005` | An `extensions/implementations` entry naming a component that does not exist, or an `op: "remove"` that matches none of the platform's rows.                                                          |
| `MANIFEST-006` | A `componentAliases` entry SPEC-081 rejects, or whose target component is deprecated.                                                                                                                 |
| `MANIFEST-007` | A deviation whose component, part, state or option no longer resolves (not yet implemented; see [`extensions/deviations/`](#extensionsdeviations)).                                                   |
| `MANIFEST-008` | A manifest-owned token or relationship whose `uuid` already exists in the foundation, unless that record is a demotion stub for this platform. Error. See [Ids and collisions](#ids-and-collisions).  |
| `MANIFEST-009` | A registry term `id`, or a token or relationship `uuid`, that another manifest (a peer) also owns. Error when the records differ, info when equal. See [`extensions/registry/`](#extensionsregistry). |
| `MANIFEST-010` | An `overrides[]` entry that sets the value, `$ref` and name the foundation already has (redundant). Warning. See [Deriving a delta](#deriving-a-delta).                                               |
| `MANIFEST-011` | An `overrides[]` entry whose `basis` no longer matches the foundation (drift). Warning.                                                                                                               |
| `MANIFEST-012` | Two entries for one target in one manifest. Warning below `specVersion` 1.0.0, error from 1.0.0. See [Canonical form](#canonical-form).                                                               |
| `MANIFEST-013` | An `overrides[]` rename that targets more than one token, or takes a name another token has. Error. See [Renaming a token](#renaming-a-token).                                                        |
| `MANIFEST-014` | A mode value in a manifest-owned token, a rename or a `modeSetRestrictions` list that is not a mode of its set. Warning. See [Mode values](#mode-values).                                             |
| `MANIFEST-015` | A registry term skipped under first-record-wins (its id or an alias is held by the foundation or an earlier term). Warning. See [`extensions/registry/`](#extensionsregistry).                        |

`MANIFEST-009` covers registry terms, and token and relationship `uuid`s ([same uuid in two manifests](#same-uuid-in-two-manifests)).

## Automated upgrades

**OPTIONAL:** Workflows **MAY** open upgrade PRs when `foundationVersion` lags the latest release; details are out of scope for this document (see [#715](https://github.com/adobe/spectrum-design-data/discussions/715)).

## Relationship to product context

The platform manifest is the Layer 2 context document. For Layer 3 (product-layer) context — rationale, overrides, and extensions specific to a product team's working copy — see [Product context](product-context.md).

## References

* [#715 — Distributed Design Data Architecture](https://github.com/adobe/spectrum-design-data/discussions/715)
* [#625 — Token Authoring Workflow](https://github.com/adobe/spectrum-design-data/discussions/625)
* [Artifact moves](artifact-moves.md) — promoting and demoting one artifact between a platform and the foundation
* [Schema-override spike](manifest-schema-override-spike.md) — why the manifest cascade does not allow platform overrides of Layer-1 schemas
