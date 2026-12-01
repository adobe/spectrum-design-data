<!-- Copyright 2026 Adobe. All rights reserved. -->

# Editor experience standard

Every Objects editor (Structures, Styles and any new one) meets these criteria.
Structures is the reference. Status for each editor lives in its baseline report,
not here.

**Verify:** `check` = an automated small check (id given), `T` = a focused tsx test
in the change, `St` = a Storybook story, `A` = agent or human review.

## User decisions (binding)

- "Specs" means the appearance fields in the editor.
- Generated semantics are never picker options in any editor, whether the
  object's own or another object's (TE-3).
- Styles matches Structures on: Boolean properties, layers, Permutations, canvas
  pan/zoom and selection, the rule dialog with a generated-token preview, Undo on
  every delete, per-field Changes reset, and bindings behavior (PR-3).
- `hidden` on a token means "Not published". Label it; never filter or overload it (TE-2).

## WP — Write path and ownership

| ID   | Criterion | Verify |
| ---- | --------- | ------ |
| WP-1 | Every persisted edit goes through a narrow feature command. Views and panels never assemble or save whole records. | check `editor-contract-static` (no `save*Atom` in UI) + A |
| WP-2 | Edits that touch several documents (for example Registry plus the object) are one atomic write through `withValidatedAuthoringUpdates`. | T |
| WP-3 | Each feature has one write helper that applies validation, numeric batching and publication sync; every command uses it. | A |
| WP-4 | Ids and defaults for new objects are created in the feature, not the UI. | A |
| WP-5 | Appearance edits route through one command that takes an `EditScope` (base, option or element path). No copies of the routing. | A |

## EM — Edit mode and guards

| ID   | Criterion | Verify |
| ---- | --------- | ------ |
| EM-1 | Every mutating atom rejects writes outside Edit mode. | T |
| EM-2 | Undo follows the same Edit-mode rule as the action it reverses. | T |
| EM-3 | The component-reference check runs on every change that can break a component reference, including removing or re-pointing a color role. | T (remove a referenced item, expect an error) |
| EM-4 | Outside Edit mode nothing looks editable. | St + A |

## ET — Edit target and preview

| ID   | Criterion | Verify |
| ---- | --------- | ------ |
| ET-1 | The edit target comes from the same state as the preview, so switching objects or remounting cannot split them. | T + St |
| ET-2 | The UI always shows whether the base or a named option is being edited. | St + A |
| ET-3 | Preview selection is kept per object and cleared when the object is deleted. | T |

## UL — Delete, Undo and lifecycle

| ID   | Criterion | Verify |
| ---- | --------- | ------ |
| UL-1 | Every delete (object, element, option, Boolean, role) goes through `notify.remove`, with a store-aware `run` where possible. That applies the notifications rule: items get an Undo toast, small parts delete silently (Changes is their undo), and anything removing exported names confirms first. | check `editor-contract-static` + St |
| UL-2 | Undo restores the same ids and publications. | T |
| UL-3 | Delete checks dependents first and names them when it blocks. | T |
| UL-4 | Delete removes data the object owns (`examples`, preview state) and keeps publication identities. | T |
| UL-5 | Rename reconciles Registry terms; no orphan names. | T |
| UL-6 | The object's lifecycle kind is declared in `notifications/lifecycleKinds.ts`. | A |

## RG — Rules and generation

| ID   | Criterion | Verify |
| ---- | --------- | ------ |
| RG-1 | Rule eligibility is one feature predicate (Structures: `isGeneratingBinding`), and the dialog's labels match it. | T |
| RG-2 | The rule dialog previews the exact tokens it will generate before Apply. | St |
| RG-3 | Changing a bound value regenerates dependent semantics with no manual step. | T |
| RG-4 | Generation problems show per object. One bad object or row never blanks every output. | T |
| RG-5 | A rule application can be added and removed from the editor. | St + A |

## TE — Token entry and hidden generated semantics

| ID   | Criterion | Verify |
| ---- | --------- | ------ |
| TE-1 | Every token field uses the shared `TokenComboBox` contract. No local forks, sentinels or key handlers. | A |
| TE-2 | Pickers list foundation primitives only. Unpublished primitives are labelled, not filtered. | check `editor-picker-sources` |
| TE-3 | Generated semantics are never picker options in any editor. | check `editor-picker-sources` |
| TE-4 | Generated outputs are viewable read-only from their owner (preview, Permutations, Tokens browser). | St + A |
| TE-5 | Each field shows its source binding; the Tokens/Values toggle changes only the label. | St |

## ID — Identity

| ID   | Criterion | Verify |
| ---- | --------- | ------ |
| ID-1 | Generated identities persist and round-trip through the portable contract. | T |
| ID-2 | Renaming or reordering a source does not change published ids (DEBT-017). | T |

## PC — Persistence, Changes and impact

| ID   | Criterion | Verify |
| ---- | --------- | ------ |
| PC-1 | Every persisted edit shows in Changes under the editor's own topic, one addressed row per field, and resetting a row restores only that field. | T |
| PC-2 | Portable contract changes include a lossless migration. Incompatible local browser state is reset (Working rule 7). | A + T |
| PC-3 | "Used in" lists every dependent (components, structures, styles). | T |

## DG — Feedback and empty states

| ID   | Criterion | Verify |
| ---- | --------- | ------ |
| DG-1 | A failed edit shows an InlineAlert or toast and leaves state unchanged; the message clears on the next successful edit. | T + St |
| DG-2 | Invalid data loads and shows diagnostics instead of throwing (Working rule 2). | T |
| DG-3 | Empty and error states use the same components and wording pattern as Structures. No new copy without a request. | A |

## PR — Parity and reachability

| ID   | Criterion | Verify |
| ---- | --------- | ------ |
| PR-1 | Every region in `EDITOR_REGIONS` is declared in the editor's `editorDefinition.ts`; each gap names a known-debt item. | check `editor-contract-static` |
| PR-2 | No unreachable UI, unused props (such as an ignored `onUndo`) or stray `.new`/`.bak`/`.orig` files. | check `editor-contract-static` (files) + A |
| PR-3 | The user's parity list holds in both editors, or the gap is declared. | check `editor-contract-static` + A |
| PR-4 | The same interaction (selection, keyboard, add flow) works the same way in every editor. | St + A |

## PF — Performance

| ID   | Criterion | Verify |
| ---- | --------- | ------ |
| PF-1 | Typing never blocks. Derivation runs in `useEditorPreview`; only derived content sits inside `DerivedContentBoundary`, never the editing panels. | A (+ profile when lag is reported) |
| PF-2 | Numeric edits are batched (`deferNumericBatch`) in every write path. | A |
| PF-3 | Memoized views get stable props. Text fields commit validation on blur, not every keystroke. | A |

## PS — Process and coverage

| ID   | Criterion | Verify |
| ---- | --------- | ------ |
| PS-1 | Each editor has tsx tests in the `test:ci` inventory, and a preview branch in `computeEditorPreview`. | check `editor-contract-static` + `preview-worker` |
| PS-2 | Each editor has stories for its main panels, rule dialog and properties. | check `editor-contract-static` (at least one) + A |
| PS-3 | Each editor has a `## <Label>` section in `docs/known-debt.md`. | check `editor-contract-static` |
| PS-4 | The domain skill's text matches the code. | A |
