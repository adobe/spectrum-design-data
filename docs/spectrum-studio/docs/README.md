# Docs index

Start here to find the right document. Statuses were assigned from each file's
header, its references from code, tests and the gap register, and its git
history. They were not all read end to end, so correct any that are wrong.

**Agents:** load only what the task needs. Never load `archive/` unless the user
names a file in it. Treat the gap register (`src/data/design-data-gaps.json`)
as the source of truth for design-data alignment status, not any prose doc.

## Current and canonical

| Doc                                                                                    | Use it for                                                                                       |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| [master-migration-plan.md](master-migration-plan.md)                                   | Agent-first north star, package-wide exact parity, migration gates and initiative/epic crosswalk |
| [agent-execution.md](agent-execution.md)                                               | Bounded verification commands, resource cutoffs, browser scope and client-enforcement limits     |
| [relationship-map.md](relationship-map.md)                                             | How agents obtain fresh relationship context, reuse the map and review dependency changes        |
| [ROADMAP.md](ROADMAP.md)                                                               | Initiatives, epics, guiding principles, open decisions                                           |
| [design-data-gap-register.md](design-data-gap-register.md)                             | Generated view of `src/data/design-data-gaps.json`. Do not edit by hand; run `pnpm gaps:docs`    |
| [design-data-target-contract.md](design-data-target-contract.md)                       | Agreed direction and proposed boundaries with design-data. **Hashed evidence pin: do not edit**  |
| [design-data-authoring-storage-contract.md](design-data-authoring-storage-contract.md) | How authored data is stored, validated and persisted                                             |
| [design-data-coverage-metrics.md](design-data-coverage-metrics.md)                     | How coverage is measured on the Analysis page                                                    |

## Navigation

The Spectrum Studio logo and title in the Top Bar return to Home.
Settings sits outside the navigation sections.
When the sidebar is collapsed, compact dividers separate the sections,
with no divider before the first section.

| Section | Pages |
| --- | --- |
| Design | Foundations, Objects, Components |
| Logic | Formulas, Rules, Modes |
| Data | Tokens, Registry |
| Analysis | System health, Accessibility, Migration |

Formulas separates Progressions (formulas that calculate scale values) from
Interpolations (reusable blending definitions). Rules separates Rounding,
Naming, Generators, and Conditions. In edit mode, Add rule starts with the
selected rule type.

## Feature references

How a built feature works. Read when working in that area.

| Doc                                                                    | Area                                                       |
| ---------------------------------------------------------------------- | ---------------------------------------------------------- |
| [color-system-data-vis.md](color-system-data-vis.md)                   | Data-visualization color recipes                           |
| [contrast-polarity-compensation.md](contrast-polarity-compensation.md) | Contrast and polarity math                                 |
| [category-icons.md](category-icons.md)                                 | Category icons and the icon catalog check                  |
| [token-value-previews.md](token-value-previews.md)                     | Token value previews                                       |
| [structure-element-templates.md](structure-element-templates.md)       | Structure element templates                                |
| [styles.md](styles.md)                                                 | Style recipes, shared rule outputs and semantic tokens     |
| [component-sizing.md](component-sizing.md)                             | Scale modes and independent sizing baselines               |
| [component-model.md](component-model.md) | Component model: objects, decisions, value resolution |
| [component-editor-plan.md](component-editor-plan.md) | Component editor phases, reuse map, performance rules |
| [token-alignment-workflow.md](token-alignment-workflow.md)             | Reviewed token-family alignment, naming and color baseline |

## Hashed evidence pin

| Doc                                                            | Why it stays here                                                                                                                                     |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| [design-data-pr-1454-review.md](design-data-pr-1454-review.md) | SHA-256 pin (`PR-REVIEW-RECORD`) and watched by the Vite plugin. Historical in content, but **do not edit or move** it without an approved pin review |

Plans that were done are in [archive/](archive/README.md). The gap register and
`scripts/check-design-data-gaps.ts` cite them at their archive paths.

## Proposals for design-data (not yet submitted)

| Doc                                                                                              | Tracked as                                                                   |
| ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| [rfcs/taxonomy-ownership-and-projections.md](rfcs/taxonomy-ownership-and-projections.md)         | LTAX-001 to LTAX-004                                                         |
| [rfcs/classification-standard-and-migration.md](rfcs/classification-standard-and-migration.md)   | LTAX-011                                                                     |
| [rfcs/foundation-recipes-and-stable-identity.md](rfcs/foundation-recipes-and-stable-identity.md) | Recipe storage and UUID-preserving migration proposal; DEBT-017 remains open |
| [rfcs/portable-structures.md](rfcs/portable-structures.md)                                       | LTAX-013; local Structure authoring contract and separate upstream proposal  |
| [rfcs/live-component-rendering.md](rfcs/live-component-rendering.md)                           | Local SDK input enhancement for live component rendering; Studio integration remains separate |
| [rfcs/token-tiers-and-category-scope.md](rfcs/token-tiers-and-category-scope.md)                 | LTAX-021; conceptual token tiers and tier-scoped Registry categories         |
| [rfcs/deletion-and-deprecation.md](rfcs/deletion-and-deprecation.md)                             | LTAX-024; shipped-item deletes, rename/deprecate paths and lifecycle data    |
| [rfcs/design-data-token-file-layout.md](rfcs/design-data-token-file-layout.md)                   | Local draft; tier/subject token files used by the practice copy in `data/`   |
| [rfcs/component-recipe-alignment.md](rfcs/component-recipe-alignment.md)                         | Local draft; component and visual recipe changes found while importing components |
| [rfcs/taxonomy-crosswalk.md](rfcs/taxonomy-crosswalk.md)                                         | LTAX-023; crosswalk rules (XW-###) from `src/data/taxonomy-crosswalk.json`   |
| [rfcs/design-data-handoff.md](rfcs/design-data-handoff.md)                                       | Generated by `pnpm crosswalk:handoff`                                        |
| [rfcs/one-term-per-category.md](rfcs/one-term-per-category.md)                                   | One Registry term per category per token                                     |

## Other

| Doc                                                                          | Purpose                                                                                                         |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| [migration-to-spectrum-design-data.md](migration-to-spectrum-design-data.md) | Plan and agent prompts for moving this project into the spectrum-design-data monorepo as `docs/spectrum-studio` |
| [known-debt.md](known-debt.md)                                               | Open gaps, debt, redundancy and inconsistency. Agents add, surface and remove items (Working rule 5)            |
| [third-party/data-vis-notices.md](third-party/data-vis-notices.md)           | Third-party license notices                                                                                     |
| [archive/](archive/README.md)                                                | Historical documents. Do not load unless asked                                                                  |
