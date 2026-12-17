<!-- Copyright 2026 Adobe. All rights reserved. -->

# Gap matrix

The current build scored against [`standard.md`](standard.md). Status is
`pass`, `partial`, `missing` or `not assessed`. Update a row, with evidence,
when a phase of `docs/component-editor-plan.md` changes it.

| Id | Status | Evidence and note |
|---|---|---|
| C1 | not assessed | The Action-button-only editor (`visualModel.ts`) was removed; the editor is now `features/components/editorModel.ts` for any component. Re-score with a test before marking pass. |
| C2 | missing | No source trail per value; planned in `resolve.ts` (Phase D). |
| C3 | missing | No exceptions in the current editor (Phase D). |
| C4 | not assessed | Structures hold layout slots (`features/structures/model.ts`); check for decoration fields before marking pass. |
| C5 | missing | Rules work on tokens and styles (`features/logic/model.ts`); no meanings yet. Out of scope for this release. |
| C6 | missing | No mapping between structure and component options (Phase D, `settings.ts`). |
| C7 | partial | Design-data recipes use `when` and `priority`; Studio structures treat overlap as a conflict (`features/structures/variants.ts`, DEBT-070). |
| C8 | not assessed | Confirm with a test in Phase D. |
| C9 | partial | Structures bind booleans to visibility only (DEBT-070, DEBT-071). |
| C10 | missing | Elements are untyped; typed slots wait on RFC #1801. Out of scope. |
| C11 | partial | `ComponentEditor` applies a change to all variations, one option or one exception. Awaiting visual review. |
| C12 | missing | Phase G. |
| C13 | missing | Phase F (`ZoomBar` on `useCanvasPanZoom`). |
| C14 | missing | Phase G. |
| C15 | not assessed | Checked by `editor-contract-static` once the new editor is registered (Phase H). |
