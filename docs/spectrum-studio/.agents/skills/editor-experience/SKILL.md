---
name: editor-experience
description: Evaluate or build a Spectrum Studio Objects editor (Structures, Styles or a new one) against the shared editor contract and standard. Use when reviewing, fixing or adding an editor, its panels, appearance fields, rule dialog or token pickers, or when an editor feels inconsistent, broken or slow.
---

<!-- Copyright 2026 Adobe. All rights reserved. -->

# Editor experience

The component editor adds criteria C11–C15 (`component-model`) and its own
procedure (`component-editor`).

Every Objects editor follows one contract and one standard. Structures is the
reference editor. Do not assume an editor works because it renders: run the
checks, then review against the standard.

- Contract: `src/panels/design/editorContract.ts`, explained in
  [references/contract.md](references/contract.md).
- Manifests: `src/panels/structures/editorDefinition.ts` and
  `src/panels/styles/editorDefinition.ts`.
- Standard: [references/standard.md](references/standard.md) (45 criteria).
- Current status: [references/parity-matrix.md](references/parity-matrix.md).

## Checks

```sh
pnpm --dir docs/spectrum-studio check:focused --only editor-contract-static,editor-picker-sources,preview-worker
```

All three are small. `editor-contract-static` covers regions, preview dispatch,
stories, tests, debt sections and the baselined rules. `editor-picker-sources`
proves pickers list foundation primitives only, never generated semantics.
Anything else (types, lint, domain tests) is heavy: follow
[verify-change](../verify-change/SKILL.md) and ask first.

## Evaluate mode

1. Run the checks. A failure is a finding; do not edit the baseline to pass.
2. Read the editor's manifest. For each region, open the named component and
   confirm it does what the region describes.
3. Fill the parity matrix against Structures. Mark ✅, ⚠️ or ❌ with file and line
   evidence. Never mark ✅ from reading names alone.
4. Review every standard criterion marked `A` or `T`. Pay most attention to the
   high-risk ones: WP-1, EM-3, ET-1, UL-1, RG-4, TE-3, PC-1 and PF-1.
5. Record each new problem as a `DEBT-###` row in the editor's section of
   `docs/known-debt.md`. Declare missing regions as `gap` in the manifest.
6. Report findings in plain English, highest severity first. Fixes go in a
   separate, approved plan.

## Build mode (new editor or new region)

1. Apply [parametric-systems-design](../../../../../.ai/skills/parametric-systems-design/SKILL.md):
   state the data owner, derivation and consumers first.
2. Add the preview kind to `editorPreviewKinds.ts` and a branch in
   `editorPreviewWork.ts`.
3. Put persisted data and narrow commands in `src/features/<name>`. Views call
   commands; they never assemble records or call `save*Atom` (WP-1).
4. Add `editorDefinition.ts`. Use `shared` components from `src/panels/design`
   first, then a Structures domain component marked `shareWith`, and only then a
   new component. Declare anything not built yet as a `gap` with a debt id.
5. Token fields use `TokenComboBox` fed from foundation primitives
   (`primitiveReferencesAtom` or `canonicalBaseAliasRows` with no semantics).
6. Every delete uses `notify.remove` with Undo. Every change that can break a
   reference runs the component-reference guard.
7. Keep editing panels outside `DerivedContentBoundary`; only derived preview
   content goes inside.
8. Add tests, at least one story and a `## <Label>` section in known-debt. Register
   the manifest in `tests/editor-contract-static.ts`.
9. Run the checks.

## Related skills

- [structures](../structures/SKILL.md): the reference editor's domain rules.
- [authoring-lifecycle](../authoring-lifecycle/SKILL.md): Save, Changes, Impact and reset.
- [component-catalog](../component-catalog/SKILL.md): shared controls and the token entry contract.
- [relationship-map](../../../../../.ai/skills/relationship-map/SKILL.md): dependency review.
- [verify-change](../verify-change/SKILL.md): selecting checks.
