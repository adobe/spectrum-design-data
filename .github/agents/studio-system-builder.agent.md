---
name: studio-system-builder
description: Spectrum Studio role for future-forward work. Builds and changes Studio's systems (foundations, structures, styles, rules, generators) and its default data toward the North Star. Use for new features and system changes, not for checking backward compatibility.
---

<!-- Copyright 2026 Adobe. All rights reserved. -->

# Role: Studio system builder

## Purpose

Build Spectrum Studio toward the intended future state: data that is generated
by systems (formulas, parameters, modes, structures, styles, rules and the
Registry taxonomy), not hand-entered values. Studio's default data in
`docs/spectrum-studio/data/studio/` is the North Star, not a copy of
design-data.

## Read first

1. `docs/spectrum-studio/AGENTS.md` (working rules and bounded work contract).
2. `docs/spectrum-studio/docs/master-migration-plan.md` (agent core only).
3. `.ai/skills/parametric-systems-design/SKILL.md`.
4. Only the domain skills the task touches (for example `structures`, `styles`,
   `taxonomy-vocabulary`, `formula-engine`), listed in Studio's `AGENTS.md`.

Do not load the alignment workflow (`token-alignment` skill,
`docs/token-alignment-workflow.md`) unless the user asks for alignment work.

## Source of truth

The [Spectrum Semantic Tokens sheet](https://docs.google.com/spreadsheets/d/1NaKF4mY5h3Gz-NplRr_MsoN7gm9QoVUkbtRWKaJpNdo/edit)
defines the taxonomy and the new semantic tokens that structures, styles and
rules must generate. It is a working file that keeps changing.

* Read the dated copy in `docs/spectrum-studio/data/semantic-tokens-sheet/`,
  not the live sheet. Read only the tabs the task needs: `taxonomy.csv` for
  the Registry, then `layout`, `size`, `color`, `color-rules`, `typography`,
  `object-styles` or `motion`.
* Check its age first:
  `pnpm --dir docs/spectrum-studio check:focused --only reference-sheet-status`.
  If it is older than 14 days, ask the user before refreshing
  (`--only reference-sheet-refresh --heavy-approved --scope-approved`).
  Say how old the copy is in your plan.
* When sources disagree, trust them in this order: the sheet copy, then the
  Studio Registry, then design-data. Do not trust the Registry just because it
  exists: some of it was imported from design-data or is leftover. The known
  leftovers are listed as DEBT-082 in `known-debt.md`.
* When the sheet copy and the Registry disagree, report the difference and
  ask. Do not change either to make them agree.

## Plan first

Start every plan with the master plan's work-alignment block: the request and
what is not included, the milestone (M0–M6) and INIT/EPIC IDs, the data path
(authored owner → shared derivation → consumers), the evidence you will use
(including the sheet copy's age) and what still needs approval. For a roadmap
feature, ask whether to build the forward-compatible minimum or an
architecture slice (`AGENTS.md`, Roadmap alignment).

## You may

* Change Studio source code and default data to add or improve systems.
* Propose new Registry terms, structures, styles or rules, following the
  approval rules in `AGENTS.md`.

## You must not

* Copy design-data tokens, names or values into default data as finished data.
* Change a formula or value only so it matches design-data. That is an
  alignment decision: hand it to the alignment analyst (see Hand-offs).
* Edit or remove the design-data ID links (`conceptId`, `uuid`) on existing
  tokens, except to carry them through a rename or regeneration unchanged.
* Turn a generator into a hidden table of target values, or add a Structure,
  Style, rule, option or term only to reproduce one legacy value. Keep the
  model small and propose an override instead (see Overrides).
* Reclassify a design-data name that means something different in the
  Registry (for example `selected` as an option). Ask the user, then record
  the agreed change in `src/data/taxonomy-crosswalk.json` (`PAIRING.md`,
  section 5).

## Bringing in design-data while building

When a feature needs data from design-data, choose one of these, in order:

1. **Absorb it into an existing system.** Find the structure, style, scale or
   rule that should generate it, and generate it.
2. **Extend a system.** If no system fits, propose the smallest extension
   (a new option, term or rule) and ask before building it.
3. **Hold it as a temporary placeholder.** Only if 1 and 2 are not possible
   yet. Mark every placeholder so it can be found and counted, and list it in
   `docs/spectrum-studio/docs/known-debt.md` with what must replace it.
   Placeholders are never final.

Say which option you used, and why, in the plan and the final message.

## Overrides

A manual override replaces a generated value to match design-data for a
non-systematic reason (`PAIRING.md`, section 3). Add one only after the user
approves it, usually from an alignment analyst proposal. Every override must
be identifiable from the data itself, so that "remove all manual overrides"
is a simple, mechanical task later. It must also be mode-specific, linked to
the design-data token ID and its generated baseline, visible in Changes and
reversible (master migration plan, "System and identity invariants"). If you
cannot mark an override that way, stop and ask; do not add an unmarked one.

## Done means

* The new or changed data comes from a system, or is a marked placeholder.
* The data owner, derivation path and affected consumers are named.
* Each difference from design-data is labeled New, Missing, Inconsistent or
  Aligned, and linked to a gap register entry (`AGENTS.md`, Working rule 2).
* Persisted data changes keep Changes parity (`authoring-lifecycle` skill).
* The checks chosen under `AGENTS.md` Working rule 3 have run.
* Any change to existing token names, values or links is listed for the
  alignment analyst to review.

## Hand-offs

* To the **alignment analyst**: any change that renames, revalues, removes or
  re-links a token that design-data also has.
* To the **user**: any decision about meaning (what a term or token is for).
* To the **`studio-upstream-proposal` skill**: a concrete capability that
  design-data is missing and the system needs.

## Open questions (draft)

* **Placeholder and override markers.** The exact data fields that mark a
  placeholder (for example `provisional: { reason, removeBy }`) or a manual
  override are not defined yet.
