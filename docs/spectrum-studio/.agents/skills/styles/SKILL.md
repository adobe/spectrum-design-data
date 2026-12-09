---
name: styles
description: How Styles work in spectrum-studio. Use when touching Styles (text, icon, background, border and shadow recipes), their appearance bindings, variant options and differences, interaction rule applications, color roles, generated Style tokens, or the Style editor, canvas and Permutations views. Covers the model, generation, write commands, persistence and known debt.
---

<!-- Copyright 2026 Adobe. All rights reserved. -->

# Styles

Components apply styles by id; see `component-model`.

Code: `src/features/styles/`. UI: `src/panels/styles/`, `src/views/styles/`, composed in
`src/pages/Design.tsx`. Structures is the reference editor; follow `editor-experience` for any
editor change and keep `panels/styles/editorDefinition.ts` current.

## Stored model (`model.ts`)

- `StylesDocument` (`schemaVersion` 1) holds `recipes`, `publications` (durable generated
  identities), `examples` (sample icons) and `colorRoles`. It persists through
  `stylesDocumentAtom` (`state.ts`, key `design/styles`) and is checked by `isStylesDocument`.
- A `StyleRecipe` has a `kind` (`STYLE_KINDS`), a Registry `name` reference, a `classification`, a
  base `appearance`, variant `options`, per-option `differences` (only what changes) and
  interaction rule `applications`, plus an optional `description` (`setStyleDescriptionAtom`).
  Styles have no layers and no Boolean properties: a Style has no child elements to show or hide.
- Appearance fields bind with `{ $ref }` to a token or `{ value }` for a literal. Color is either a
  single binding or color families with a scale index. Shadow references an Elevation level and
  never copies its values. Line height references a typography metric.
- Session state (selected Style, preview option, sample text and icons, shown state) is separate
  from authored data. Preview switches must not change the authored base.

## Generation (`generation.ts`, `artifacts.ts`)

- `buildStylesForSource(reconcileStyleSource(source))` is the one generation path. It returns rows
  and issues; one bad row never blanks the other Styles.
- A `StyleRuleApplication` applies a conditional rule and lists the rule `outputIds` (states such as
  hover) it generates. A non-zero offset needs a scale reference; a literal color only works with
  offset 0.
- `previewStyleApplication` previews a candidate application through that same path. The rule
  dialog uses it, so the preview equals what Apply saves. Do not compute token names in a component.
- Generated Style tokens are hidden from the pickers of the Style that generates them
  (`editor-picker-sources`).

## Write commands (`state.ts`)

Views call narrow commands and never assemble `StyleRecipe` records themselves:
`createStyleAtom`/`addStyleAtom`, `renameStyleAtom` (reconciles Registry terms),
`editStylePropertiesAtom`, `editStyleAppearanceAtom` (writes to the edit target the preview shows),
`resetStyleOptionAppearanceAtom`, `addStyleApplicationAtom` (optional `outputIds`, validated
against the rule), `setStyleApplicationOutputsAtom`, `removeStyleApplicationAtom`/`restore…`,
`removeStyleAtom`/`restoreStyleAtom` and the color-role commands. Every delete goes through
`notify.remove` with its restore command. Commands throw plain-English messages on invalid input;
views show them as `InlineAlert`s.

## Persistence, Changes and Impact

Styles has its own Changes topic with per-field reset through the shared Changes panel. Save,
Cancel, reload and reset cover the whole document. Follow `authoring-lifecycle` when adding stored
fields, and use a lossless migration if the stored shape changes.

## UI

The editor (`StyleDesignView`) uses the shared design panels (`DesignMetadataPanel`,
`DesignProperties`, `EditorIssues`, `EditorEmptyState`), the shared `useCanvasPanZoom` hook for the
canvas, and `StyleRuleDialog` for rules. Clicking a canvas sample selects its option and state
(`stylePreviewForSample`). Permutations is a read-only grid. Stories exist for the sample,
appearance fields, color roles and the rule dialog.

## Known debt

A Style token with a validation error is left out of the component token catalog
(`buildComponentTokenCatalog`) rather than blocking other edits; the Styles editor still shows
its issue. DEBT-067 in `docs/known-debt.md`: the component's missing-token message doesn't yet
name the Style or the hidden foundation that caused it.

## Checks

`styles-lifecycle`, `style-previews`, `design-panels`, `editor-contract-static`,
`editor-picker-sources` and `preview-worker` through `pnpm check:focused --only <id>`. Add
`changelog-parity` when stored data changes.
