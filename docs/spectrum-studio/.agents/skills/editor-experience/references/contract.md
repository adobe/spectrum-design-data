<!-- Copyright 2026 Adobe. All rights reserved. -->

# The editor contract

`src/panels/design/editorContract.ts` describes what every Objects editor
provides. Each editor declares itself in an `editorDefinition.ts` next to its
panels. The file is a parity matrix in code: it does not render anything. The
`editor-contract-static` check reads it and compares it with the source tree.

## Regions

| Region         | What it is                                         | Structures (reference)        |
| -------------- | -------------------------------------------------- | ----------------------------- |
| `list`         | Objects list with add, select and delete           | `StructuresPanel`             |
| `metadata`     | Name, description, "Used in"                       | shared `DesignMetadataPanel`  |
| `layers`       | Element tree that drives selection                 | `StructureLayers`             |
| `canvas`       | Preview with selection, pan and zoom               | `StructurePreview`            |
| `properties`   | Variant options and Boolean properties             | shared `DesignProperties`     |
| `appearance`   | Token-bound appearance fields ("specs")            | shared `AppearanceControls`   |
| `rules`        | Rule dialog with a generated-token preview         | `StructureRuleDialog`         |
| `issues`       | InlineAlert diagnostics for the selected object    | shared `EditorIssues`         |
| `empty`        | Empty state when nothing is selected               | shared `EditorEmptyState`     |
| `permutations` | Read-only view of every generated combination      | `StructurePermutationsView`   |

## Region status

- `shared {component}`: a component from `src/panels/design` or `src/components`.
  The check confirms the file exists and the editor's UI imports it.
- `domain {component, shareWith?}`: a domain component `<component>.tsx` in one of
  the editor's UI directories. `shareWith` names another editor that should use
  it too, which marks it as the next candidate to move into `panels/design`.
- `gap {debt, note}`: missing or broken. `debt` must be a `DEBT-###` id that exists
  in `docs/known-debt.md`.
- `not-applicable {reason}`: the region does not make sense for this object. Use
  it only when the user agreed; otherwise declare a gap.

## Other fields

- `key`: the editor's preview worker kind. It must be in `EDITOR_PREVIEW_KINDS`
  and have a branch in `editorPreviewWork.ts`. Unknown kinds throw.
- `feature`: the `src/features/<name>` directory that owns persisted data and
  commands (WP-1).
- `ui`: the directories that render the editor. The check scans these for
  forbidden patterns.
- `EditScope` (`base`, `option`, `path`): the target of an appearance edit. One
  feature command should accept it (WP-5). Not used yet; the follow-up plan
  adopts it in both editors.

## Baselines

Some rules in `tests/editor-contract-static.ts` have known violations. Each is
listed with its debt id. The check fails when a new violation appears **and**
when a baselined one is fixed, so the list stays accurate. When you fix one,
remove its baseline entry and close the debt item in the same change.

## Changing the contract

Add a region only when at least one editor implements it and the user wants it
in every editor. Update both manifests, this table and the standard together.
