<!-- Copyright 2026 Adobe. All rights reserved. -->

# Proposal 024: Lifecycle for registry terms and fields, and lifecycle patches in a manifest

**Status:** Draft for discussion. Nothing is implemented.\
**Raised by:** Spectrum Studio, through its platform manifest (`platforms/studio/`).\
**Affects:** `packages/design-data-spec/schemas/registry-value.json`, `schemas/field.schema.json`, `schemas/manifest.schema.json`, `spec/evolution.md`, `spec/manifest.md`, `spec/token-format.md` (shared lifecycle definition), `rules/rules.yaml` (SPEC-037 scope, new MANIFEST rules), `sdk/core` manifest loading and validation, and the registry files that use `deprecated` or `governance.status`.

## Summary and recommendation

1. **One lifecycle shape for every kind of record.** Registry terms and fields gain the same optional `lifecycle` object tokens already have: `deprecatedIn`, `deprecatedComment`, `replacedBy`, `plannedRemoval`. A term's `deprecated` boolean and its `governance.status: "deprecated"` / `governance.replacedBy` become derived from it, then are removed (expand, migrate, contract).
2. **A manifest can patch lifecycle and labels.** An `overrides[]` entry may carry `lifecycle` (tokens, registry terms, fields) and `label` (registry terms), targeted by uuid, with the old values in `basis` so drift is reported as it is for values today.
3. **"Pending release" is an explicit value, not an empty string.** A deprecation written before its release names the version it is meant for. Release tooling checks it rather than the author leaving it blank.

The change is additive for readers (a spec minor) until the contract step removes the old term flags (a major).

## The problem

Studio lets a designer retire something that has already shipped, instead of deleting it. For a shipped item the designer chooses **Rename instead** (same id, new text), **Deprecate and replace** (name a successor of the same kind) or **Deprecate**. Studio does this today for registry terms, categories (design-data fields) and color scales, and plans it for tokens.

Studio's draft RFC "Deletion and deprecation" (`docs/spectrum-studio/docs/rfcs/deletion-and-deprecation.md` on the `feat/editor-gui` branch) gave these items a Studio-only shape: `lifecycle: { deprecated: true, deprecatedIn: "", deprecatedComment, replacedBy }`. Moving Studio's saved data into a platform manifest exposes three gaps:

### 1. design-data has four deprecation shapes, and fields have none

| Record                         | How it says "deprecated"                                                          | Successor                              |
| ------------------------------ | --------------------------------------------------------------------------------- | -------------------------------------- |
| Token                          | `lifecycle.deprecatedIn` (version string; truthy = deprecated)                    | `lifecycle.replacedBy` (uuid or uuids) |
| Component, state, anatomy part | `lifecycle.deprecated` (version string; truthy = deprecated)                      | `replacedBy` (name)                    |
| Registry term                  | `deprecated: true` (boolean) **and separately** `governance.status: "deprecated"` | `governance.replacedBy` (term id)      |
| Field (Studio's "category")    | nothing                                                                           | nothing                                |

A registry term can carry two flags that disagree. `relationship-format.md` already relies on this: `background-color` is `governance.status: deprecated` but not yet `deprecated: true`, because SPEC-131 reads only the boolean. Two fields recording one fact is the "one source per fact" smell. Neither term flag records *when* the term was deprecated, so the migration window in `evolution.md` (two minors after `deprecatedIn`) cannot apply to terms.

### 2. Studio's "pending release" reads as active

Studio writes `deprecatedIn: ""` until a release assigns a version. design-data treats a truthy `deprecatedIn` as deprecated, so an empty string reads as **active** in the SDK. Exporting Studio's shape unchanged would silently un-deprecate everything Studio deprecated.

### 3. A manifest cannot express a deprecation or a relabel

An `overrides[]` entry changes only a token's `value`, `$ref` or `name`. A term added under `extensions/registry/` whose `id` already exists in the foundation is skipped whole (first record wins, MANIFEST-015), so a manifest cannot change a foundation term at all. Studio therefore has no manifest form for:

* deprecating, or deprecating and replacing, a foundation token, registry term or field;
* relabeling a foundation term (Studio's **Rename instead**: same id and uuid, new `label`).

Promotion moves a manifest's entries into the foundation. If deprecations cannot be manifest entries, they cannot be proposed through promotion either, and must be hand-written as separate foundation PRs.

## Goals and non-goals

**Goals.**

* One lifecycle definition, shared by tokens, registry terms and fields.
* A deprecation written before release that reads as deprecated, not active.
* Manifest entries that deprecate, replace or relabel foundation records, with drift detection like value overrides.
* Something promotion can carry into the foundation unchanged.

**Non-goals.**

* Removing deprecated records (Studio's **Remove all deprecations**). Removal stays a foundation change under `evolution.md`'s migration windows.
* Lifecycle for Studio-only concepts with no design-data record, such as color scales. Studio deprecates a scale by deprecating its step tokens, which this proposal covers.
* Renaming a term's `id`. The id stays the lookup key; a relabel changes only `label`. A full id rename belongs with `op: rename`.
* Changing the component, state and anatomy shape (`lifecycle.deprecated`). Aligning it with `deprecatedIn` is worth doing, but it is a separate decision (see open question 4).

## Options

### Lifecycle shape for terms and fields

|       | Option                                                                                                   | Verdict                                                                                                                                             |
| ----- | -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A** | Reuse the token `lifecycle` object (`deprecatedIn`, `deprecatedComment`, `replacedBy`, `plannedRemoval`) | **Recommended.** One definition, one set of rules (SPEC-010-style resolution, migration windows). Readers already understand it.                    |
| B     | Make `governance.status`/`governance.replacedBy` normative and add them to fields                        | Keeps a second shape. `status` mixes review workflow (`draft`, `review`, `approved`) with lifecycle, and it has no version, so no migration window. |
| C     | Keep the `deprecated` boolean and add `deprecatedIn` beside it                                           | Two fields for one fact. The boolean can disagree with the version.                                                                                 |

Under option A, `replacedBy` names a record of the same kind: a term id in the same registry for terms, a field name for fields, a uuid for tokens (unchanged). Once terms and fields carry uuids everywhere, the uuid form could replace the id form (open question 3).

### Pending release

|       | Option                                                                                                                                                   | Verdict                                                                                                              |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| **A** | The author writes the version the change will ship in (the foundation's next minor). Release tooling warns when it does not match the release being cut. | **Recommended.** Truthy, so it reads as deprecated today. No new sentinel. The check catches a version that slipped. |
| B     | A reserved sentinel such as `"unreleased"` that release tooling replaces                                                                                 | Truthy too, but every reader that compares versions has to special-case it.                                          |
| C     | Keep `""` and change readers to test for presence instead of truthiness                                                                                  | Changes the meaning of existing data and every consumer's check. Rejected.                                           |

For a platform manifest the "next" version is the foundation version that promotion targets. Until promotion, the manifest's `foundationVersion` plus one minor is a reasonable default, and Studio shows it as "pending release".

### Manifest form

|       | Option                                                                                         | Verdict                                                                                                                                                                        |
| ----- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **A** | `overrides[]` entries gain `lifecycle` and, for terms, `label`. `target` is the record's uuid. | **Recommended.** Same place, same `reason` and `basis`, same drift (MANIFEST-011) and duplicate-target (MANIFEST-012) checks. Uses the optional uuids now on terms and fields. |
| B     | A new top-level `lifecycle[]` array                                                            | A second list of entries with its own rules for targets, reasons and drift. Duplicates option A's machinery.                                                                   |
| C     | `op: "replace"` of the whole term or field                                                     | Copies the whole record to change one property. Drift on any other property would conflict. Heavy for a relabel.                                                               |

## Design (recommended options)

### Records

A registry term:

```json
{
  "id": "accent",
  "uuid": "6f1c2a52-0c33-4e0e-9a7e-3a1f8f2b1c01",
  "label": "Accent",
  "lifecycle": {
    "deprecatedIn": "4.24.0",
    "deprecatedComment": "Use brand.",
    "replacedBy": "brand"
  }
}
```

A field:

```json
{
  "name": "renderingBehavior",
  "lifecycle": {
    "deprecatedIn": "4.24.0",
    "deprecatedComment": "Folded into modeBehavior."
  }
}
```

Rules, reused from tokens:

* If `replacedBy` is present, `deprecatedIn` **MUST** be present.
* If `plannedRemoval` is present, it **MUST NOT** precede `deprecatedIn`.
* `replacedBy` **MUST** resolve to an existing record of the same kind: a term in the same registry, or a field.
* A replacement **SHOULD** be active. Validation only checks that it exists, as for tokens, because a replacement may itself be deprecated later.
* A deprecated term or field is a frozen archive (data principle 15). The migration window in `evolution.md` applies.

### Migration of the existing term flags (expand, migrate, contract)

1. **Expand.** Add `lifecycle` to `registry-value.json` and `field.schema.json`. SPEC-131 and any other reader treat a term as deprecated when `lifecycle.deprecatedIn` is truthy **or** `deprecated` is true.
2. **Migrate.** Backfill `lifecycle` on every term that has `deprecated: true` or `governance.status: "deprecated"`, copying `governance.replacedBy` into `lifecycle.replacedBy`. Where the version is unknown, use the release that adds this field. Settle terms whose two flags disagree (such as `background-color`) term by term.
3. **Contract.** Remove `deprecated`, plus the `deprecated` value of `governance.status` and `governance.replacedBy`. `governance` keeps ownership and review data only. This step is a spec major.

### Manifest entries

`overrides[]` entries accept two new properties:

* `lifecycle`: the whole lifecycle object for the target. It replaces the foundation's lifecycle, as `name` replaces the whole name object.
* `label`: a registry term's new label. It is allowed only when the target is a term.

`target` resolves by uuid to a token mode row, a registry term or a field. A name or id target stays token-only, as today. Examples:

```json
{
  "overrides": [
    {
      "target": "6f1c2a52-0c33-4e0e-9a7e-3a1f8f2b1c01",
      "lifecycle": {
        "deprecatedIn": "4.24.0",
        "deprecatedComment": "Use brand.",
        "replacedBy": "brand"
      },
      "reason": "Studio retired the accent color role in favor of brand.",
      "basis": { "lifecycle": null }
    },
    {
      "target": "0b7d3c1e-5f2a-4c8e-9d6b-2e4f1a9c7b33",
      "label": "Extra small",
      "reason": "Studio's display label for xs.",
      "basis": { "label": "XS" }
    }
  ]
}
```

* `basis.lifecycle` (`null` when the foundation record had none) and `basis.label` hold the foundation's values. A foundation that has changed since is drift (MANIFEST-011).
* An entry whose `lifecycle` or `label` equals the foundation's is redundant (MANIFEST-010).
* A token mode row's lifecycle patch applies to that row. Studio, like the foundation, would normally patch every row of a concept together.
* A `lifecycle` or `label` entry carries no `value`, `$ref` or `name` for a term or field target. A token target may combine them.

New diagnostics:

* `MANIFEST-016` (error): a `lifecycle` or `label` entry whose target is not a token, term or field, or a `label` entry whose target is not a term.
* `MANIFEST-017` (error): a `replacedBy` in a manifest entry that does not resolve in the applied graph, or resolves to a different kind or registry.

Promotion copies `lifecycle` and `label` onto the foundation record and drops the entry, like a value override.

### Consumers

* **SPEC-037** (advisory: a live token references a deprecated value) extends to deprecated registry terms. **SPEC-131** reads `lifecycle` as in the migration step above.
* **Legacy output** is unchanged for terms and fields, which do not reach it. Token lifecycle patches follow whatever legacy output already does with a token's `lifecycle`.
* **Studio** maps its local `lifecycle` to this shape on export and back on import. "Pending release" in Studio means `deprecatedIn` is later than the newest released foundation version.

## Delivery

Suggested split, each PR shippable alone:

1. Spec text, schemas and the expand-step readers (spec minor).
2. Backfill of existing deprecated terms (data only).
3. Manifest `lifecycle` and `label` on `overrides[]`, uuid targets for terms and fields, MANIFEST-016 and 017 (spec minor).
4. Contract: remove the old term flags (spec major, scheduled with another major).

## Open questions

1. **Version for a pending deprecation.** Is "the author writes the target version, and release tooling checks it" acceptable, or does release tooling own `deprecatedIn` entirely?
2. **Fields.** Is a deprecated field still allowed on new tokens with a warning, or rejected? Studio would treat it like a deprecated term: allowed, with a warning.
3. **`replacedBy` for terms.** Should it name the term `id` (readable, the current lookup key) or its `uuid` (survives an id rename)? Studio stores ids today and would follow either.
4. **Components, states and anatomy parts** use `lifecycle.deprecated`, not `deprecatedIn`. Should this proposal also align them, or should that be a separate change?
5. **Relabel scope.** Is `label` the only term property a manifest should patch, or should `aliases` and `description` follow the same pattern?
