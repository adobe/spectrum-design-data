<!-- Copyright 2026 Adobe. All rights reserved. -->

# Writing Spectrum Studio edits as a platform manifest

A guide for the Studio editor (`docs/spectrum-studio` on the editor branch, not yet on main) to write its edits as a platform manifest at `platforms/studio/`. It is non-normative: the [manifest spec](../packages/design-data-spec/spec/manifest.md) is the authority. Every "works today" claim below was run with a CLI built from this repo (`design-data 0.63.26`).

**Model.** A manifest is the authored source of truth for an intentional divergence from the foundation, not a stored delta. Studio's divergence is a platform (`platforms/studio/`), not a new manifest kind. Studio keeps its generator inputs (foundations, formulas, rules, styles) in `data/studio/`; the manifest holds what it publishes that differs from `packages/design-data`.

## 1. Studio edit types mapped to the manifest

| Studio edit                                                                                   | Bucket | Manifest today                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Unlocked by                                                                            |
| --------------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Change a token's value                                                                        | a      | `overrides[]` in `manifest.json`: `{ "target": "<uuid>", "value": ... }` or `"$ref"`                                                                                                                                                                                                                                                                                                                                                                                | works now (no `reason`/`basis` until phase 1)                                          |
| Create a token                                                                                | a, c   | New record in `extensions/tokens/*.tokens.json`, Studio-minted `uuid`                                                                                                                                                                                                                                                                                                                                                                                               | works now; a uuid already in the foundation is an error (MANIFEST-008)                 |
| Rename a token                                                                                | c      | `overrides[]` entry with `name` (the new name object) on the token's `uuid`; same uuid, old name stops resolving                                                                                                                                                                                                                                                                                                                                                    | works now (phase 1b)                                                                   |
| Delete a token                                                                                | a      | `exclude` (queries) or `includeNames` in `manifest.json`                                                                                                                                                                                                                                                                                                                                                                                                            | works now                                                                              |
| Deprecate a foundation token                                                                  | a      | Not a manifest entry: a foundation change                                                                                                                                                                                                                                                                                                                                                                                                                           | promote flow, phase 5                                                                  |
| Alias create or delete                                                                        | a      | New alias token (`$schema` `alias.json` + `$ref`) in `extensions/tokens/`; deleting a foundation alias is `exclude`                                                                                                                                                                                                                                                                                                                                                 | works now                                                                              |
| Mode set, new mode                                                                            | a, c   | `extensions/mode-sets/<name>.json` (full set), or `addMode` / `setDefault` / `removeMode` / `remove` ops on a foundation set; tokens carry the mode key                                                                                                                                                                                                                                                                                                             | works now                                                                              |
| Mode values on tokens                                                                         | a      | A token's `name` carries the mode key (`"interfaceLevel": "elevated"`)                                                                                                                                                                                                                                                                                                                                                                                              | works now; a value outside the set is a warning (MANIFEST-014)                         |
| Component record                                                                              | a, c   | `extensions/components/<name>.json` (full record)                                                                                                                                                                                                                                                                                                                                                                                                                   | works now; no removal of foundation components                                         |
| Assignment (relationship)                                                                     | a      | `extensions/relationships/<component>.json`, uuid = assignment id; `op: override` / `op: remove` by uuid                                                                                                                                                                                                                                                                                                                                                            | works now                                                                              |
| Registry term or category                                                                     | c      | `extensions/registry/<registry>.json` (full term records added to a compiled-in registry); a new registry or category is still not possible                                                                                                                                                                                                                                                                                                                         | terms work now; new categories phase 2                                                 |
| Foundations, formulas, interpolations, rules, styles, structures, color roles, taxonomy order | b      | Stay in `data/studio/` (on the editor branch, not yet on main) as input. Only generated outputs that differ from the foundation become token entries                                                                                                                                                                                                                                                                                                                | n/a                                                                                    |
| Guidelines                                                                                    | none   | No Studio editor; `extensions/guidelines/` exists                                                                                                                                                                                                                                                                                                                                                                                                                   | n/a                                                                                    |
| Schemas                                                                                       | none   | Not editable; manifests never change schemas                                                                                                                                                                                                                                                                                                                                                                                                                        | n/a                                                                                    |
| Editor-only state (layers, icon ids, generator provenance)                                    | e      | Optional `$extensions` object on the manifest root, each `overrides[]` entry and each `modeSetRestrictions` entry; keys are reverse-DNS and the engine ignores them (spec/manifest.md#manifest-extensions)                                                                                                                                                                                                                                                          | works now (PR 2612). Not on `extensions/*` fragments: keep a side map there            |
| Reason / why for an entry                                                                     | e      | Optional `reason` on any entry, `basis` on an `overrides[]` entry (phase 1)                                                                                                                                                                                                                                                                                                                                                                                         | phase 1                                                                                |
| Rename a component                                                                            | c      | An `extensions/components/` entry with `op: "rename"`, the component's `uuid` and the new `name`; every use of the old name follows, pinned `legacyKey` values stay                                                                                                                                                                                                                                                                                                 | works now (phase 3)                                                                    |
| Rename a mode set                                                                             | c      | An `extensions/mode-sets/` entry with `op: "rename"`, the set's `uuid` and the new `name`; not `colorScheme`, `scale` or `contrast`                                                                                                                                                                                                                                                                                                                                 | works now (phase 3)                                                                    |
| Rename a mode or term                                                                         | c      | Not possible (name-keyed); add-new plus remove-old loses identity                                                                                                                                                                                                                                                                                                                                                                                                   | phase 3 (optional `uuid`)                                                              |
| New manifest field (a name-object key such as `renderingBehavior` or `elevationLevel`)        | a      | `extensions/fields/<name>.json`: first-class in the field catalog. `serialization.position` is required (missing is MANIFEST-018; one a foundation field holds is MANIFEST-017). `impliesTokenTier` is optional for an extension field (foundation fields must declare it). An integer or array field sets `excludeFromLegacyKey: true`                                                                                                                             | works now                                                                              |
| Read and diff in the browser (wasm)                                                           | a      | `Dataset.fromTokens(foundationTokens)`, then `diagnoseManifest(m)`, `applyPlatformChecked(m)` and `diffPlatform(m)` with the manifest's `extensions` merged inline. A `fromTokens` dataset holds tokens only: no components, mode sets or field records, so rename entries are skipped there without a diagnostic. `Dataset.embedded()` holds them, and so does `Dataset.fromSource({ tokens, components, modeSets, fields, registries })` with your own foundation | works now; field values live in the token `name`, an added token has no per-field rows |

`includeNames` narrows the platform to an allowlist, so deleting a token by omission works. An override aimed at a token that `exclude` or `includeNames` removed has no effect and gets a SPEC-132 warning.

## 2. Worked example (validated)

Layout (the directory is a scratch copy; it is not committed here):

```
platforms/studio/
  manifest.json
  extensions/
    tokens/studio-new.tokens.json
    mode-sets/interface-level.json
    components/rating-studio.json
    relationships/rating-studio.json
```

It shows a value override, `exclude`, a new token and an alias, a new mode set used by a token, a new component and a relationship with a fresh uuid. Copy the layout from `platforms/ios/`.

`manifest.json`

```json
{
  "specVersion": "1.0.0-draft",
  "platform": "studio",
  "foundationVersion": "@adobe/spectrum-design-data@4.17.0",
  "platformVersion": "Spectrum Studio export",
  "exclude": ["colorScheme=wireframe"],
  "overrides": [
    {
      "target": "bf24d15e-ad86-4b6a-a9e0-e8fd49a5ae30",
      "value": "6px",
      "$extensions": {
        "com.adobe.spectrum-studio": { "generatedBaseline": "5px" }
      }
    }
  ],
  "$extensions": {
    "com.adobe.spectrum-studio": { "writtenBy": "spectrum-studio" }
  }
}
```

`extensions/tokens/studio-new.tokens.json`

```json
[
  {
    "name": { "property": "studio-accent-radius", "scaleIndex": 100 },
    "$schema": "https://opensource.adobe.com/spectrum-design-data/schemas/token-types/dimension.json",
    "value": "10px",
    "uuid": "869fc4b0-9c6d-43dd-98dd-db4533770811"
  },
  {
    "name": { "property": "studio-surface", "interfaceLevel": "elevated" },
    "$schema": "https://opensource.adobe.com/spectrum-design-data/schemas/token-types/alias.json",
    "$ref": "869fc4b0-9c6d-43dd-98dd-db4533770811",
    "uuid": "155c5baa-46eb-49c9-b57a-512482554e68"
  }
]
```

`extensions/mode-sets/interface-level.json`

```json
{
  "$schema": "https://opensource.adobe.com/spectrum-design-data/schemas/v0/mode-set.schema.json",
  "specVersion": "1.0.0-draft",
  "name": "interfaceLevel",
  "modes": ["base", "elevated"],
  "default": "base",
  "description": "Studio elevated surfaces."
}
```

`extensions/components/rating-studio.json`

```json
{
  "$schema": "https://opensource.adobe.com/spectrum-design-data/schemas/v0/component.schema.json",
  "$id": "https://opensource.adobe.com/spectrum-design-data/schemas/v0/components/rating-studio.json",
  "specVersion": "1.0.0-draft",
  "name": "rating-studio",
  "displayName": "Rating (Studio)",
  "description": "Prototype rating control authored in Studio.",
  "meta": {
    "category": "inputs",
    "documentationUrl": "https://spectrum.adobe.com/"
  },
  "options": { "isDisabled": { "type": "boolean", "default": false } },
  "lifecycle": { "introduced": "1.0.0-draft" }
}
```

`extensions/relationships/rating-studio.json`

```json
[
  {
    "scope": {
      "component": "rating-studio",
      "part": "container",
      "property": "border-radius"
    },
    "context": "Corner radius",
    "contextRole": ["corner-radius"],
    "$ref": "869fc4b0-9c6d-43dd-98dd-db4533770811",
    "uuid": "5912c463-8690-4084-a6fd-b4f370f818fe"
  }
]
```

Validated from the repo root with:

```sh
design-data validate-manifest --manifest platforms/studio/manifest.json
```

Result: `manifest.json is valid` (exit 0), with no warnings: `studio` is registered in `registry/platform-implementations.json`. `design-data platform doctor` on the same manifest reports `ok` for manifest, bindings, extensions and cli. To read the applied dataset back, register the manifest in `.design-data.toml` under `[platforms]` and run `design-data query --platform studio --filter "property=studio-accent-radius" --format json`; it returned the new token with the minted uuid.

The root `$extensions` marks the manifest as tool-written; the one on the override carries a generated baseline. The engine ignores both and a tool may validate its own keys (for example a color tolerance); keys must be reverse-DNS (spec/manifest.md#manifest-extensions).

Gotchas found while building it:

* Name-object fields are strings, except `scaleIndex`, which is an integer (`"scaleIndex": 100`, not `"100"`), and manifest fields whose catalog `valueType` is an integer or a non-empty array of strings. Each value is checked against the field's `valueType` (SPEC-137: `validate` reports it on an applied dataset, and `diagnoseManifest`, `applyPlatformChecked`, `validate-manifest` and `platform doctor` report it for the tokens a manifest adds; a name-object key no catalog declares is the warning MANIFEST-019). An integer or array field must set `excludeFromLegacyKey: true` for now, because the legacy key reads strings only.
* A token with `$ref` needs `$schema` `.../token-types/alias.json`; a literal needs its real type schema.
* `--manifest <file>` is a `validate-manifest` option; `query` and `platform doctor` take `--platform <id>`.

## 3. Exporter contract

1. **Mint once.** Studio mints every uuid at its authoring boundary (tokens, relationships) and copies it into the manifest. The exporter never re-mints: the same record keeps the same uuid on every export. Formula-generated ids come from the stored ids, not regenerated ones.
2. **One file per artifact** under `extensions/`: one component, one mode set, one relationship set per file; token files as `*.tokens.json`. Stable file names (the component or set name) so a re-export produces a minimal diff.
3. **State, not history.** Write the end state of each entry. One `overrides[]` entry per target token. Two entries for one target are reported (MANIFEST-012, a warning now and an error from spec 1.0.0), so the exporter must still dedupe.
4. **Sorted output.** Files merge in sorted path order and arrays are written in a stable order, so exporting twice gives identical bytes.
5. **Deleted in Studio means deleted on disk.** Remove the file or entry; do not leave a stale one.
6. **Read back the applied dataset** (foundation plus manifest) rather than the manifest alone, to display and diff what a consumer gets. Today that is `design-data query --platform studio ... --format json`; `platform apply`, `diff`, `promote`, `demote` and `move` exist (phase 5).
7. **Keep your own ids.** Studio's concept ids, term ids and editor-only state have no place in `extensions/*` fragments. The root and each override can carry them under `$extensions` (reverse-DNS keys); otherwise keep a side map (Studio id to manifest uuid or name) in `data/studio/` on the editor branch.
8. **Validate on every export** with `validate-manifest` in CI; Studio's own validators do not replace it.

## 4. Phases

| Phase | What changes for Studio                                                                                                                                                                                                                                                                                         |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Now   | Value and `$ref` overrides, new tokens and aliases, `exclude`, new mode sets and ops, new components, relationships. `validate-manifest` and `platform doctor` run.                                                                                                                                             |
| 1     | Optional `reason` and `basis` on entries; `reason` required on new entries (existing entries stay valid without it). Checks for a manifest-owned uuid that already exists in the foundation, duplicate targets in one manifest (a warning now, an error at manifest spec 1.0.0), redundant and drifted entries. |
| 1b    | Token rename on the same uuid (`overrides[].name`). Done: a rename colliding with a name in the dataset is an error (MANIFEST-013).                                                                                                                                                                             |
| 2     | Registry terms as manifest data: done (`extensions/registry/`). New registries and categories, and four hard-coded vocabularies, still open up later.                                                                                                                                                           |
| 3     | Optional `uuid` on components, mode sets, modes, fields and terms; `op: replace` (done: MANIFEST-016) makes a same-name component, mode set or field replace explicit; `op: rename` is done for components and mode sets (MANIFEST-013) and open for modes, fields and terms.                                   |
| 4     | Done: `$extensions` slot on the manifest root, overrides and mode-set restrictions for Studio's ids and editor state.                                                                                                                                                                                           |
| 5     | `design-data platform apply`, `promote`, `demote`, `diff` and `move`. `promote`, `demote` and `move` require `--proposal <file under docs/proposals/>` and handle tokens and relationships only.                                                                                                                |

## 5. Open limits (verified today)

| Limit                                       | What happened when run                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Collision is an error                       | A new token reusing foundation uuid `bf24d15e-...` fails with MANIFEST-008. Studio keeps its own uuids out of the foundation's set.                                                                                                                                                                                                                                                                                                                                                                                                    |
| Duplicate target warns                      | Two `overrides[]` entries for one token validate with a MANIFEST-012 warning.                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `reason` is accepted                        | `reason` on an override, token, relationship, component or mode set validates.                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Rename is accepted                          | `name` on an override validates, alone or with `value` or `$ref`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Rename to a taken name is an error          | A name another token has fails with MANIFEST-013.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| New registry terms are accepted             | `extensions/registry/<registry>.json` with full term records validates; a platform-extension `termId` may name the new term. `facets`, `environment`, `relationship-contexts` and `behavior-exemptions` terms carry their data (values, `initial`, label and aliases, `reason`) and are refused only when it is missing. A term whose id the foundation or an earlier term holds is skipped with a MANIFEST-015 warning; the same id with different content in two manifests is a MANIFEST-009 error under `validate-manifest --peer`. |
| Unknown mode value warns                    | A token with `"interfaceLevel": "nope"` validates with a MANIFEST-014 warning.                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Replace without `op` warns                  | A component file named after a foundation component (`action-button`) with no `op` validates with a MANIFEST-016 warning: a warning now, an error at manifest spec 1.0.0. The same holds for a mode set or a field. Add `"op": "replace"`.                                                                                                                                                                                                                                                                                             |
| A real foundation field needs `op: replace` | A field file named after a foundation field (`alignment`) with no `op` validates with a MANIFEST-016 warning; with `"op": "replace"` it is silent.                                                                                                                                                                                                                                                                                                                                                                                     |
| `op: replace` is accepted                   | The same file with `"op": "replace"` validates with no MANIFEST-016. `op: replace` on a name the foundation lacks is a MANIFEST-016 warning, and any other `op` on a component or field is an error.                                                                                                                                                                                                                                                                                                                                   |
| Same-name component warns                   | Two component files with one name validate with a MANIFEST-012 warning (one entry per component).                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Component rename is accepted                | An `extensions/components/` file with `op: "rename"`, a foundation component's `uuid` and a new `name` validates; the old name no longer resolves.                                                                                                                                                                                                                                                                                                                                                                                     |
| Component rename needs a foundation uuid    | A rename whose `uuid` no foundation component holds, or whose new name another component has, fails with MANIFEST-013.                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Foundation mode-set rename is refused       | A rename entry for `colorScheme`, `scale` or `contrast` in `extensions/mode-sets/` fails with MANIFEST-013.                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Platform id not registered                  | An unregistered `platform` id is warning only. `studio` is registered.                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
