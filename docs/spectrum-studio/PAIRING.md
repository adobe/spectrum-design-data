<!-- Copyright 2026 Adobe. All rights reserved. -->

# Pairing brief: Spectrum Studio ↔ design-data

**Agents: read this first** when someone on this branch asks what is going on with
Spectrum Studio, how it relates to `packages/design-data`, or how they can help.
Then read [AGENTS.md](AGENTS.md) for the working rules.

This brief is for a design-data maintainer pairing with Studio's author (Nate).
It explains the model, the real problem and where help is needed. Facts were
measured on this branch, with `origin/main` at `2ed31620e` (2026-12-10). Recheck
the numbers before you quote them.

## 1. What Studio is, in one picture

Studio is a parametric authoring tool. Designers author systems, not values. The
goal is to make Studio the authoring source for `packages/design-data`
([master migration plan](docs/master-migration-plan.md)).

```mermaid
flowchart LR
  F[Foundations<br/>formulas and parameters] --> P[Primitive tokens]
  P --> S1[Structures<br/>shared layout and token bindings]
  P --> S2[Styles<br/>shared appearance and token bindings]
  R[Rules<br/>generators and conditions] --> S1
  R --> S2
  S1 --> C[Components<br/>compose Structures and Styles]
  S2 --> C
  S1 --> T[Semantic tokens]
  S2 --> T
  T --> O[design-data output]
  OV[Manual overrides<br/>explicit, per mode, linked by ID] -.-> O
```

- **Registry is the vocabulary.** Every term comes from one mutually exclusive
  group. Example: **Interaction** is default, hover, focus, down or drag.
  **Interactive context** is selected, disabled or loading. Neither one is called
  "state", and "pending" is not a term.
- **Structures** hold the reusable layout: which spacing, size and radius tokens
  apply between which elements. Change the Base Structure's padding binding and
  every component that uses it changes.
- **Styles** hold the reusable appearance: which color tokens apply to which
  element for each Interaction and Interactive context.
- **Rules** generate and condition values, for example T-shirt sizes and
  Interaction colors.
- **Components** reference Structures and Styles and store only their
  differences.

For an interactive walk-through, open the **Model guide** page in Studio, below
Settings (`src/views/model-guide/component-model-guide.html`).

## 2. The real problem

Studio can generate tokens, but **nobody can yet tell reliably which generated
token is which design-data token, or how far apart they are**. Every new feature
makes this worse, because nothing links its output back to design-data.

### Facts

| What                                | Evidence                                                                                                                                                                                                                                                       |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Alignment is unmeasured             | All 23 entries in the [gap register](docs/design-data-gap-register.md) (LTAX-001 to 023) are alignment **unassessable** and coverage **0 / 0**.                                                                                                                |
| Identity links cover only some data | `data/studio/tokens/browser-token-edits.json` holds 681 token concepts linked to design-data IDs. The adoption script (`scripts/adopt-token-identities.ts`) links **color and opacity only**, by exact name plus passing values.                                |
| Color is close but not exact        | Last baseline: 301 of 413 palette concepts represented. Of those, 12 are exact, 177 within tolerance (Delta E 2000 < 2) and 112 outside it. 112 static and transparent concepts are unmatched ([token alignment workflow](docs/token-alignment-workflow.md)). |
| The override escape hatch is unused | The Migration page can **Apply design-data value as override** per token and mode ([coverage metrics](docs/design-data-coverage-metrics.md#apply-reference-values)). The shipped data contains **0** value overrides.                                         |
| Structures, Styles, Rules are local | Gap entries LTAX-008/009/012/013/014/017/018/019/022 are app-local, and several say "no upstream anatomy/variants contract claimed". LTAX-018: conditional Rules do not yet reach Structures or exported tokens.                                               |
| The upstream data is irregular      | `packages/design-data/tokens` has **588** `legacyKey` pins and **275** naming exceptions, plus 242 component layout tokens. Visual recipes carry 56 typed priorities across 24 recipes.                                                                         |
| Recipe vocabulary differs           | Recipes say `hovered`, `pressed`, `focusVisible`, `pending` and `fill`. The Registry says hover, down, focus, loading and Background color. Recipes also treat "selected" as an option, not an Interactive context.                                          |
| Studio's copy is stale              | The practice copy (`data/design-data/`) comes from `a1bdf6702` (2026-12-03). Since then, **99 commits** on main touch `packages/design-data` or `design-data-spec`. This branch is 75 commits ahead of main and 63 behind.                                    |
| The plan says "later"               | [Roadmap](docs/ROADMAP.md): INIT-4 (Structures and semantic tokens), INIT-5 (Rules) and INIT-6 (Components) are planned. In INIT-7 (alignment), only EPIC-7.1 is in progress.                                                                                |

### Why Nate keeps going in circles

Connecting one component (action button) to Structures, Styles and Rules goes
the same way each time:

1. An agent reads the existing recipe and relationship data to find out what
   the component "should" be.
2. That data encodes years of one-off decisions: pins, exceptions, options that
   are really Interactive contexts, and fused color records.
3. The agent adds a new Style, option or rule to reproduce each quirk.
4. The model fragments, outputs still don't match, and nothing records which
   generated token was meant to match which design-data token.

Motto: **don't systematize chaos; break the chaos so you can systematize it.**

## 3. Decided direction

1. **Keep the model simple.** A few Structures, Styles and Rules that follow the
   Registry. Do not add a model concept just to reproduce one legacy value.
2. **Close the gap with explicit manual overrides.** When a generated value
   differs from design-data for a non-systematic reason, keep the generated
   value and add an override. Each override must be:
   - linked to the design-data token ID;
   - specific to one mode;
   - visible in Changes;
   - reversible;
   - counted.

   Hundreds of overrides (even ~800) are acceptable. They are migration debt to
   delete after Studio becomes the authoring source.
3. **Link by design-data identity.** A Studio token adopts the design-data
   `conceptId` and per-mode row `uuid`. A matching name or value alone never
   creates identity ([master plan](docs/master-migration-plan.md)). An exact
   match on both the name and every mode's value may link automatically (the
   `token-identity-adoption` link audit); every other link needs Nate's
   approval.
   Nate wants your recommendation here.

**Conflict to resolve together:** the current docs restrict that direction.

- `docs/token-alignment-workflow.md` says "Do not automatically copy reference
  values, introduce overrides or relax tolerance".
- The master plan asks for "the smallest justified residual set" of overrides.

Nate has decided overrides are the intended escape hatch. Those two docs need
updating to match, with rules for how overrides are justified and counted.

## 4. Where Nate needs help

1. **Linking Studio tokens to design-data tokens beyond color and opacity.**
   - Is the design-data `uuid` the right key for Studio to adopt, or is there a
     more stable structured identity, such as the `(property, attribute, part,
     between)` identity from proposal 018?
   - How should spacing, size and component layout tokens be matched when the
     name differs (legacyKey pins, naming exceptions)?
   - Can the SDK (`design_data_core`, the CLI or the MCP) give Studio a
     supported lookup, instead of Studio reimplementing matching?
2. **Making the Migration page useful.** Today it gives pass, fail or "unable to
   evaluate" per token and mode. What Nate needs to see instead:
   - which design-data tokens have no Studio counterpart yet;
   - which Studio tokens are not linked;
   - for each linked pair, the difference and whether an override already
     covers it.
3. **Knowing what's coming on main.** Recent work on main that affects Studio:
   - Color records split into `color` plus an attribute (many PRs), and the
     `background-color` and `border-color` property terms deprecated (#2521).
     **Studio's Registry says "Background color", so these must be reconciled.**
   - Flat scope part words (#2400–#2402) and structured relationship identity
     (#2466, #2480, #2501).
   - Behavior contracts with `composes` (#2395, #2419).
   - Recipe tie-breaking by explicit pins (#2496, #2523).

   What else is planned or in progress? Which upstream changes would simplify
   Studio's job, and which conflict with the Registry direction?
4. **An agent workflow for every new feature.** Proposed:

   ```text
   generate → match by identity → link IDs → compare per mode
            → (difference is systematic?  fix the model or file an RFC)
            → (difference is legacy?      add a linked manual override)
            → report counts: linked / unlinked / overridden / exact
   ```

   Which design-data checks (validation, render-compare, the identity
   check) should this workflow reuse?

## 5. Vocabulary mismatches need a person to decide

If a visual recipe or design-data option uses a name that means a different
concept in Studio's Registry (for example, `selected` as an option), an agent
must **ask the user** before reclassifying it. Record agreed changes in the
crosswalk (`src/data/taxonomy-crosswalk.json`, rules XW-###) so they reach main
as an RFC (`pnpm crosswalk:handoff` → `rfcs/design-data-handoff.md`). Never
quietly copy the recipe's classification into Studio.

## 6. Where things are

| Need                         | Location                                                                                                    |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------- |
| North star and gates M0–M6   | `docs/master-migration-plan.md`                                                                             |
| Roadmap and epics            | `docs/ROADMAP.md` (INIT-7 is alignment)                                                                     |
| Alignment procedure          | `docs/token-alignment-workflow.md`, skill `.agents/skills/token-alignment/`                                 |
| Output contract              | skill `.agents/skills/design-data-contract/`                                                                |
| Component model              | skills `.agents/skills/component-model/`, `component-editor/`, `structures/`, `styles/`                     |
| Gap register                 | `src/data/design-data-gaps.json` → `docs/design-data-gap-register.md`                                       |
| Studio debt                  | `docs/known-debt.md`                                                                                        |
| Comparison rules             | `docs/design-data-coverage-metrics.md`; code `computeAnalysisComparison`, view `src/views/analysis/`        |
| Studio's authored data       | `data/studio/` (identity links in `tokens/browser-token-edits.json`)                                        |
| design-data practice copy    | `data/design-data/` from `data/design-data.source.json`; refresh with `pnpm data:snapshot`                  |
| Identity adoption (dry run)  | `pnpm check:focused --only token-identity-adoption --heavy-approved --scope-approved`                       |
| Vocabulary crosswalk         | `src/data/taxonomy-crosswalk.json`, `pnpm crosswalk:handoff`                                                |
| Checks                       | `pnpm check:list`, `pnpm check:focused --only <ids>` (bounded runner; see AGENTS.md)                       |

Run commands from `docs/spectrum-studio/`. Differences from design-data are
diagnostics, never load failures.
