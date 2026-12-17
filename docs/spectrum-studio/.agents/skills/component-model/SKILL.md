---
name: component-model
description: The Spectrum Studio component model. Use for any work on components, the component editor, structure settings used by components, component properties, differences, exceptions, Not allowed combinations, slots, importing a design-data component (including classification conflicts with the Registry), or how components map to design-data recipes, relationships and declarations. Covers the objects, decisions D1–D26 and E1–E13, value resolution, the checkable standard (C1–C15) and the current gaps.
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

## Importing a design-data component

Use these steps to bring a design-data component (`packages/design-data/components/<id>.json`
and `visuals/<id>.json`) into Studio. Studio never edits design-data.

1. Read the component's declaration (`options`, `states`, `anatomy`,
   `constraints`) and its visual recipe.
2. **Match every option, `states` entry and part to the Registry by meaning,
   not by the key.** Look up each one in the Registry terms
   (`taxonomy-vocabulary`). The Registry is the classification standard:
   mutually exclusive categories, one term per concept, no one-off words.
   Use its category names exactly. For example, what people loosely call
   "states" are two separate categories: **Interactive context** (selected,
   disabled, loading) and **Interaction** (default, hover, focus, down, drag).
   Never merge them or call them "state" in data, code or UI.
3. **Required: classification conflicts.** If an option exists in visual
   recipe data that has the same name as a different concept in Studio (a
   different Registry category, or a non-Registry word for a Registry term),
   such as the option `isSelected` when the Registry has "selected" in
   Interactive context, or "pending" when the Registry term is "loading", then:
   - stop and ask the user whether to change the recipe's classification to
     match the Registry. Never decide this yourself;
   - if they agree, classify it the Registry way in Studio, and add a `CRA-###`
     entry to [`docs/rfcs/component-recipe-alignment.md`](../../../docs/rfcs/component-recipe-alignment.md)
     saying what changes on `main`: in the visual recipe, or in its source
     component data elsewhere in design-data;
   - if they decline, keep the recipe's classification and note why in the RFC.
4. Build layers from structures (by reference), never by copying the recipe's
   values. Replace any data Studio previously shipped for that component.
5. Record differences from design-data as diagnostics, never load errors.

## References

- [`references/standard.md`](references/standard.md): criteria C1–C15. Cite
  the ids you satisfy in the PR.
- [`references/gap-matrix.md`](references/gap-matrix.md): where the current
  build stands against each criterion. Update it when a gap closes.
- Plan: [`docs/component-editor-plan.md`](../../../docs/component-editor-plan.md).
- Debt: the Components section of `docs/known-debt.md`.

## Related skills

`parametric-systems-design` (always first), `structures`, `styles`,
`design-data-contract`, `authoring-lifecycle`, `component-catalog`,
`editor-experience`.
