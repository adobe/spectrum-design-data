# Token format

**Spec version:** `1.0.0-draft` (see [Overview](index.md))

This document defines the normative **token** object: identity (`name`), either a literal **value** or an alias **`$ref`**, optional **metadata**, and **value types** validated by JSON Schema.

## Token object

A **token** is a JSON object that satisfies the Layer 1 schema [`token.schema.json`](../schemas/token.schema.json) (canonical `$id`: `https://opensource.adobe.com/spectrum-design-data/schemas/v0/token.schema.json`).

### Required shape

A token **MUST** contain:

1. **`name`** — a JSON object (the **name object**) as defined below, or a non-empty plain string (escape hatch — see [String-name escape hatch](#string-name-escape-hatch)).
2. Exactly one of:
   * **`value`** — a literal token value (type depends on value-type schema), or
   * **`$ref`** — a string reference to another token (alias).

A token **MUST NOT** include both `value` and `$ref`.

A token **MAY** also carry **`$schema`**, the URL of the `schemas/token-types/*.json` schema that types its value (for example `…/token-types/opacity.json`). The value **MUST** be one of those URLs. It applies to every cascade token, including the tokens a platform manifest adds under `extensions/tokens/` ([Manifest](manifest.md)). A DTCG export derives `$type` from it.

### String-name escape hatch

A token's `name` field **MAY** be a non-empty plain string instead of a name object when the token's identity cannot be expressed using the structured taxonomy fields.

```json
{
  "name": "focus-ring-color-key-focus",
  "value": "#0265dc",
  "uuid": "aaaaaaaa-0011-4000-8000-000000000001"
}
```

**NORMATIVE:** String-named tokens are schema-valid. Validators **MUST** accept them without a structural error.

**NORMATIVE:** String-named tokens **MUST** trigger rule SPEC-017 (severity: `warning`, category: `tech-debt`). The warning surfaces the token as tracked debt requiring future remediation.

**NORMATIVE:** String-named tokens **MUST NOT** participate in name-object cascade mode-set matching, specificity calculation, or registry vocabulary checks (SPEC-009 does not apply).

**RECOMMENDED:** Authors **SHOULD** treat string names as a temporary escape hatch and track a remediation plan. Each string-named token **SHOULD** eventually be given a structured name object, at which point SPEC-017 no longer fires.

### Name object

The **name object** identifies the token in a structured way. Implementations use it for cascade matching, specificity, and tooling.

**NORMATIVE fields** (all string unless noted):

The set of available name-object fields is declared in the design system's **field catalog** (`fields/` directory). Each field declaration conforms to [`field.schema.json`](../schemas/field.schema.json) and specifies its kind (`semantic` or `mode-set`), vocabulary registry, validation severity, and default serialization position. See [Taxonomy](taxonomy.md) for the full concept category hierarchy, component anatomy vs. token objects, and serialization rules.

Fields are divided into **semantic fields** (identity, structure, intent) and **mode-set fields** (axes of variation for cascade resolution). The tables below list Spectrum's foundation-standard fields as declared in the catalog.

#### Semantic fields

The table below lists all semantic fields. Fields marked with a scope are domain-restricted — see [Taxonomy — Token-type taxonomies](taxonomy.md#token-type-taxonomies) for the normative per-domain field rules and serialization orders. Validators enforce scope restrictions via rule SPEC-042.

**Universal semantic fields** (`scope: null` — apply to all token types):

| Field          | Status   | Taxonomy category | Description                                                                                                                                                                                                     |
| -------------- | -------- | ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `property`     | REQUIRED | Property          | The stylistic attribute being defined (e.g. `color`, `width`, `padding`, `gap`).                                                                                                                                |
| `component`    | OPTIONAL | Component         | Component name when the token is component-scoped.                                                                                                                                                              |
| `structure`    | OPTIONAL | Structure         | Reusable visual pattern or object category (e.g. `base`, `container`, `list`, `accessory`). Distinct from `component`.                                                                                          |
| `substructure` | OPTIONAL | Sub-structure     | A structure that only exists within its parent structure (e.g. `item` in `list-item`).                                                                                                                          |
| `anatomy`      | OPTIONAL | Anatomy           | A visible, named part of a component as defined by designers (e.g. `handle`, `icon`, `label`). See [Taxonomy — Component anatomy](taxonomy.md#component-anatomy).                                               |
| `object`       | OPTIONAL | Object            | Styling surface to which a visual property is applied (e.g. `background`, `border`, `edge`). See [Taxonomy — Token objects](taxonomy.md#token-objects-styling-surfaces).                                        |
| `variant`      | OPTIONAL | Variant           | Variant within a component (e.g. `accent`, `negative`, `primary`).                                                                                                                                              |
| `state`        | OPTIONAL | State             | Ordered array of one or more interactive or semantic states (e.g. `["hover"]`, `["selected", "hover"]`). See [Proposal 006](../../../docs/proposals/006-compound-states-as-array.md).                           |
| `orientation`  | OPTIONAL | Orientation       | Direction or order of structures and elements (e.g. `vertical`, `horizontal`).                                                                                                                                  |
| `position`     | OPTIONAL | Position          | Location of an object relative to another (e.g. `affixed`).                                                                                                                                                     |
| `size`         | OPTIONAL | Size              | Relative t-shirt sizing for relationships across tokens (e.g. `small`, `medium`, `large`).                                                                                                                      |
| `density`      | OPTIONAL | Density           | Space within or around component parts (e.g. `spacious`, `compact`).                                                                                                                                            |
| `shape`        | OPTIONAL | Shape             | Relative to overall component shape (e.g. `uniform`).                                                                                                                                                           |
| `role`         | OPTIONAL | Role              | An object's role within a nesting relationship (e.g. `container`, `control`), distinct from `size`.                                                                                                             |
| `scaleIndex`   | OPTIONAL | —                 | Numeric scale index appended at the end of the serialized name (e.g. `100`, `200`, `900`). **MUST** be an integer: `100`, never `"100"`. Used by color palette, spacing, font-size, and motion duration tokens. |
| `from`         | OPTIONAL | —                 | Starting endpoint of a `space-between` measurement (e.g. `top`, `edge`, `text`). See [Space-between endpoints](#space-between-endpoints).                                                                       |
| `to`           | OPTIONAL | —                 | Ending endpoint of a `space-between` measurement (e.g. `text`, `visual`, `control`). See [Space-between endpoints](#space-between-endpoints).                                                                   |

#### Space-between endpoints

A token whose `property` is **`space-between`** represents the spacing between two named endpoints (e.g. an edge and an anatomy part, or two anatomy parts) and **MUST** carry both the `from` and `to` fields; conversely, `from`/`to` **MUST NOT** appear unless `property` is `space-between` (rule `SPEC-047`).

Each of `from`/`to` **MUST** be one of:

* an edge position from `registry/positions.json` (e.g. `top`, `bottom`, `start`, `end`, `affixed`);
* a generic anatomy term from `registry/anatomy-terms.json` (e.g. `text`, `icon`, `label`);
* when `component` is present and declares an `anatomy` array, the `name` of a declared anatomy part on that component (e.g. `handle` on `accordion`).

```json
{ "name": { "component": "accordion", "property": "space-between", "from": "bottom", "to": "handle" },
  "value": "8px" }
```

The `space-between` property term does not itself appear in the serialized legacy key; the key is reconstructed from the endpoints as `{component}-{from}-to-{to}` (e.g. `accordion-bottom-to-handle`).

**Domain-scoped semantic fields** (only valid on the indicated token type):

| Field         | Status   | Scope        | Description                                                                                                                                 |
| ------------- | -------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `colorFamily` | OPTIONAL | `color`      | Hue family of the color (e.g. `blue`, `gray`, `cyan`). See [Taxonomy — Color token taxonomy](taxonomy.md#color-token-taxonomy).             |
| `family`      | OPTIONAL | `typography` | Type family (e.g. `sans-serif`, `serif`, `cjk`, `code`). See [Taxonomy — Typography token taxonomy](taxonomy.md#typography-token-taxonomy). |
| `weight`      | OPTIONAL | `typography` | Typographic weight (e.g. `regular`, `bold`, `light`). See [Taxonomy — Typography token taxonomy](taxonomy.md#typography-token-taxonomy).    |
| `style`       | OPTIONAL | `typography` | Typographic style when non-default (e.g. `italic`). See [Taxonomy — Typography token taxonomy](taxonomy.md#typography-token-taxonomy).      |
| `motionRole`  | OPTIONAL | `motion`     | Semantic animation role (e.g. `enter`, `exit`, `transition`). See [Taxonomy — Motion token taxonomy](taxonomy.md#motion-token-taxonomy).    |
| `easing`      | OPTIONAL | `motion`     | Easing curve identifier (e.g. `ease-out`, `standard`). See [Taxonomy — Motion token taxonomy](taxonomy.md#motion-token-taxonomy).           |

#### Mode-set fields

| Field           | Status   | Description                                                                                 |
| --------------- | -------- | ------------------------------------------------------------------------------------------- |
| `colorScheme`   | OPTIONAL | Mode set: light / dark / wireframe / etc.                                                   |
| `scale`         | OPTIONAL | Mode set: platform density scale (e.g. `desktop`, `mobile`). Distinct from semantic `size`. |
| `contrast`      | OPTIONAL | Mode set: contrast level (e.g. `regular`, `high`).                                          |
| Additional keys | OPTIONAL | Other mode sets declared in the dataset’s mode set catalog (see [Mode Sets](mode-sets.md)). |

**NORMATIVE:** Each field is validated according to the `validation` severity declared in its field declaration. Semantic fields typically use **advisory** severity (warning); mode-set fields use **strict** severity (error). See [Taxonomy — Name object field categories](taxonomy.md#name-object-field-categories).

**RECOMMENDED:** Name objects use a consistent key ordering in authored files for diffs; this is not a conformance requirement. Concept ordering for serialized names is defined in [Taxonomy — Default serialization](taxonomy.md#default-serialization-legacy-format).

### Alias (`$ref`)

When **`$ref`** is present, the token is an **alias**. The value **MUST** be a non-empty string. In cascade format the value is the **UUID** of the target token (rename-proof, resolved via the graph's `uuid_index`). In the legacy transition format the value is the target token's kebab-case name (serialized legacy slug). Both forms are accepted; resolution rules are Layer 2 (see rule `SPEC-001` in `rules/rules.yaml`).

```json
// Cascade canonical form (recommended) — the UUID is stable across renames.
{ "name": { "property": "accent-background-color", "state": ["default"], "colorScheme": "dark" },
  "$schema": "…/alias.json",
  "$ref": "87a2c8f0-54fd-4939-8f42-3124fde1e49e",
  "uuid": "f24eb871-6419-4cef-88a2-cca8548ae31e" }
```

### Concept identity (`conceptId`)

**`conceptId`** is a UUID shared by every mode row of the same design concept — e.g. the light,
dark, and wireframe rows of one color, or the mobile/desktop rows of one scale. It is additive to
the per-value `uuid` (which remains the `$ref`/diff/`replacedBy`/sync anchor for one specific mode
row) and, unlike `uuid`, is stable across the whole concept rather than one row.

```json
// Two mode rows of the same concept share one conceptId, each with its own uuid.
{ "name": { "property": "accent-color", "colorScheme": "light" },
  "value": "rgb(59, 99, 251)",
  "uuid": "aaaaaaaa-0000-4000-8000-000000000001",
  "conceptId": "cccccccc-0000-4000-8000-000000000099" }
{ "name": { "property": "accent-color", "colorScheme": "dark" },
  "value": "rgb(75, 117, 255)",
  "uuid": "aaaaaaaa-0000-4000-8000-000000000002",
  "conceptId": "cccccccc-0000-4000-8000-000000000099" }
```

**NORMATIVE:** All mode rows of the same design concept **MUST** carry the same `conceptId`.

**NORMATIVE:** A `$ref` target **MAY** be a `conceptId` instead of a per-row `uuid`. When it is,
resolution **MUST** pick the mode row registered under that `conceptId` whose name-object fields
best match the referencing token's own resolution context (see
[Cascade resolution — Alias resolution](cascade.md#alias-resolution)), rather than an arbitrary
row — this is what makes a single alias correctly track light/dark or mobile/desktop without one
alias per mode.

### Literal `value`

When **`value`** is present, it **MUST** conform to the declared value type for that token. Value types are defined under `schemas/value-types/` and referenced from the token schema.

### Lifecycle and metadata

Version lifecycle fields are grouped under an OPTIONAL nested `lifecycle` object, mirroring the
component schema's `lifecycle` pattern (see [Component format](component-format.md)). This
implements the token lifecycle model described in
[#623](https://github.com/adobe/spectrum-design-data/discussions/623) and the evolution policy in
[Evolution](evolution.md). Inspired by Swift's `@available` attribute, Kotlin's `@Deprecated`, and
OpenAPI 3.3's deprecation model.

| Field                         | Type                                           | Description                                                                                                                                        |
| ----------------------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `uuid`                        | string (UUID)                                  | Stable unique id for rename tracking and diffs.                                                                                                    |
| `lifecycle.introduced`        | string (version)                               | Spec version when the token was first added (e.g. `"1.0.0"`).                                                                                      |
| `lifecycle.deprecatedIn`      | string (version)                               | Spec version when the token was deprecated (e.g. `"3.2.0"`). Truthy = deprecated.                                                                  |
| `lifecycle.deprecatedComment` | string                                         | Human-readable deprecation explanation and migration guidance.                                                                                     |
| `lifecycle.replacedBy`        | string (UUID) or array of string (UUID)        | UUID(s) of the replacement token(s). Single string for 1:1 replacement; array for one-to-many splits.                                              |
| `lifecycle.plannedRemoval`    | string (version)                               | Spec version when the token will be removed. If omitted, defaults to the next major version after `deprecatedIn`.                                  |
| `lifecycle.moves`             | array of move record                           | OPTIONAL history of promote, demote and move (manifest to manifest) moves, oldest first. See [Artifact moves](artifact-moves.md#recording-a-move). |
| `private`                     | boolean                                        | Not part of public API surface.                                                                                                                    |
| `excludeFromLegacy`           | boolean                                        | When `true`, legacy output generation **MUST** omit the token. Default `false`. Use for tokens with no legacy counterpart.                         |
| `tokenTier`                   | `"primitive"` \| `"semantic"` \| `"component"` | Overrides the tier derived from the token. Usually omitted; see [Taxonomy: Token tiers](taxonomy.md#token-tiers).                                  |
| `rationale`                   | string                                         | Why this token has its current value. Intended for product-layer authoring context; see [Product context](product-context.md).                     |

`private`, `excludeFromLegacy` and `rationale` stay flat (not version-lifecycle concepts).

#### Lifecycle example

```json
{
  "name": { "component": "button", "object": "background", "property": "color", "variant": "primary" },
  "value": "#0265dc",
  "uuid": "aaaaaaaa-0001-4000-8000-000000000001",
  "lifecycle": {
    "introduced": "1.0.0",
    "deprecatedIn": "3.2.0",
    "deprecatedComment": "Use action-background-default instead.",
    "replacedBy": "bbbbbbbb-0002-4000-8000-000000000001",
    "plannedRemoval": "4.0.0"
  }
}
```

#### Normative rules

**NORMATIVE:** If `lifecycle.deprecatedIn` is present, `lifecycle.deprecatedComment` **SHOULD** be present.

**NORMATIVE:** If `lifecycle.replacedBy` is an array, `lifecycle.deprecatedComment` is **REQUIRED** — the comment **MUST** explain which replacement applies in which context.

**NORMATIVE:** If `lifecycle.replacedBy` is present, `lifecycle.deprecatedIn` **MUST** be present.

**NORMATIVE:** If `lifecycle.plannedRemoval` is present, `lifecycle.deprecatedIn` **MUST** be present, and the `plannedRemoval` version **MUST NOT** precede the `deprecatedIn` version.

**NORMATIVE:** `lifecycle.moves`, when present, **MUST** be an array of entries with the fields defined in [Artifact moves: Recording a move](artifact-moves.md#recording-a-move). An entry with a missing required field, a `direction` other than `promote`, `demote` or `move`, or an unknown key is invalid. A `from` or `to` place object is closed to unknown keys too. Components use the same shape.

**NORMATIVE:** Each UUID in `lifecycle.replacedBy` **MUST** resolve to an existing token in the dataset (see rule `SPEC-010`).

#### Legacy format mapping

When generating legacy-format output from cascade tokens:

* `lifecycle.deprecatedIn: "3.2.0"` (or any truthy value) maps to flat `deprecated: true`
* `lifecycle.deprecatedComment` maps to flat `deprecated_comment` (copied verbatim)
* `lifecycle.replacedBy: "<uuid>"` maps to flat `renamed: "<target-token-name>"` (resolved via UUID lookup)
* `lifecycle.plannedRemoval` and `lifecycle.introduced` have no legacy equivalent and are not emitted
* The `lifecycle` wrapper itself is never emitted — legacy format has no nested wrapper

When migrating legacy-format tokens to cascade:

* `deprecated: true` maps to `lifecycle.deprecatedIn: "unknown"` (authors should backfill the actual version)
* `deprecated_comment` maps to `lifecycle.deprecatedComment` (copied verbatim)
* `renamed: "<name>"` maps to `lifecycle.replacedBy: "<uuid>"` (resolved via name lookup across all files in the migrated input set). If the rename target is not found in the scanned corpus, the field is dropped — `lifecycle.replacedBy` must be set manually in that case

### `specVersion`

**RECOMMENDED:** Root token documents (when stored as standalone JSON files) include `specVersion` with const `1.0.0-draft` for self-identification. Embedded tokens inside larger files **MAY** omit it if the parent document carries version metadata.

### Name-object migration policy

This section defines the normative policy for migrating tokens from string-form names to structured name objects, and for narrowing the `property` field to its intended CSS/styling-attribute semantics.

#### String-name escape hatch — SPEC-017 severity schedule

String-named tokens (see [String-name escape hatch](#string-name-escape-hatch)) trigger SPEC-017 at **`warning`** severity through the current minor series. Authors **SHOULD** treat SPEC-017 warnings as actionable tech debt and maintain a remediation backlog (e.g. `packages/tokens/naming-exceptions.json`).

**NORMATIVE:** SPEC-017 **MUST** graduate from `warning` to `error` at spec version `2.0.0`, no earlier than two minor versions after the minor release that ships this section. This conforms to the [evolution policy](evolution.md) — rule severity tightening is a major change.

No string-named token may remain in a conforming dataset after the `2.0.0` cut without first being converted to a structured name object or removed.

#### Narrowed `property` semantics

The `property` field on a name object is the **CSS/styling attribute or design-system abstraction** being defined — not an anatomy part, not a styling surface, and not a legacy compound name string. Not all valid values are CSS property identifiers; design-system abstractions (e.g. `padding-horizontal`, `overlay-color`, `size`) are permitted.

**NORMATIVE:** Values for `property` **SHOULD** come from the [`property-terms`](../../packages/design-data/registry/property-terms.json) registry. Non-registry values emit an advisory warning (SPEC-009 applied to the `property` field).

Examples of **valid** `property` values: `color`, `background-color`, `border-radius`, `font-size`, `gap`, `opacity`.

Examples of **invalid** `property` values (migration debt):

* Anatomy parts — use the `anatomy` field instead (`handle`, `icon`, `label`).
* Styling surfaces — use the `object` field instead (`background`, `border`, `edge`).
* Legacy compound names — split into structured fields (`focus-ring-color-key-focus` → `component + anatomy + object + property + state`).

#### Author migration guidance

When converting a string-named token to a structured name object:

1. Parse the legacy name string into its constituent segments using the [default serialization order](taxonomy.md#default-serialization-legacy-format).
2. Place the CSS/styling attribute in `property` (SHOULD be in `property-terms.json`).
3. Route anatomy parts to `anatomy` (validated against `anatomy-terms.json`).
4. Route styling surfaces (background, border, edge) to `object` (validated against `token-objects.json`).
5. Retain component, variant, state, and other structural fields as-is.
6. Remove the token from `naming-exceptions.json` after conversion.

## Document shape

Cascade-format tokens are stored in **JSON files** that conform to [`cascade-file.schema.json`](../schemas/cascade-file.schema.json) (canonical `$id`: `https://opensource.adobe.com/spectrum-design-data/schemas/v0/cascade-file.schema.json`).

**NORMATIVE:** A cascade file **MUST** be a JSON **array** of token objects. Each element **MUST** conform to [`token.schema.json`](../schemas/token.schema.json).

**NORMATIVE:** The array is **ordered**. Document order is used for tie-breaking during cascade resolution (earlier element wins); see [Cascade — Semantic specificity](cascade.md#semantic-specificity).

**RECOMMENDED:** A cascade file uses the `.tokens.json` extension to distinguish it from legacy set-format files.

Example:

```json
[
  { "name": { "object": "background", "property": "color" }, "value": "#f5f5f5", "uuid": "..." },
  { "name": { "object": "background", "property": "color", "colorScheme": "dark" }, "value": "#1e1e1e", "uuid": "..." }
]
```

## Value types

Individual types (color, dimension, opacity, etc.) **MUST** be defined as JSON Schemas under `schemas/value-types/` and **MUST** use `$id` under the same `v0` base path as [Overview — JSON Schema `$id`](index.md).

### Value-type declaration (`$valueType`)

A token **MAY** include a `$valueType` field: a URI reference pointing to a value-type schema under `schemas/value-types/`.

```json
{
  "name": { "property": "typography-scale", "scale": "desktop" },
  "$valueType": "value-types/typography-scale.schema.json",
  "value": { "fontSize": "14px", "lineHeight": "18px" },
  "uuid": "377145e8-079b-43fd-b522-8f16b1b8f883"
}
```

**NORMATIVE:** When `$valueType` is present on a token with a literal `value`, the value **MUST** validate against the referenced schema (rule SPEC-016).

**NORMATIVE:** When `$valueType` is present on an alias token (`$ref`), the alias resolution chain **MUST** terminate at a token whose value validates against the same value-type schema (rule SPEC-002, extended).

**RECOMMENDED:** All tokens with composite values (see below) **SHOULD** include `$valueType` to enable tooling discovery and validation. Tokens without `$valueType` remain valid under the permissive `anyOf` union in `token.schema.json`.

### Composite value types

A **composite value type** is a value-type schema whose root type is `object` or `array`. Composite values bundle multiple sub-values into a single token.

**NORMATIVE:** Composite value types **MUST** be defined as JSON Schemas under `schemas/value-types/` following the same conventions as primitive value types.

**NORMATIVE:** A composite token participates in cascade resolution as an **atomic unit**. Sub-values within a composite **MUST NOT** independently match, override, or participate in specificity calculation.

### Inline alias references

Within a composite value, a string sub-value **MAY** be an **inline alias**: a reference to another token that is resolved to produce the final sub-value.

```json
{
  "name": { "property": "component-m-regular" },
  "$valueType": "value-types/typography.schema.json",
  "value": {
    "fontFamily": "{sans-serif-font-family}",
    "fontSize": "{font-size-100}",
    "fontWeight": "{regular-font-weight}",
    "letterSpacing": "{letter-spacing}",
    "lineHeight": "{line-height-font-size-100}"
  }
}
```

**NORMATIVE:** In legacy format, inline aliases use the syntax `{token-name}` (curly-brace-wrapped token property name). In cascade format, top-level `$ref` aliases use a UUID (canonical, rename-proof); inline composite aliases within `value` objects remain `{token-name}` for backward compatibility. UUID-based inline composite aliases are reserved for a future spec version.

**NORMATIVE:** An inline alias is a legacy name, and a legacy name can name several tokens that differ by mode (`font-size-100` has a `desktop` and a `mobile` row). A reader **MUST** resolve an inner alias in the requested mode context, picking the row that matches each declared mode set and the default row for a mode set the request leaves out. Resolving it once, to the default row, and reusing that for every mode is wrong. A typography composite used by a [type-style record](relationship-format.md#type-style-records) is read this way.

**NORMATIVE:** Inline aliases within composite values are subject to alias resolution rules. Validators **MUST** resolve inline aliases and report errors for missing targets (SPEC-014), type mismatches (SPEC-015), and circular references (SPEC-003, extended).

## Component bindings

The optional `componentBindings` array on a token is the **reverse index** of the component relationships in `relationships/`. It declares which components reference this token.

```json
"componentBindings": [
  { "component": "button",    "context": "Minimum height" },
  { "component": "checkbox",  "context": "Height" }
]
```

| Field       | Required | Type   | Description                                                          |
| ----------- | -------- | ------ | -------------------------------------------------------------------- |
| `component` | yes      | string | Component name (kebab-case). MUST match a declared component `name`. |
| `context`   | no       | string | Human-readable label for how this token is used in the component.    |

`componentBindings` is **informative and optional**. It is fully derivable from relationships and does not need to be hand-maintained. Tooling that generates component files may populate `componentBindings` as a convenience for consumers that query token files directly.

## Relationship to legacy Spectrum tokens

The current `@adobe/spectrum-tokens` JSON uses **sets** (`color-set`, `scale-set`, …). This specification describes the **target** per-token model. Mapping from legacy to this format is out of scope for this document; see [#743](https://github.com/adobe/spectrum-design-data/issues/743).

## Relationship to RFC [#646](https://github.com/adobe/spectrum-design-data/issues/646) token shape

[RFC #646](https://github.com/adobe/spectrum-design-data/discussions/646) proposed an analytical token shape during the design process. This spec defines the **canonical serialization format**. The two are related but not identical:

| Aspect              | RFC [#646](https://github.com/adobe/spectrum-design-data/issues/646) shape | This spec                                                                  |
| ------------------- | -------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Identity field      | `id`                                                                       | `uuid`                                                                     |
| Name model          | `name.original` (string) + `name.structure` (nested object)                | Flat fields directly on `name` (`property`, `component`, `colorScheme`, …) |
| Complexity tracking | `name.semanticComplexity` (stored on token)                                | Computed at validation time from mode set declarations                     |

**NORMATIVE:** The flat `name` object defined in this spec is the authoritative serialization format. RFC [#646](https://github.com/adobe/spectrum-design-data/issues/646)'s `name.structure` / `name.original` shape is not a conformance target; it remains a useful reference for the analytical model that informed this design.

RFC [#646](https://github.com/adobe/spectrum-design-data/issues/646) remains open as a historical reference. It is not superseded; the spec evolved the format during Phase 2 based on implementation experience.

## References

* [#646 — Token Schema Structure and Validation System](https://github.com/adobe/spectrum-design-data/discussions/646)
* [#623 — Token Lifecycle Metadata](https://github.com/adobe/spectrum-design-data/discussions/623)
* [#756 — Phase 2: Cascade token file schema](https://github.com/adobe/spectrum-design-data/issues/756)
* [#759 — Phase 2: Token shape reconciliation](https://github.com/adobe/spectrum-design-data/issues/759)
