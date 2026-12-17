# Manifest extensions conformance fixtures

Exercises the Layer 2 platform manifest's `extensions/` **directory** loader
(`packages/design-data-spec/spec/manifest.md#extensions-directory`): a sibling
`extensions/` tree (or a custom name via the manifest's `extensionsDir` field)
whose category subdirectories (`tokens/`, `components/`, `fields/`,
`guidelines/`, `mode-sets/`, `platform-extensions/`, `relationships/`,
`implementations/`, `registry/`) are discovered,
glob+merged in sorted path order, per-fragment schema-validated, and spliced
into the manifest before it's applied to the graph.

* `base/dataset.json` — a shared minimal seed graph (three foundation tokens:
  `btn-bg`, `btn-fg`, `chk-bg` on the `button`/`checkbox` components, plus a
  foundation `button` component with two default `implementations` rows), loaded
  once per case before that case's `manifest.json` is applied via
  `apply_configured`.
* `valid/<case>/` — `manifest.json` + an `extensions/` (or custom-named) tree
  that must apply cleanly. `expected.json` optionally carries behavior
  predicates asserted against the post-apply graph:
  ```jsonc
  {
    "relationships": {
      "byUuid": { "<uuid>": { "count": 1, "value": "8px" } },
      "absent": ["<uuid>"],
    },
    "registryData": {
      "facets": {
        "<id>": { "interaction": true, "values": [], "stateName": "x" },
      },
      "environment": { "<id>": { "initial": "x", "values": [] } },
      "relationshipContextWords": { "<word>": ["<term id>"] },
      "behaviorExemptions": { "<component>": "<reason>" },
    },
    "components": { "present": ["tab-bar-ios"] },
    "fields": { "present": ["hapticStyle"] },
    "modeSets": { "present": ["interfaceLevel"] },
    "guidelines": { "present": ["ios-haptics"] },
    "tokens": { "orderByUuid": ["<uuid-1>", "<uuid-2>"] },
    "implementations": {
      "<component>": [
        /* exact merged rows */
      ],
    },
  }
  ```
  A case that only needs to prove "loads clean" uses `{}`.
* `invalid/<case>/` — `manifest.json` + tree that must fail `apply_configured`.
  `expected-errors.json` is `{ "errors": [{ "message_pattern": "..." }] }`;
  every pattern (regex) must match the single returned error message.

Rust SDK drives these fixtures in `sdk/core/src/lib.rs` via the
`manifest_extensions_conformance` (pass/fail + error message matching) and
`manifest_extensions_behavior` (post-apply graph predicates) test modules.
The boolean option regression test derives an invalid case from
`valid/injects-component-option-extension` and checks that value aliases fail
with an error naming the option and component.

| Case                                                         | Intent                                                                                                                                       |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `valid/injects-component`                                    | A `components/` fragment is injected as a Platform-layer component.                                                                          |
| `valid/injects-platform-extension`                           | A `platform-extensions/` fragment is injected.                                                                                               |
| `valid/injects-component-option-extension`                   | String value aliases and a boolean option name alias without `values` are injected via `componentOptions`.                                   |
| `valid/extensions-slot`                                      | A namespaced `$extensions` object on a token, relationship, component, mode-set and field applies cleanly.                                   |
| `invalid/extensions-key-not-namespaced`                      | A mode-set `$extensions` key that is not a reverse-DNS namespace (`studio`) fails schema validation.                                         |
| `invalid/extensions-token-key-not-namespaced`                | The same for a token (`Studio`).                                                                                                             |
| `invalid/extensions-not-object`                              | A field `$extensions` that is not an object fails schema validation.                                                                         |
| `valid/manifest-extensions-slot`                             | A namespaced `$extensions` object on the manifest root, an `overrides[]` entry and a `modeSetRestrictions` entry applies cleanly.            |
| `invalid/manifest-extensions-key-not-namespaced`             | A manifest-root `$extensions` key that is not a reverse-DNS namespace (`Studio`) fails schema validation.                                    |
| `invalid/manifest-extensions-closed-object`                  | `$extensions` on `formatting`, which stays closed, fails schema validation.                                                                  |
| `valid/registry-adds-term`                                   | A `registry/states.json` term (and its alias) joins the registry and a platform-extension crosswalk to it validates.                         |
| `valid/registry-duplicate-foundation-term`                   | A term the foundation registry already holds is not added; the foundation record (precedence 50) is kept.                                    |
| `valid/registry-adds-facet`                                  | A `registry/facets.json` term carries `values`, `source`, `stateName` and `blocksInteraction` into the facet lookup.                         |
| `valid/registry-adds-environment`                            | A `registry/environment.json` term carries `values` and `initial`; the foundation `direction` property stays.                                |
| `valid/registry-adds-relationship-context`                   | A `registry/relationship-contexts.json` term resolves its label and alias words as a context head.                                           |
| `valid/registry-adds-behavior-exemption`                     | A `registry/behavior-exemptions.json` term carries its `reason`.                                                                             |
| `invalid/registry-facets-missing-data`                       | A facet term without `values` and `source` is an error: it would be a valid id with an empty record.                                         |
| `invalid/registry-environment-missing-data`                  | An environment term whose `initial` is not one of its `values` is an error.                                                                  |
| `invalid/registry-relationship-contexts-missing-data`        | A relationship-context term without a non-blank `label` is an error.                                                                         |
| `invalid/registry-relationship-contexts-blank-alias`         | A relationship-context alias that is blank is an error.                                                                                      |
| `invalid/registry-behavior-exemptions-missing-data`          | A behavior-exemption term without a `reason` is an error.                                                                                    |
| `invalid/registry-term-malformed`                            | A registry term without `label` fails `registry-extension.schema.json`.                                                                      |
| `invalid/registry-unknown-registry`                          | A registry file naming no known registry is an error.                                                                                        |
| `valid/injects-field`                                        | A `fields/` fragment is injected.                                                                                                            |
| `valid/integer-field-token`                                  | An integer-valued manifest field and a token whose name object holds it as an integer: loads clean.                                          |
| `valid/injects-guideline`                                    | A `guidelines/` fragment is injected.                                                                                                        |
| `valid/injects-mode-set`                                     | A `mode-sets/` fragment is injected (declare-or-replace by name).                                                                            |
| `valid/injects-relationship`                                 | A `relationships/` plain-add fragment is injected.                                                                                           |
| `valid/override-relationship-by-uuid`                        | An `op: "override"` entry replaces a plain add sharing its `uuid`, regardless of file sort order.                                            |
| `valid/plain-add-uuid-collision-append`                      | Two plain adds sharing a `uuid` both append rather than one overwriting the other.                                                           |
| `valid/remove-relationship-by-uuid`                          | An `op: "remove"` entry deletes the matching relationship.                                                                                   |
| `valid/tokens-sorted-order`                                  | Multiple `tokens/*.tokens.json` files concatenate in sorted path order.                                                                      |
| `valid/token-type-schema`                                    | A `tokens/` entry may carry a `$schema` token-type URL, as a foundation token does.                                                          |
| `valid/later-file-wins`                                      | Two `components/` fragments declaring the same component name dedupe to one, later file wins.                                                |
| `valid/custom-extensions-dir`                                | The manifest's `extensionsDir` field is honored in place of the default `extensions/` name.                                                  |
| `valid/override-entry-skips-schema-validation`               | An `op: "override"` relationship entry is not schema-validated against `relationship.schema.json` (only plain adds are).                     |
| `valid/implementations-upsert-foundation-row`                | An `implementations/` row replaces the foundation default sharing its `importPath` and is stamped with the manifest `platform`.              |
| `valid/implementations-later-file-wins`                      | Two fragments upserting the same stamped row dedupe by `implementation` id; the later file wins.                                             |
| `valid/implementations-remove-row`                           | An `op: "remove"` selector deletes the matching foundation default.                                                                          |
| `valid/implementations-platform-local-component`             | A fragment may target a component added by the same manifest's `components/`.                                                                |
| `valid/implementations-other-owner-untouched`                | A row stamped with a different `implementation` id is never matched by another owner's upsert.                                               |
| `invalid/override-missing-uuid`                              | An `op: "override"` relationship entry missing `uuid` fails loudly.                                                                          |
| `invalid/unknown-term-id`                                    | A `platform-extensions/` fragment referencing a non-existent `termId` fails loudly.                                                          |
| `invalid/component-missing-name`                             | A `components/` fragment missing `name` fails Layer 1 fragment schema validation.                                                            |
| `invalid/field-invalid-kind`                                 | A `fields/` fragment with an invalid `kind` enum value fails schema validation.                                                              |
| `invalid/guideline-invalid-category`                         | A `guidelines/` fragment with a `category` that is not a string fails schema validation (an unregistered string is SPEC-139).                |
| `invalid/mode-set-missing-default`                           | A `mode-sets/` fragment missing the required `default` field fails Layer 1 fragment schema validation.                                       |
| `invalid/platform-extension-missing-extends`                 | A `platform-extensions/` fragment missing `extends` fails schema validation.                                                                 |
| `invalid/component-option-extension-missing-component`       | A `componentOptions[]` entry missing the required `component` field fails schema validation.                                                 |
| `invalid/component-option-extension-unknown-component`       | A `componentOptions[]` entry referencing a component that doesn't exist fails loudly.                                                        |
| `invalid/component-option-extension-unknown-option`          | A `componentOptions[]` entry referencing an option that doesn't exist on an existing component fails loudly.                                 |
| `invalid/component-option-extension-unknown-canonical-value` | A `componentOptions[].values[]` entry must reference a value declared by the canonical component option.                                     |
| `invalid/token-invalid-uuid`                                 | A `tokens/*.tokens.json` fragment with a malformed `uuid` fails schema validation.                                                           |
| `invalid/token-scale-index-string`                           | A `scaleIndex` written as text (`"100"`) fails schema validation: it is an integer.                                                          |
| `valid/token-scale-index-integer`                            | A `scaleIndex` written as an integer (`100`) applies cleanly.                                                                                |
| `invalid/token-unknown-type-schema`                          | A `tokens/` entry whose `$schema` is not a `token-types/*.json` URL fails schema validation.                                                 |
| `invalid/relationship-missing-scope`                         | A `relationships/` plain-add fragment missing `scope` fails schema validation.                                                               |
| `invalid/extensions-dir-parent-traversal`                    | `extensionsDir` containing a `..` component is rejected.                                                                                     |
| `invalid/extensions-dir-absolute-path`                       | An absolute `extensionsDir` path is rejected.                                                                                                |
| `invalid/unknown-subdir-name`                                | An unrecognized subdirectory directly under `extensions/` (not one of the known categories) is rejected by name.                             |
| `invalid/implementations-unknown-component`                  | An `implementations/` fragment naming a component absent from the catalog fails loudly.                                                      |
| `valid/component-rename`                                     | A component `op: "rename"` entry renames the foundation `button` (given a uuid by `foundation-extras.json`); the old name is gone.           |
| `invalid/component-rename-unknown-uuid`                      | A rename whose `uuid` no foundation component holds is `MANIFEST-013`.                                                                       |
| `invalid/component-rename-collision`                         | A rename to a name another foundation component has is `MANIFEST-013`.                                                                       |
| `invalid/component-rename-collides-with-manifest-component`  | A rename to a name a component of the same manifest adds is `MANIFEST-013`.                                                                  |
| `invalid/component-rename-twice`                             | Two renames of one component are `MANIFEST-013`.                                                                                             |
| `invalid/component-rename-extra-field`                       | A rename entry that carries a field beyond `op`, `uuid`, `name`, `basis` and `reason` fails loudly.                                          |
| `invalid/component-rename-missing-uuid`                      | A rename entry without `uuid` fails loudly.                                                                                                  |
| `invalid/component-rename-name-malformed`                    | A rename entry whose `name` breaks the component name pattern fails loudly.                                                                  |
| `valid/mode-set-rename`                                      | A mode-set `op: "rename"` entry renames a mode set (given a uuid by `foundation-extras.json`); the old name is gone, modes and default stay. |
| `valid/mode-set-rename-with-add-mode`                        | A rename plus `addMode` (by the new name) on one set applies.                                                                                |
| `invalid/mode-set-rename-foundation`                         | A rename of `colorScheme` (a foundation set) is `MANIFEST-013`.                                                                              |
| `invalid/mode-set-rename-unknown-uuid`                       | A mode-set rename whose `uuid` no set holds is `MANIFEST-013`.                                                                               |
| `invalid/mode-set-rename-collision`                          | A mode-set rename to a name another set has is `MANIFEST-013`.                                                                               |
| `invalid/mode-set-rename-twice`                              | Two renames of one mode set are `MANIFEST-013`.                                                                                              |
| `valid/mode-set-rename-swap`                                 | Two mode sets exchange names in one manifest; each keeps its modes and uuid.                                                                 |
| `invalid/mode-set-rename-reserved-key`                       | A rename to a name-object key such as `property` is `MANIFEST-013`.                                                                          |
| `invalid/mode-set-rename-extra-field`                        | A mode-set rename entry with a field beyond `op`, `uuid`, `name`, `basis` and `reason` fails loudly.                                         |
| `invalid/field-op-rename`                                    | `op: "rename"` on a `fields/` entry is a load error: only components rename.                                                                 |
| `invalid/implementations-remove-no-match`                    | An `op: "remove"` matching no owned row fails loudly.                                                                                        |
| `invalid/implementations-row-missing-reference`              | A row with neither `package` nor `importPath` fails schema validation.                                                                       |
| `invalid/implementations-unknown-op`                         | An `op` other than `"remove"` fails schema validation.                                                                                       |
| `valid/rename-token`                                         | An `overrides[]` entry with `name` renames a token on the same `uuid`.                                                                       |
| `invalid/rename-collision`                                   | A rename to a name another token has is MANIFEST-013.                                                                                        |
| `invalid/rename-many-targets`                                | A rename whose target is a query matching several tokens is MANIFEST-013.                                                                    |
| `invalid/rename-name-malformed`                              | A `name` that is not a name object fails schema validation.                                                                                  |
