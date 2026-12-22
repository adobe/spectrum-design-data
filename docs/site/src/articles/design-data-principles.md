---
title: "Principles behind Spectrum Design Data"
date: 2026-12-21T12:00:00Z # noon UTC avoids local-timezone date rollback in the `date` liquid filter
author: Spectrum Design Data
category: Decisions
description: >-
  The rules the draft Design Data Specification and its visual recipes follow,
  each with an example from the data.
---

The Design Data Specification is a draft (`1.0.0-draft`), and parts of it will change. These are the principles it and its tooling are built on. Each one has an example you can find in the data, so you can check the claim instead of taking it on trust.

## Data

**One source per fact.** A copy of a value is either derived from the source or checked against it. A rule that only keeps two copies in agreement is a sign the second copy should not exist. For example, a Button's padding follows from its height and label line height, `(height - label.lineHeight) / 2`, and rule SPEC-087 warns when the token disagrees with that formula. See [Component visuals](/spec/component-visuals/).

**Identity is structured.** What a record is comes from its structured fields. Prose such as a description or label is for display only. A token name is an object, so `blue-100` is `colorFamily=blue` plus `scaleIndex=100`, and field order never changes how it resolves. See [Taxonomy](/spec/taxonomy/).

**Fix the data, do not add a field.** If the structure cannot tell two records apart, change the data. Remove fields nobody uses before anyone depends on them.

**Vocabularies do not overlap.** One concept lives in one vocabulary. Before adding a second vocabulary, extend the one that exists. The behavior contract, for example, extends the existing intent vocabulary instead of adding a parallel one. The same word can still appear in two registries when the concepts are unrelated: `actions` is an anatomy part and also a component category, and that is allowed (SPEC-033). See [Registry](/spec/registry/#id-scoping) and [Behavior contract](/spec/behavior-contract/).

**Parts cover slots and named layout groups.** A part is warranted when a design source names it and it owns a value, when it is a slot, or when it is a region an option can toggle. See [Anatomy format](/spec/anatomy-format/).

**Readers are tolerant of unknown input.** A tool that reads design data ignores what it does not know, so new fields do not break old consumers.

## Change

**Breaking changes are fine for the new format.** The `@adobe/spectrum-tokens` package is the one compatibility surface. Its names and structure stay stable, and value changes are intentional, versioned, and listed in the changeset. Legacy names are generated from the name object.

**Small shippable slices.** Old and new forms coexist: expand, migrate, then contract.

**No compatibility shims.** To consolidate two terms, delete the old one and migrate its uses. Names from other implementations are registry aliases. They are documentation and a lint, never valid names.

**Prove neutrality.** A refactor shows it changed nothing: byte-identical renders and spec sheets, and legacy output that stays byte-identical.

**Deprecated records are a frozen archive.** A live record does not point at a deprecated one. See [Evolution](/spec/evolution/).

## Sources

**Rank the sources.** Tokens and the Figma web POC come first, then React Spectrum S2, then Spectrum Web Components. Where they conflict or leave a gap, the gap is recorded rather than settled quietly.

## Taxonomy

The [taxonomy](/spec/taxonomy/) has three guiding principles:

* **Object-oriented.** Designers and developers think in terms of how they build components, rather than abstract semantic ideas.
* **Agnostic, with compromises.** Platform-neutral terms are used, except where platforms have a specific term for the same concept. Then the most common or clearest term wins.
* **Verified.** Several existing components must be rebuildable from the taxonomy, and consumers must find it reasonably learnable.

## Visual recipes

A [visual recipe](/spec/component-visuals/) describes how a component looks, bound to tokens, without tying it to Figma, React, or any one platform.

Goals:

* One data source drives three views of a component: a variant by state matrix, anatomy callouts, and token-labeled measurements.
* Every geometric or paint value is token-bound, so an overlay can name the token behind each measurement.
* Output targets are plural: SVG first, then PNG, then Figma.

Non-goals:

* Pixel parity with every platform. Recipes describe the Spectrum design spec, not how a browser renders it.
* Replacing component declarations. Options, states, slots, and anatomy stay in the [component format](/spec/component-format/).
* Describing interaction, motion, or accessibility behavior.

Drawing a component from data exposes every gap in the data, so a recipe that cannot resolve a value is a finding, not a failure.
