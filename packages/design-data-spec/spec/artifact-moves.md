# Artifact moves

**Spec version:** `1.0.0-draft` (see [Overview](index.md))

This document defines how one artifact moves between a platform manifest and the foundation: **promotion** (platform to foundation) and **demotion** (foundation to one platform), and between two platform manifests: a **move**. Moving a whole platform out of this repo is a different operation; see the ejection contract in [`platforms/README.md`](../../../platforms/README.md#the-ejection-contract).

**Principle.** A move is a data operation that changes no one's output unless they choose it. The artifact keeps its identity, has one owner at a time, and other platforms lose nothing without notice.

This chapter is separate from [Manifest](manifest.md) because a move happens over time, like the deprecation policy in [Evolution](evolution.md), while the manifest describes one static cascade.

## What can move

Identity decides what can move. A move keeps the artifact's identity, so it needs a stable one.

| Artifact                             | Identity         | Moves?                  | Notes                                                                                                                                                                                                                                                   |
| ------------------------------------ | ---------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Token                                | `uuid`           | Yes                     |                                                                                                                                                                                                                                                         |
| Relationship (CTR)                   | `uuid`           | Yes                     | Moves with its component, or on its own when the component is foundation-owned.                                                                                                                                                                         |
| Component                            | `name`           | Yes                     | Moves as a unit: anatomy, states, relationships, visual recipe and guidelines move with it.                                                                                                                                                             |
| Mode set                             | `name`           | Yes                     | Promotion adds the set, or its extra modes, to the foundation set of that name. A mode set gets an optional `lifecycle` so a move is visible on the set itself (the schema change is tracked separately; see [Open questions](#open-questions)).        |
| Visual recipe (planned)              | component `name` | Yes                     | A file move between `extensions/visuals/` and the foundation `visuals/`. It has no `uuid`. A recipe of a platform-only component moves with the component and its relationships. See below.                                                             |
| Guideline                            | `name`           | Only with its component | A guideline is not moved on its own. It follows the component it describes.                                                                                                                                                                             |
| Field declaration                    | `name`           | Yes, on request         | A platform asks the foundation team to add a value or field; the foundation team decides ([Who decides](#who-decides)). A field has no `lifecycle`, so the move is named in the proposal only. `platform promote` refuses it for now.                   |
| Registry term                        | `id`             | Yes, on request         | A term in `extensions/registry/<registry>.json` moves into the foundation registry file of that registry with the same `id`. A term has no `uuid` and no `lifecycle`, so the move is named in the proposal only. `platform promote` refuses it for now. |
| Implementation mapping               | n/a              | No                      | Always platform-owned by definition (`extensions/implementations/`).                                                                                                                                                                                    |
| Platform extension (term annotation) | `termId`         | No                      | It annotates a foundation term for one platform. It has no foundation form.                                                                                                                                                                             |

A component is identified by `name`. Its move record says where it came from and when; the identity is separate and does not change.

**NORMATIVE (when platform recipes are implemented):** A recipe moves in the same change as its component. If a manifest `componentAliases` entry points at the component, the alias is manifest data, not an artifact: it is removed in that same change, and the impact check lists it. A recipe never moves alone when its component is platform-only. A recipe that replaces a foundation recipe of a foundation-owned component moves as a plain file move. The verify step (`validate --platform <id> --visuals-path`) then also covers platform-owned recipes (SPEC-079).

**NORMATIVE:** Things a moved component only *uses* (tokens, mode sets) do not move with it. Each is checked separately in the impact check; one that is still needed in the old place stays there, or is promoted in its own move.

## Who decides

**NORMATIVE:** The foundation team decides every move. The platform team that owns the manifest **SHOULD** be part of the discussion.

A proposal is a tracked issue (a bead or a GitHub issue) that states:

1. What moves, and in which direction.
2. Why.
3. Evidence from two or more platforms (promotion), or the design decision (promotion with one platform).
4. For a promotion, the foundation values. The foundation team sets them; see [Foundation defaults](#foundation-defaults).

The issue's id is recorded in `lifecycle.moves[].proposal` when the move lands.

## Promotion criteria

**NORMATIVE:** An artifact **MAY** be promoted when either holds:

* Two or more platforms need it.
* One platform needs it and the foundation team records a design decision that it belongs in the foundation.

One platform alone is not enough. An artifact stays platform-local until there is evidence.

Demotion has no evidence threshold. The foundation team demotes an artifact when it turns out only one platform uses it, or when the design decision behind it is reversed.

## The six steps

The steps are the same in both directions. Where they differ, each direction is written out.

1. **Proposal.** Open and agree the issue above.
2. **Impact check.** List every platform and product that resolves, overrides or references the artifact. List everything the artifact references that is not moving with it. List product-layer overrides ([Product context](product-context.md)) in a separate, clearly marked list. A move cannot fix them, since neither the foundation nor a platform owns them, so the check names them as affected consumers to notify. They do not block the move. `design-data platform promote --dry-run` and `platform demote --dry-run` report this ([The commands](#the-commands)).
3. **Move.** Put the artifact in its new place, with the same identity, and remove it from the old place **in the same change**. Never leave a state where both places own it.
4. **Compatibility.** Keep other platforms' output unchanged. See [Other platforms](#other-platforms).
5. **Verify.** Run dataset validation, snapshot and legacy-output parity, and SPEC-076 for each affected platform (`validate --platform <id> --visuals-path`).
6. **Record provenance.** Add a `lifecycle.moves` entry.

### Promotion

* **3.** Move the file content from `platforms/<id>/extensions/<kind>/` into the matching foundation directory under `packages/design-data/`. Delete the extension file.
* **Platform in its own repo.** **NORMATIVE:** When the platform manifest lives in another repository, the foundation change cannot delete the platform's copy in the same change. The platform's copy keeps replacing the foundation record for that platform until the platform bumps its pin to the release that contains the move, and that bump deletes the copy. Step 3's single-owner rule then holds per release, not per commit: the foundation owns the artifact from the move's `version`, and the platform's copy is a replacement, not a second owner. The platform's copy **SHOULD** be deleted in the pin-bump change.
* **Foundation-owned component with no foundation recipe.** A component the foundation already owns can gain a recipe from a platform without moving as a unit. The recipe is a plain file move (above). Edits to the component's existing relationships (for example, pinning `scope.options`) are ordinary data changes, not moves, and are not recorded in `lifecycle.moves`. If the platform's component declaration corrects the foundation's (for example, anatomy), that is also an edit to the foundation component, made in the same change.
* **Mode added to a set.** **NORMATIVE:** A promotion that adds a mode to a foundation mode set **MUST** declare a fallback mode for it, and validation **MUST** check that the fallback exists in the set. A token that omits a mode field applies under the set's default, which for `colorScheme` is `light`, a poor stand-in for `dark-elevated`. Without a declared fallback, platforms with no values for the new mode would silently resolve to the wrong thing. SPEC-005 already checks peer-mode coverage; the fallback check is proposed as SPEC-078 below.
* **4.** The foundation record carries the values the foundation team set. A platform whose values differ keeps them as an `overrides` entry (tokens) or a platform replacement (mode sets, components). Its output does not change.
* **Version.** **NORMATIVE:** A promotion adds foundation content, so it is a **minor** change ([Evolution: Change classification](evolution.md#change-classification)). The release that contains it is the `version` recorded in the move.

### Demotion

* **3.** Move the record into `platforms/<id>/extensions/<kind>/` with the same identity. In the foundation, replace it with a **deprecated stub**: the same identity and value, `lifecycle.deprecatedIn` set to the current foundation version, a `deprecatedComment` naming the platform, and the `lifecycle.moves` entry. The stub is the announcement.
* **4.** Other platforms keep resolving the stub for the whole notice period, so their output does not change.
* **Notice period.** **NORMATIVE:** The stub **MUST** stay in the published dataset for at least the window in [Evolution: Migration windows](evolution.md#migration-windows): two minor versions after `deprecatedIn`, or a later `plannedRemoval`. A demotion is a deprecation, not a removal, so the stub is a **minor** change. Removing the stub afterward is the breaking step. [Evolution](evolution.md) lists removal as a major change but also permits it two minors after `deprecatedIn`. These do not conflict: removal after the window is allowed in a minor release because the deprecation already gave notice, and removal before the window ends needs a major release. A demotion does not use `replacedBy`, because the successor has the *same* identity and lives outside the foundation.
* A platform that wants to keep the artifact **MUST** copy it into its own `extensions/` before the stub is removed. The `lifecycle.moves` entry names which platform received it.

## Other platforms

Overrides and extensions in other platforms are kept, not rewritten.

* **Promotion.** An existing override still replaces the foundation record for that platform ([Manifest: overrides](manifest.md#overrides)). Its `overriddenFrom` now holds the **new** foundation value, because `overriddenFrom` is computed from whatever the foundation holds at load time. Platforms that already carried a copy of the artifact in `extensions/` **MUST** remove it in the same change, or `MANIFEST-008` (below) would flag the duplicate.
* **Demotion.** An override of the demoted token keeps working while the stub exists, because the stub has the same `uuid`. When the stub is removed the override has no target. The impact check lists these overrides so their owners can act during the notice period.
* `overriddenBy` and `overriddenFrom` stay in-memory only. They say who is overriding a record now. They are not history; `lifecycle.moves` is.

### Foundation defaults

**NORMATIVE:** When platforms disagree on a promoted artifact's values, the foundation team chooses the foundation values in the proposal. This specification does not pick a default.

## Recording a move

**NORMATIVE:** Every move **MUST** add one entry to `lifecycle.moves` on the artifact (the foundation record, or the platform record after a demotion), keeping earlier entries. The array is a history, oldest first.

| Field       | Type                          | Required | Meaning                                                             |
| ----------- | ----------------------------- | -------- | ------------------------------------------------------------------- |
| `direction` | `promote`, `demote` or `move` | Yes      | Which way it moved (`move`: from one platform manifest to another). |
| `from`      | place                         | Yes      | Where it was.                                                       |
| `to`        | place                         | Yes      | Where it is now.                                                    |
| `version`   | string (version)              | Yes      | Foundation version that contains the move.                          |
| `proposal`  | string                        | Yes      | Issue id of the proposal.                                           |
| `date`      | string (date)                 | No       | Date the change landed.                                             |
| `decidedBy` | string                        | No       | Who decided, for example `foundation team`.                         |
| `evidence`  | array of string               | No       | Platform ids that needed it (promotion).                            |
| `comment`   | string                        | No       | Free text.                                                          |

**Where the entry goes.** A token carries `lifecycle.moves`. A recipe has no `lifecycle`: when one moves, record the entry on the `lifecycle.moves` of the component it belongs to, with a `comment` that **SHOULD** name what moved (for example, "visual recipe"). A relationship, a field and a registry term have no `lifecycle.moves` (the relationship `lifecycle` has no `moves` property, and none is added): the move is named in the proposal, and that is its only record. `platform promote` and `platform demote` follow this: they write `lifecycle.moves` on a token and nothing on a relationship.

A **place** is `{ "foundation": true }` or `{ "platform": "<id>", "platformVersion": "<version>" }`. `platformVersion` is optional.

```json
"lifecycle": {
  "moves": [{
    "direction": "promote",
    "from": { "platform": "ios", "platformVersion": "0.3.0" },
    "to": { "foundation": true },
    "version": "3.8.0",
    "proposal": "spectrum-design-data-p6ga.8.19",
    "date": "2026-11-12",
    "decidedBy": "foundation team",
    "evidence": ["ios", "android"]
  }]
}
```

How these fields relate to the existing ones:

| Field                            | Where it lives                 | Relationship                                            |
| -------------------------------- | ------------------------------ | ------------------------------------------------------- |
| `lifecycle.moves`                | Authored, in the data file     | Permanent history of moves.                             |
| `lifecycle.deprecatedIn`         | Authored, on the demotion stub | Starts the notice period. A promotion does not set it.  |
| `lifecycle.replacedBy`           | Authored                       | Not used by moves; the successor has the same identity. |
| `overriddenBy`, `overriddenFrom` | In memory only                 | Current override state. Never written, never history.   |

## The commands

`design-data platform promote <id> --entry <uuid> --proposal <file> --version <version>` moves a token or relationship from the manifest of platform `<id>` into the foundation. `design-data platform demote` moves a foundation token or relationship into that platform's manifest. Both take `--dry-run`, which prints the impact check ([step 2](#the-six-steps)) and writes nothing, and `--json`. They edit the source files; every other record of a touched file keeps its text.

**NORMATIVE:** A move **MUST** carry a proposal. The command **MUST** refuse without `--proposal`, and refuse a file that does not exist under `docs/proposals/` of the project. The path, relative to the project, is the value recorded as `lifecycle.moves[].proposal` (a token) and named in the stub's `deprecatedComment`. `--version` names the foundation version that contains the move: the `version` of the entry and, for a demotion, the stub's `deprecatedIn`. It is required, because the command cannot know the release.

**NORMATIVE:** The `uuid` is copied, never minted. A command **MUST** refuse a record that both places own ([`MANIFEST-008`](manifest.md#ids-and-collisions)), a deprecated foundation record, and a manifest that lives in another repository (the platform's copy stays until its pin bump, see [Promotion](#promotion)).

**Promote.** A token or relationship the manifest owns (`extensions/`) goes into a foundation file (the file holding the most tokens of the same `$schema`, or `<component>.json` for a relationship; `--to-file` overrides) and is deleted from the manifest; `reason`, `basis` and `op` are not carried. A token gains `lifecycle.moves` (`direction: promote`, `evidence`: the platform ids that held it). A foundation token the manifest overrides by `uuid` is folded: the entry's `value` or `$ref` goes into the foundation record and the entry is deleted. Every other platform that ships the token keeps its old value: the command adds an `overrides` entry with the old value, `reason` and a `basis` holding the new foundation value, and reports it. A platform that already overrides the token keeps its entry; when the entry has a `basis`, it is rewritten to the new value, so [`MANIFEST-011`](manifest.md) does not report drift. A platform whose manifest is not in this checkout gets the entry in the report only. A platform that narrows with `includeNames`, or excludes the token, needs no entry; a platform that ships what a promotion adds is reported, and its lists are never edited. A promotion of a rename (an `overrides` entry with a `name`) **MUST** be refused, naming the `legacyKey` change.

**Demote.** The foundation record stays as the [deprecated stub](#demotion): the same record, with `lifecycle.deprecatedIn`, a `deprecatedComment` naming the platform, and for a token the `lifecycle.moves` entry. The full record goes to the platform's `extensions/` (same file name as in the foundation), with the platform's `overrides` entry for it folded in and the entry deleted. A token record in a manifest does not allow the foundation-only fields `set_schema` and `conceptId`: the platform's copy leaves them off, and the stub keeps them. The command **MUST** check the platform's copy against the manifest schema and refuse a record that fails it.

**Impact check.** The report lists: the other platforms the move reaches; references that would not resolve (a promoted record's `$ref` or `scope.component` the foundation lacks, a demoted record's `$ref` the receiving platform excludes or narrows away, and the foundation records that alias a demoted token, which block removing the stub); platforms that exclude or narrow the record; and same-`uuid` conflicts with other manifests ([`MANIFEST-009`](manifest.md#same-uuid-in-two-manifests)). An equal copy in another manifest is removed in the same change (promote); a copy that differs is an error. A blocking finding (a differing copy, a reference that would not resolve) stops the move and writes nothing; the foundation records that alias a demoted token are informational.

**NORMATIVE:** A command **MUST** write every file that gains or keeps a record (each through a temporary file renamed into place) before it removes a record or a file anywhere, so a failure at any point leaves each moved record in at least one tree, and it **MUST** report what was and was not written. An `overrides` array that its last entry leaves is written as `[]`.

**Move.** `design-data platform move <from> <to> --entry <uuid> --proposal <file> [--version <version>] [--date <date>] [--dry-run] [--json]` moves a token or relationship the `from` manifest owns into the `to` manifest, with the same `uuid`, and removes it from `from` in the same change. The record goes to the same file name under `to`'s `extensions/`; `reason`, `basis` and `op` are not carried. A token gains a `lifecycle.moves` entry (`direction: move`, `from` and `to` the two platforms); `version` defaults to the `foundationVersion` of the `to` manifest, because no foundation release contains the move. Other platforms' `overrides` and records are not edited; an `overrides` entry that targets the uuid is listed.

**NORMATIVE:** `platform move` **MUST** refuse: a missing or non-`docs/proposals/` proposal; the foundation as either end (it names `promote` and `demote` instead); the same platform on both ends, or two manifests whose directories are, contain or sit inside each other once symlinks are resolved; either platform when its manifest lives in another repository; a `uuid` the foundation owns; a `uuid` that is neither manifest's; a component, mode set, field or registry term; a target that already holds the uuid with different content ([`MANIFEST-009`](manifest.md#same-uuid-in-two-manifests)); and a record that other records of the source point at by `$ref`, that points at something the `to` manifest does not resolve, or that scopes a relationship to a component the `to` manifest cannot see. All of those are reported before any file is written, and `--dry-run` writes nothing. It uses the same writer as promote and demote: the add lands (through a temporary file renamed into place) before the removal.

**NORMATIVE:** A target that already holds a record with the same content is an info. Content is compared without the `lifecycle.moves` entries of this same move (`direction: move`, the same `from` and `to`), whatever their `version`, `proposal` or `date`, so rerunning a stopped move with other arguments still completes it: the move adds nothing and only removes the record from `from`. This is how a move that stopped after its add is completed by running it again, and it is also how two manifests that independently own an equal record are brought to one owner. A token's `lifecycle.moves` entry is not written in the second case.

**Not moved yet.** Components, mode sets, fields and registry terms are refused with a message naming the kind (by all three commands). Relationship `op` entries (a divergence of a foundation relationship) are not folded either.

## Detecting a half-finished move

`MANIFEST-008` (`manifest-owned-record-id-is-new`, error) is the single-owner rule: the same token or relationship `uuid` **MUST NOT** be *defined* in both the foundation and the platform's `extensions/`, with one exception. During a demotion window the artifact exists in both places on purpose: the foundation record is a deprecated stub for this platform and the platform copy is its owner. A token stub has `lifecycle.deprecatedIn` and a `lifecycle.moves` entry with `direction: demote`, `from` the foundation and `to` this manifest's `platform`. A relationship has no `moves`, so its stub has `lifecycle.deprecatedIn` and a `deprecatedComment` that names the platform in backticks. A manifest `overrides` entry is not a definition and is always allowed. The rule does not check the notice window, and it covers tokens and relationships only: the same check for a component, mode set or guideline `name` is **PROPOSED**. `SPEC-077` stays reserved; it is not a second rule.

**PROPOSED, not implemented.** `SPEC-078` (`promoted-mode-fallback`, error): a mode added to a foundation mode set by a promotion **MUST** have a declared fallback mode that exists in the same set. The field that declares it is decided in its implementation bead.

A move between two manifests that stops after its add leaves the same token or relationship `uuid` in both: `MANIFEST-008` does not apply (the foundation owns neither), but [`MANIFEST-009`](manifest.md#same-uuid-in-two-manifests) reports it when the validator is given the other manifest as a peer (`validate-manifest --peer`): an info when the copies are equal (a relationship's interrupted-move state, and two manifests that independently own a record), an error when they differ (a token's interrupted-move state: the target's copy has its `lifecycle.moves` entry). Running `platform move` again completes it.

## Open questions

Settled in this chapter: version bumps, the fallback for a promoted mode, the `lifecycle.moves` shape for components, the stub-and-copy overlap during a demotion window, and product-layer overrides in the impact check.

1. **Mode-set schema.** This chapter says mode sets carry an optional `lifecycle`. The mode-set schema has none and allows no extra properties, so adding it is a published schema change with its own changeset. Tracked as a follow-up bead.
2. **Fallback field.** Where the fallback mode is declared (on the mode set, or per mode) is not decided.
3. **`platformVersion` on `overriddenBy`.** Deferred in p6ga.8.9. Add it only if diff tooling or the iOS Figma work needs it.

## References

* [Manifest](manifest.md): capability matrix, overrides and `extensions/`.
* [Evolution](evolution.md): deprecation lifecycle and migration windows.
* [Token format: Lifecycle and metadata](token-format.md#lifecycle-and-metadata).
* [Cascade](cascade.md): layer precedence.
