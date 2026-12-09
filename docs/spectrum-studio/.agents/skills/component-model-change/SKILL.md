---
name: component-model-change
description: Procedure for changing the component model itself — adding, renaming or removing a component record field, concept, decision (D/E ids) or invariant, or changing how saved component data is shaped. Use before editing `docs/component-model.md` decisions, `src/features/components/modelManifest.ts`, `model.ts`, `validation.ts`, or the component upgrade chain.
---

<!-- Copyright 2026 Adobe. All rights reserved. -->

# Changing the component model

The model is described in a few owners that a check keeps in step:

| What                                  | Owner                                                           |
| ------------------------------------- | --------------------------------------------------------------- |
| Decisions (D1–D25, E1–E13)            | `docs/component-model.md`, section 4                            |
| Fields, concepts, invariants, writers | `src/features/components/modelManifest.ts`                      |
| Saved shape and validation            | `src/features/components/model.ts`, `validation.ts`             |
| Upgrading older saved data            | `src/features/edit-session/*Upgrade.ts` (chained, one per step) |

The `component-model-manifest` check fails when these disagree. Read the
`component-model` skill first; this skill only covers changing the model.

## Procedure

Do the steps in order. Ask before step 1 if the change decides meaning (what a
concept is), not just shape.

1. **Decision.** Add or edit the row in `docs/component-model.md` section 4.
   Never reuse a retired id; mark it retired instead.
2. **Manifest.** Update `modelManifest.ts`: the field list, the concept
   (status `planned` → `built`, owner path, decision ids) and any invariant.
   A new writer of `componentsDocumentAtom` outside `src/features/components/`
   needs an `OUTSIDE_COMPONENT_WRITERS` entry with a reason.
3. **Shape.** Change `model.ts` and `validation.ts` together. A saved field
   that is not in `COMPONENT_RECORD_FIELDS` fails the check.
4. **Saved data.** If the saved shape changes, bump `schemaVersion` and
   `COMPONENTS_SCHEMA_VERSION` together, and add the next step to the
   edit-session upgrade chain (copy `componentOrderUpgrade.ts`). If old data
   cannot be upgraded safely, reset it silently to shipped defaults (Studio
   working rule 7); do not build preservation machinery.
5. **Reference fixtures.** Update the resolved-value fixtures and say in the
   change which values moved and why.
6. **Tags.** Tag the code and test that implement the decision (`// D2`,
   `// E6:`). The check rejects tags that name no decision.
7. **Checks.** Run, one per call:
   `pnpm check:focused --only component-model-manifest`, then the other
   component checks the change touches (`pnpm check:list` to find them).

## Never

- Store a copy of structure, style or token data in a component.
- Save preview selection, state, modes or zoom.
- Add a field "for later". Add it when something reads it.
