<!-- Copyright 2026 Adobe. All rights reserved. -->

# Spectrum Studio platform manifest

`manifest.json` lists where Spectrum Studio intentionally differs from
`packages/design-data`. It follows the platform manifest format
(`packages/design-data-spec/spec/manifest.md`). It is generated; do not edit it
by hand.

## How it is made

Studio's generator inputs (foundations, formulas, rules, styles) stay in
`docs/spectrum-studio/data/studio/`. The exporter compares Studio's generated
colors and opacities with design-data and writes an override only when:

* a designer edited the value by hand in Studio, or
* the concept is listed with a reason in
  `docs/spectrum-studio/data/intentional-divergence.json`.

Every other difference is a near-miss from the generator. It is withheld and
stays a Studio alignment diagnostic, so consumers keep design-data's value.
Rows that are not linked to a design-data token, or that are aliases in
design-data, are also withheld.

```sh
# Report what would change, without writing (heavy check).
pnpm --dir docs/spectrum-studio check:focused --only studio-manifest-check --heavy-approved --scope-approved
# Rewrite manifest.json (heavy check).
pnpm --dir docs/spectrum-studio check:focused --only studio-manifest-write --heavy-approved --scope-approved
# Validate from the repository root.
design-data validate-manifest --manifest platforms/studio/manifest.json
```

## Not covered yet

* Only color and opacity tokens. Dimensions, typography, new tokens, new mode
  sets, components and relationships are not exported.
* `reason` and `basis` need design-data-spec 9.1.0 or later. The Studio branch
  validates them only after it is updated from main.
* Reading the applied dataset back into Studio needs the newer wasm package
  (`diffPlatform`).
