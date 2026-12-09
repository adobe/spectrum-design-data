<!-- Copyright 2026 Adobe. All rights reserved. -->

# Component editor plan

The v3 design is built in `ComponentEditor` and replaced the old editor
(`ComponentVisualEditor`) and the `ComponentEditorDraft` prototype in Phase H.
The model and decisions D1–D25
and E1–E13 are in [component-model.md](component-model.md).

## Systems check (owner → derivation → consumers)

```mermaid
flowchart LR
  S[Structures] --> C[Component record<br/>features/components]
  ST[Styles] --> C
  C --> P[projection.ts]
  P --> R1[visual recipe<br/>parts, when, priority]
  P --> R2[relationships<br/>scope.options, $ref]
  P --> R3[declaration<br/>options, anatomy, constraints]
  R1 & R2 & R3 --> W[WASM renderer]
  W --> SVG[Design and Grid views]
  P --> CH[Changes, Impact, Save, export]
```

- **Owner:** `src/features/components/` (`ComponentRecord`). Structures and
  Styles are referenced by id, never copied.
- **Derivation:** `projection.ts` turns the record into the three design-data
  shapes. `resolve.ts` answers "what is this value in this combination, and
  where did it come from" with the same rules (most specific wins, then
  priority).
- **Consumers:** the renderer, the canvas, the right panel's sources,
  Changes, Impact, Save/reset, export.
- **View-only state:** preview selection, state, modes, zoom, selected layer,
  active view. Never saved.

| Editor idea | Studio record | Design data |
|---|---|---|
| Name, description, category | record details | `components/<id>.json` `displayName`, `description`, `meta.category` |
| Layers | `layers[]` | `visuals.parts`, `components.anatomy` |
| Structure settings | `layers[].settings` | `components.options`, or fixed part values |
| Own property | `properties[]` | `components.options` |
| Difference for one option | `differences` with one condition | `props[]` entry, `when.options` with one key |
| Exception | `exceptions[]` | `props[]` entry, `when.options` with several keys, `priority` if needed |
| Not allowed | `constraints[]` | `components.constraints` |
| Token binding | `$ref` on a part field | `relationships[]` with `scope.options` |
| States | existing `states` | `behaviors` facets → `when.facets` |

`components/action-button.json` already has `constraints` in this shape, so
Not allowed needs no new design-data field.

## Phases

One phase per PR. A phase is done when its exit check passes. Use only the
bounded runner (`pnpm --dir docs/spectrum-studio check:focused --only <id>`).
No browser checks without Nate's approval.

| Phase | Work | Exit |
|---|---|---|
| A | Delete the v1 prototype. Rename the "Permutations" label to "Grid" (keep the `permutations` region id and file names). | No "Permutations" label in `src/`; touched files type-check. |
| B | This doc and `component-model.md`; ROADMAP, gap register, known debt; `component-model` and `component-editor` skills; `component-model.mdc` rule; links from related skills. | Docs and skills reviewed. |
| C | Model manifest; owner check; decision tags and their check; Action button and Number field reference fixtures; `ComponentsDocument` schemaVersion 2 → 3 with a migration; `component-model-change` skill. | New small checks registered and passing. |
| D | `composition.ts`, `settings.ts`, `differences.ts`, `constraints.ts`, `resolve.ts`, `projection.ts`, `importer.ts`; Changes, Impact, Save and reset for new fields. | Round trip for both components; upstream-change test; one test per D1, D2, D4, D6, C8. |
| E | Generic `visualRuntime.ts`: no hard-coded Action button; one dataset per authored source; render through `useEditorPreview`. | Scenes match the embedded renderer; timing recorded. |
| F | Shared `src/components/canvas/ZoomBar.tsx` on `useCanvasPanZoom`, adopted by Structure, Style and Component canvases. | Story with play tests. |
| G | Editor UI: left panel, Design view, Grid view, action bar, right panel with Preview options, header badges, empty state. | Every editor contract region is `shared` or `domain`, or a `gap` with a debt id. |
| H | Point `editorDefinition.ts` at the new editor; delete `ComponentVisualEditor`, Action-button-only paths and the Draft. | Component checks pass with `--scope-approved`; one approved browser check. |
| I | Build Number field from empty. | Round trip and reference fixture pass. |

## Performance rules

- One dataset per authored source. Never rebuild for option, state, mode,
  pan or zoom.
- Cache each SVG by source, selection, state and modes.
- Pan and zoom only change a CSS transform.
- Grid renders only cells near the viewport.
- Measure cold load, edit-to-preview and Grid scrolling in the Phase E and G
  PRs. Target: edit-to-preview under 100 ms warm. Report misses before
  adding complexity.

## Reuse map

Use the existing component. If nothing fits, ask Nate before building one.

| Editor piece | Reuse |
|---|---|
| Panels, sections, tabs | `Panel`, `SubPanel`, `SubPanelTabs`, `NestedPanelAccordion` |
| Details | `StructureMetadataPanel` pattern; `components/fields` wrappers |
| Layers tree | `StructureLayers` without `PropertyBindingIcon` / `createBooleanProperty` |
| Add structure or element | `AddStructureElement` |
| Hover "+" insert | `StructureDesignView` insert pattern |
| Properties | `StructureProperties`, `PreviewListItem` |
| Exceptions and Not allowed conditions | `logic/RuleEditorDialog`, `ConditionList`, `LogicButton` |
| Layout tab | `DesignEditorPanel`, `DesignValueDisplay`, `TokenComboBox` |
| Appearance tab | `AppearanceControls`, `appearanceSections` |
| Preview options | `components/fields` `Picker` and switches inside a `SubPanel` |
| Pickers, numbers | `components/fields/Picker`, `NumberField` |
| Icons | `IconSamplePicker`, `CategoryIcon` |
| Design / Grid / Preview | `ViewSwitcher` |
| Modes and adaptive | `PreviewToolbar`, `ModeSetPicker`, `ModeSetControl`, `AdaptiveControlsMenu` |
| Pan and zoom | `useCanvasPanZoom` + `ZoomBar` |
| Grid layout | `structureCanvasGrid` |
| Header counts | Style/Structure action bar badges |
| Issues, empty | `EditorIssues`, `EditorEmptyState`, `DerivedContentBoundary` |
| Toasts, delete confirm | `useNotify` |
| Read only | `EditOnly`, `useIsReadOnly` |

## Out of scope

Meanings and appearance rules, typed slots (RFC #1801), named conditions,
scale rules, promote-to-shared, live interactive preview, removing Boolean
binding from structures.
