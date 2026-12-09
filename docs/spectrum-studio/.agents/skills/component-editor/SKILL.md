---
name: component-editor
description: Procedure for building and changing the Spectrum Studio component editor (left panel layers and properties, Design and Grid canvas, zoom bar, action bar, right panel with Preview options, Layout and Appearance, exceptions and Not allowed). Use when implementing a phase of docs/component-editor-plan.md, changing src/views/components or src/panels/components, or replacing ComponentVisualEditor. Lists the reuse map and agent guardrails.
---

<!-- Copyright 2026 Adobe. All rights reserved. -->

# Component editor

Plan: [`docs/component-editor-plan.md`](../../../docs/component-editor-plan.md).
Model: the `component-model` skill. The editor is
`src/views/components/ComponentEditor.tsx`, with stories and play tests in
`ComponentEditor.stories.tsx`.

## Before a phase

Read, in order: the plan, `docs/component-model.md`,
`parametric-systems-design`, `component-catalog`, `editor-experience`. Then
state owner → derivation → consumers for the change.

## Procedure for one phase

1. Pick one phase. One phase per PR; do not start the next.
2. List the criteria (C1–C15) and decisions (D#, E#) it touches.
3. Look up every UI piece in the plan's reuse map. Use that component.
4. Write the data change first, with tests, then the UI.
5. Run the round-trip and reference-fixture tests after any model change.
   Explain every changed outcome.
6. Run the phase's exit checks with the bounded runner
   (`pnpm check:focused --only <id>`).
7. Update `component-model/references/gap-matrix.md` for criteria that moved.
8. Report "Decisions I made" and "Questions" at the end.

## Guardrails

1. Never compute a value in a panel or the canvas. Call `resolve` or the
   projection.
2. Never copy structure or style data into a component; store the id.
3. Never add a control if the reuse map has one. If unsure, stop and ask.
4. Every new function gets a test; every decision touched gets a tagged test
   (`// D2`).
5. Preview selection, state, modes, zoom and the selected layer are view
   state. Never saved.
6. Differences from design-data are diagnostics, never errors that block
   loading.
7. Do not add Boolean binding to component layers. Structures keep theirs
   for now (DEBT-071).
8. Use the bounded Studio check runner only. Ask before browser checks.
9. Do not commit or push unless asked.

## Performance

- Draw with the WebAssembly renderer as SVG (`useEditorPreview`), not live
  React components.
- One dataset per authored source. Option, state, mode, pan and zoom never
  rebuild it.
- Cache SVG per source, selection, state and modes.
- Pan and zoom change only a CSS transform (C13).
- The Grid renders only cells near the viewport.

## Regions

| Region | Contents |
|---|---|
| Header | Name, counts (properties, exceptions, rules off) as action bar badges |
| Left panel | Details; Layers (`StructureLayers` pattern, add structure or element); Properties |
| Canvas | Design view: one editable sample with hover "+" insert, option rows below. Grid view: every combination. Floating `ZoomBar`. |
| Action bar | `ViewSwitcher` (Design, Grid, Preview), `PreviewToolbar` modes and adaptive controls |
| Right panel | Preview options `SubPanel`; Exceptions; Layout and Appearance tabs for the selected layer |

Declare every region in `panels/components/editorDefinition.ts` so
`editor-contract-static` checks it.
