# Mode Sets

**Spec version:** `1.0.0-draft` (see [Overview](index.md))

This document defines how **mode sets** (axes such as color scheme, scale, contrast) are **declared**, assigned **defaults**, and validated for **coverage**.

## Mode Set declaration

A **mode set declaration** is a JSON object describing one axis of variation. It **MUST** conform to [`mode-set.schema.json`](../schemas/mode-set.schema.json) (canonical `$id`: `https://opensource.adobe.com/spectrum-design-data/schemas/v0/mode-set.schema.json`).

### Required fields

| Field     | Description                                                                                                                                           |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`    | Stable identifier for the mode set (e.g. `colorScheme`).                                                                                              |
| `modes`   | Array of allowed modes. Each item is a mode name string, or an object with a required `name` (and an optional `uuid`). See [Mode items](#mode-items). |
| `default` | Default mode; **MUST** be a member of `modes`.                                                                                                        |

### Optional fields

| Field         | Description                                                             |
| ------------- | ----------------------------------------------------------------------- |
| `uuid`        | Stable identity of the mode set (same uuid format as a token's `uuid`). |
| `description` | Human-readable documentation.                                           |
| `coverage`    | Rules for mode coverage (see below).                                    |

### Mode items

A `modes` item is a **string** (the mode name, the legacy form) or an **object** `{ "name": <string>, "uuid": <uuid>, ... }`. Both forms **MAY** appear in the same array. An object item **MUST** have a non-empty string `name`; its `uuid`, when present, **MUST** be a uuid, and other keys are allowed.

**NORMATIVE:** The mode name is the `name` of an object item, or the string itself. Mode names **MUST** be unique across the whole array, whichever form each item takes: `["dark", {"name": "dark"}]` is invalid. `default` and every consumer that names a mode (name objects, `modeSetRestrictions`, manifest `modeSets` ops) refer to the mode name, never to the uuid. A consumer that only needs mode names **MUST** treat an object item as its `name`, so a dataset that adds uuids keeps the same names, resolution and output.

**NORMATIVE:** A tool that rewrites a mode set file **MUST** keep an object item in object form, with its `uuid` and any other keys, and **MUST NOT** reduce it to a string. Renaming a mode changes `name` and keeps the `uuid`.

The `uuid` fields on a mode set and its modes are optional. This revision does not mint them: a record without one is valid, and the uuid is an identity that survives a rename, not a lookup key.

## Built-in mode sets

These mode sets are declared in the `mode-sets/` catalog (see [Mode Set catalog](#mode-set-catalog)) and **SHOULD** be used consistently across Spectrum-compatible datasets:

| `name`        | `modes`                      | `default` | Notes                                                                                                                                                        |
| ------------- | ---------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `colorScheme` | `light`, `dark`, `wireframe` | `light`   | Theme / appearance.                                                                                                                                          |
| `scale`       | `desktop`, `mobile`          | `desktop` | Density scale. Legacy names; desktop = medium, mobile = large in W3C terminology.                                                                            |
| `contrast`    | `regular`, `high`            | `regular` | Accessibility contrast level. iOS platform data authors `increased` as a synonym for `high` — treat the two as the same crosswalk term, not distinct values. |

## Mode Set catalog

The Spectrum foundation publishes mode set declarations as JSON files under `packages/design-data/mode-sets/`. Each file conforms to [`mode-set.schema.json`](../schemas/mode-set.schema.json).

**NORMATIVE:** Tooling (validators, resolution engine) **MUST** load mode set declarations from the dataset's mode set catalog before performing specificity calculations or coverage validation.

**RECOMMENDED:** The catalog directory is named `mode-sets/` and is co-located with the dataset's spec package or manifest.

## Optional mode sets

Additional mode sets (e.g. `language`, `motion`) **MAY** be declared in a dataset's mode set catalog. Token name objects **MAY** include keys matching declared mode set names.

A platform manifest **MAY** also declare or edit mode sets local to that platform, one entry per
file under `extensions/mode-sets/` (see [Platform manifest — `extensions/`
directory](manifest.md#extensions-directory)). An entry with no `op` uses **declare-or-replace-by-name** semantics, same as `extensions/fields/`: a new `name` adds a platform-local axis (e.g.
`interfaceLevel`), while a `name` matching a foundation mode set replaces it for that platform only,
leaving the foundation catalog untouched. `op: "addMode"` / `"removeMode"` / `"setDefault"` /
`"remove"` instead edit an existing set in place — adding or dropping a single mode value,
retargeting its default, or dropping the whole set — without restating its other modes. This is
distinct from `modeSetRestrictions` (below), which only *narrows* the allowed values of an existing
mode set at resolution time rather than editing the declared set itself.

## Defaults and specificity

**NORMATIVE:** A token name object **omitting** a mode set field implies the token applies under the mode set's **`default`** mode for specificity and matching purposes unless the spec for that mode set states otherwise.

**NORMATIVE:** Only **non-default** mode set fields on the name object increase **semantic specificity** (see [Cascade](cascade.md)).

## Coverage validation

**RECOMMENDED:** If a mode set's `coverage` requires **peer modes** (e.g. defining `dark` requires `light`), validators implement rule **`SPEC-005`** (see `rules/rules.yaml`).

**RECOMMENDED:** Explicit **combination** tokens are used for rare cross-mode-set cases instead of inferring Cartesian products.

## Platform restrictions

A platform manifest **MAY** declare which mode values are valid for a given mode set on that platform. This allows a platform (e.g. iOS) to express that it only supports a subset of modes (e.g. `colorScheme: light`, not `dark`).

**NORMATIVE:** A manifest's `modeSetRestrictions` value **MUST** be an object whose keys are mode set names declared in the dataset. Each value **MUST** be an object with a required `allowed` array of mode value strings. Every mode value in `allowed` **MUST** be a member of the named mode set's `modes`. The mode set's `default` **MUST** be included in `allowed`.

### Resolution semantics

**NORMATIVE:** At resolution time, any token candidate whose name object sets a mode set field to a value **not** in the manifest's `allowed` list for that mode set **MUST** be filtered out before specificity tie-breaking. Tokens whose name object **omits** a restricted mode set field (wildcard) are **not** affected.

This is a pre-filter step, inserted at the start of the [resolution algorithm](cascade.md#resolution-algorithm-informative-outline) before step 1 (context matching).

### Coverage validation

**NORMATIVE:** Validators implementing rule **`SPEC-041`** (`mode-set-restriction-coverage`) **MUST** report an error when a platform manifest's mode set restrictions leave a token group with no resolvable candidate — i.e. every token sharing the same non-mode-set name object fields references a restricted mode value, with no wildcard or allowed-mode alternative available. See `rules/rules.yaml` for the full rule definition.

## References

* [#646 — Token Schema Structure and Validation System](https://github.com/adobe/spectrum-design-data/discussions/646)
* [#714 — Design Data Specification](https://github.com/adobe/spectrum-design-data/discussions/714)
* [#746 — Phase 2: Mode Set declarations (machine-readable)](https://github.com/adobe/spectrum-design-data/issues/746)
* [#943 — RFC #806: platform mode-set restriction behavior](https://github.com/adobe/spectrum-design-data/issues/943)
