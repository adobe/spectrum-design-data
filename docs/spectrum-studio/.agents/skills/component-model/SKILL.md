---
name: component-model
description: The Spectrum Studio component model. Use for any work on components, the component editor, structure settings used by components, component properties, differences, exceptions, Not allowed combinations, slots, or how components map to design-data recipes, relationships and declarations. Covers the objects, decisions D1–D25 and E1–E13, value resolution, the checkable standard (C1–C15) and the current gaps.
---

<!-- Copyright 2026 Adobe. All rights reserved. -->

# Component model

The source of truth is [`docs/component-model.md`](../../../docs/component-model.md).
Read it before changing component data or behavior. This skill does not repeat
its decisions; it tells you how to apply them.

## When to use

- Changing `src/features/components/` or the component editor.
- Changing structures or styles in a way components consume.
- Mapping components to design-data `visuals`, `relationships` or
  `components` declarations.

For building the editor itself, also read the `component-editor` skill. To
change the model itself (decisions, fields, saved shape), follow the
`component-model-change` skill.

## The model in one paragraph

A component is a set of **layers** (structures, by reference, and elements),
its own **properties**, and **differences**: values that change when options
are selected. A difference with one condition is ordinary; with several, it is
an **exception** and must be named. **Not allowed** combinations are
constraints. Structures own layout; styles own appearance. A component stores
ids and differences, never copies of structure or style data.

## How a value is decided

Base value → structure setting → difference → exception. Most specific match
wins, then `priority` (D2). This matches design-data recipe `when` and
`priority`. Call `resolve.ts`; never compute a value in a panel or the canvas.

## Rules to keep

- Store ids, not copies (structures, styles, tokens).
- Store intent, not results. The Grid and every preview are derived.
- Preview selection, state, modes and zoom are view state. Never saved (C8).
- Names and meanings use Registry terms, never labels (`taxonomy-vocabulary`).
- Every override is visible, has a source, and can be reset.
- Differences from design-data are diagnostics, never load errors.
- Add a decision tag (`// D2`, `// E6`) to code and tests that implement a
  decision.

## References

- [`references/standard.md`](references/standard.md): criteria C1–C15. Cite
  the ids you satisfy in the PR.
- [`references/gap-matrix.md`](references/gap-matrix.md): where the current
  build stands against each criterion. Update it when a gap closes.
- Plan: [`docs/component-editor-plan.md`](../../../docs/component-editor-plan.md).
- Debt: DEBT-069 to DEBT-071 in `docs/known-debt.md`.

## Related skills

`parametric-systems-design` (always first), `structures`, `styles`,
`design-data-contract`, `authoring-lifecycle`, `component-catalog`,
`editor-experience`.
