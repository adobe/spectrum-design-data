# @adobe/design-data-tui

## 0.26.0

### Minor Changes

- [#2604](https://github.com/adobe/spectrum-design-data/pull/2604) [`1bfcfa1`](https://github.com/adobe/spectrum-design-data/commit/1bfcfa14ce0861e1f49bff458857be8c7abdfec3) Thanks [@GarthDB](https://github.com/GarthDB)! - Read the field catalog from the dataset's `fields/` folder, like the registry.

  Name-field metadata (position, validation, scope, tier rules, legacy-key exclusion) now comes
  from `<dataset>/fields/*.json`, so a dataset can declare a field this CLI does not know. A field
  the folder lacks, or whose file cannot be read, falls back to this CLI's embedded copy with one
  warning naming it. A dataset without a `fields/` folder uses the embedded catalog and prints
  nothing. Output on the repo dataset is unchanged.

- [#2606](https://github.com/adobe/spectrum-design-data/pull/2606) [`b5598b2`](https://github.com/adobe/spectrum-design-data/commit/b5598b2684fe81f88fd6f1000f3fde6477d00cf2) Thanks [@GarthDB](https://github.com/GarthDB)! - Read and keep an optional `uuid` on mode sets, modes, fields and components.

  A mode set may list a mode as `{ "name", "uuid" }`; every command reads it as its name, so
  `validate`, `primer`, `spec-sheet` and the legacy output are unchanged. `SPEC-005` also reports a
  mode name repeated across the string and object forms. `mode-set add-mode`, `rename-mode`,
  `remove-mode` and `platform apply` keep an object mode and its uuid instead of writing a string. The
  cache holds the uuids in a separate table and its schema version moves to 5, so a cache an older CLI
  built is rebuilt once.

## 0.25.0

### Minor Changes

- [#2247](https://github.com/adobe/spectrum-design-data/pull/2247) [`f4c5ee1`](https://github.com/adobe/spectrum-design-data/commit/f4c5ee164c08f7031fa55ce07512ab0150220654) Thanks [@GarthDB](https://github.com/GarthDB)! - Let a collection slot declare a `demo`, and give date-field, time-field and
  segmented-text-field one.
  - **spec/component-format.md, schemas/component.schema.json**: a collection slot's `demo` is the
    value of its collection option: item objects of the option's declared fields. A host passes
    it as that option, not as `slots`. This relaxes the earlier ban, so existing data stays valid.
  - **SPEC-104**: validates a collection demo (every entry an object, every key a declared item
    field of the right type, the count within `min` and `max`). The conformance fixture covers it.
  - **date-field, time-field, segmented-text-field**: the `segments` slot gains a demo (month, day
    and year with separators and a placeholder; hour, minute and day period; a three-part code),
    so the explorer shows real segments instead of one empty one.
  - **explorer**: `demoOptions` sets a collection demo as the array option; an option the user
    sets replaces it.
  - **golden renders**: a `demo` golden for each of the three components.

## 0.24.0

### Minor Changes

- [#2137](https://github.com/adobe/spectrum-design-data/pull/2137) [`9ac6deb`](https://github.com/adobe/spectrum-design-data/commit/9ac6deb925ea33b70d6c99cdb630cf5b4997d2e5) Thanks [@GarthDB](https://github.com/GarthDB)! - A component slot can declare `demo`, the fills a host shows it with.
  - **@adobe/design-data-spec**: new optional `demo` array on a slot declaration (component schema,
    component-format.md "Slot demo"). Entries have the shape of a render request slot fill
    (`{component, options}`), so a host passes them through as `slots`. SPEC-104 checks them: the
    slot has a part and is not a collection, each entry names an accepted component, options are
    declared by it (and listed values respected), and the count is within `min` and `max`.
  - **@adobe/spectrum-design-data**: `demo` on the 13 components that host slot fills
    (radio-group, checkbox-group, button-group, action-group, swatch-group, popover, accordion,
    alert-dialog, standard-dialog, coach-mark, bar-panel, stack-item, standard-panel), following
    the Figma Web POC where it shows content.
  - **@adobe/design-data-tui**: SPEC-104 validates `demo`; the explorer reads it (the first-accepted
    component heuristic stays as the fallback for a slot without `demo`).

## 0.23.0

### Minor Changes

- [#1512](https://github.com/adobe/spectrum-design-data/pull/1512) [`67396e5`](https://github.com/adobe/spectrum-design-data/commit/67396e52d68657e0c29ce2187236c21028f63242) Thanks [@GarthDB](https://github.com/GarthDB)! - Add shadcn registry exports for Spectrum tokens and component metadata.
  - **design-data-tui**: add `export --format shadcn-theme` for light/dark
    `registry:theme` output. Light and dark values resolve per scheme, and
    keys are unprefixed (`spectrum-*`) so shadcn emits valid `var()` references.
    Scheme-independent non-color values go in `cssVars.theme` to avoid
    self-referencing `@theme inline` entries (closes spectrum-design-data-t19s).
  - **design-data-tui**: add a `shadcn registry` subcommand that writes
    metadata-only `registry:component` items and a `registry.json` index. It
    reads the platform-merged catalog when a platform manifest is selected.
  - **design-data-tui**: add `shadcn registry --base-url URL` for a flat, hosted
    layout (`{component}.json`, `spectrum-theme.json`) with the theme dependency
    pointing at the hosted URL (closes spectrum-design-data-ajc7).
  - **sdk/moon.yml**: add the `sdk:shadcn-registry` task, run by deploy-docs to
    publish `/r/` on GitHub Pages. The output is not committed.

### Patch Changes

- [#2110](https://github.com/adobe/spectrum-design-data/pull/2110) [`c95e16d`](https://github.com/adobe/spectrum-design-data/commit/c95e16dc1d35250ffe1043b43850463b846fbc4c) Thanks [@GarthDB](https://github.com/GarthDB)! - Fix the shadcn theme export (`export --format shadcn-theme`).
  - **design-data-tui**: include the component-scoped legacy tokens
    (`avatar-border-width`, `action-bar-height` and about 1,280 more). The export
    never loaded the relationships catalog, so they were missing.
  - **design-data-tui**: write `*-font-weight` tokens as numbers (300 to 900)
    instead of `light`, `medium`, `bold` and so on, which are not valid CSS.
  - **design-data-tui**: write `corner-radius-*` and `gradient-stop-*` fractions
    as percentages (`corner-radius-full` is `50%`, not `0.5`).
  - **design-data-tui**: add `spectrum-sans-font-family-stack`, a font stack that
    falls back to system fonts.

## 0.22.1

### Patch Changes

- [#1975](https://github.com/adobe/spectrum-design-data/pull/1975) [`80c3999`](https://github.com/adobe/spectrum-design-data/commit/80c399955eba3e1eeb484348b51a8c6dc1c26450) Thanks [@GarthDB](https://github.com/GarthDB)! - SPEC-073 skips deprecated components (`lifecycle.deprecatedIn`) when it lists components
  with missing or draft anatomy.

## 0.22.0

### Minor Changes

- [#1782](https://github.com/adobe/spectrum-design-data/pull/1782) [`17653e0`](https://github.com/adobe/spectrum-design-data/commit/17653e02204d7c3b8eac53430a91e2559e03e731) Thanks [@GarthDB](https://github.com/GarthDB)! - Add `:preview <component>`, which draws a component from its visual recipe in the terminal.
  - **`:preview button [size=l] [state=hover] [scheme=dark] [scale=mobile]`**: opens an overlay
    with the component drawn in half-block characters, using the same renderer as
    `design-data render --format png`. `c` switches light and dark, `s` the size, `t` the state.
  - **Font**: text uses Adobe Clean Spectrum VF when it is installed, and a bundled open font
    otherwise. The footer says which, and points to `design-data fonts` on fallback.
  - The first preview loads the recipes lazily, so TUI startup is unchanged.

## 0.21.0

### Minor Changes

- [#1592](https://github.com/adobe/spectrum-design-data/pull/1592) [`0e42d28`](https://github.com/adobe/spectrum-design-data/commit/0e42d28bc2e6411bb950e3c4209d0c462e7ac43e) Thanks [@GarthDB](https://github.com/GarthDB)! - `validate --platform` now reports a platform manifest that cannot apply (SPEC-082).

  **Spec:** new rule SPEC-082 `platform-manifest-applies` (error). A platform manifest MUST apply
  to the foundation dataset; a validator that cannot apply it MUST report an error, not skip the
  platform rules silently. It stays silent when an `include`/`exclude` entry does not parse
  (SPEC-039 reports that).

  **CLI:** SPEC-076, SPEC-079 and the platform recipe checks returned nothing when the manifest
  failed to apply, so `validate --platform <id>` exited 0. It now reports SPEC-082 and **exits 1
  when the manifest cannot apply**. `validate --platform ios` without `--mode-sets-path` (the iOS
  manifest extends `contrast`) now fails instead of passing. Manifests that apply are unchanged.

  **WASM:** the rule is in the core set; WASM validate passes no manifest, so nothing changes.

- [#1586](https://github.com/adobe/spectrum-design-data/pull/1586) [`706b12e`](https://github.com/adobe/spectrum-design-data/commit/706b12e542d49218571e4b9f2b478481a926c852) Thanks [@GarthDB](https://github.com/GarthDB)! - Visual recipe selectors can use `{<option>}` placeholders, such as `{style}`, for any option.

  **Spec:**
  - `component-visuals.md`: `{<option>}` expands to each value the option declares. A candidate
    found for one value applies only when the request's option equals it.
  - A brace pair whose content is not a plain identifier stays literal text. `{size}` and
    `{sizeIndex}` are unchanged.
  - SPEC-061 also reports a `{name}` placeholder in a `token` or `relationship` selector that is
    not `size`, `sizeIndex` or a declared option that lists its values.
  - SPEC-062, 066, 067, 069 and 071 expand option placeholders before resolving.
  - The `invalid/SPEC-061` conformance fixture covers the new check.

  **WASM:** `compile_recipe` and `render` expand option placeholders. A recipe that uses none
  compiles to exactly the same output as before.

  **CLI:** `design-data render`, `site` and `validate` use the same expansion. The native binary
  is versioned by `@adobe/design-data-tui`.

- [#1596](https://github.com/adobe/spectrum-design-data/pull/1596) [`6d42e98`](https://github.com/adobe/spectrum-design-data/commit/6d42e98631aa1dd640fd244689ebb029f0f44f07) Thanks [@GarthDB](https://github.com/GarthDB)! - New rule SPEC-083 warns when a visual recipe binds a prop the renderer does not read.

  **Spec:**
  - `rules.yaml` and `component-visuals.md`: SPEC-083 (warning) flags a part prop the renderer
    ignores for that part, such as `opacity`, `direction` or `fill` on a text part. A conformance
    fixture covers it.

  **WASM and CLI:** `validate` runs SPEC-083 on foundation and platform recipes. The list of read
  props is the renderer's own table (`READ_PROPS` in `visual.rs`). The solver checks every prop it
  reads against that table in debug builds, through the same function the rule uses, so the two
  cannot drift. Rendering is unchanged. The five foundation recipes bind root `direction`, `align`
  and `justify`, which the solver never reads. They are in the recipe lint baseline and tracked as
  their own issues.

  Bump levels: all three are minor because validation gains a rule and no output changes.

- [#1589](https://github.com/adobe/spectrum-design-data/pull/1589) [`5770c02`](https://github.com/adobe/spectrum-design-data/commit/5770c0285f7c7d6a005752c7e37b8d89129a4e9a) Thanks [@GarthDB](https://github.com/GarthDB)! - Visual recipes can bind `paddingBlockStart` and `paddingBlockEnd`, and the renderer now draws them.

  **Spec:**
  - `component-visuals.md`: a root `box` with no `height` is 32 high, unless the recipe binds block
    padding. Then its height is the tallest flowed child plus the block padding, and the children
    sit between the paddings. An explicit `height` always wins.

  **WASM and CLI:** `render`, `site` and the JS runtime apply block padding the same way. A recipe
  that binds no block padding renders exactly as before; no foundation recipe binds it today.
  The native binary is versioned by `@adobe/design-data-tui`.

  Bump levels: all three are minor because the renderer gains a capability (a new normative rule
  for the spec) and no output changes for existing recipes.

- [#1595](https://github.com/adobe/spectrum-design-data/pull/1595) [`76edc46`](https://github.com/adobe/spectrum-design-data/commit/76edc466c835b4afa6f0368f959e2b08a39c24bc) Thanks [@GarthDB](https://github.com/GarthDB)! - Visual recipes can bind `lineHeight` and `fontFamily` on text parts, and the renderer honors them.

  **Spec:**
  - `component-visuals.md`: a `text` part is as high as its line box. A `lineHeight` ending in
    `px` is that height, a unitless one multiplies `fontSize`, and with none it stays 1.3 times
    `fontSize`. A bound `fontFamily` leads the SVG font stack.

  **WASM and CLI:** `render`, `site` and the JS runtime apply both the same way. A recipe that
  binds neither renders exactly as before; foundation snapshots and goldens are unchanged. A scene
  node gains `font_family` only when the recipe binds it. `button-ios` now binds both, so its
  Medium height is 39.04 against Figma's 39. The native binary is versioned by
  `@adobe/design-data-tui`.

  Bump levels: all three are minor because the renderer gains a capability and no output changes
  for existing foundation recipes.

- [#1598](https://github.com/adobe/spectrum-design-data/pull/1598) [`63c60e0`](https://github.com/adobe/spectrum-design-data/commit/63c60e09e16045552cb4b62c6b4d6e6d0b193dfb) Thanks [@GarthDB](https://github.com/GarthDB)! - Visual recipes can bind `opacity` on the root part, and the renderer honors it.

  **Spec:** `component-visuals.md` says renderers read `opacity` only on the root part and
  dim the whole component as one group, the way iOS dims a disabled control.

  **WASM and CLI:** `render`, `site` and the JS runtime wrap the drawing in one
  `<g opacity>` when the root binds `opacity`. A scene gains `opacity` only when it is bound,
  so existing scene JSON and SVG are unchanged. SPEC-083 no longer flags `opacity` on a root
  part. The native binary is versioned by `@adobe/design-data-tui`.

### Patch Changes

- [#1582](https://github.com/adobe/spectrum-design-data/pull/1582) [`9b4ad35`](https://github.com/adobe/spectrum-design-data/commit/9b4ad35c29fb00193e5847625699afb04fa0c560) Thanks [@GarthDB](https://github.com/GarthDB)! - Check that visual recipes still resolve under a platform manifest.

  **Spec:**
  - New warning SPEC-076: every token or relationship binding a recipe resolves on the foundation
    must also resolve once the platform manifest's cascade is applied.
  - New conformance fixture `invalid/SPEC-076`.

  **CLI:**
  - `design-data validate --platform <id> --visuals-path <dir>` runs SPEC-076 and names each binding
    the platform drops. It reuses the render scene diagnostics.

  **Platforms:**
  - The iOS manifest no longer carries an `include` whitelist. It shipped only a few properties,
    which dropped the height, padding, font-size and icon-size tokens recipes bind.

- [#1582](https://github.com/adobe/spectrum-design-data/pull/1582) [`9b4ad35`](https://github.com/adobe/spectrum-design-data/commit/9b4ad35c29fb00193e5847625699afb04fa0c560) Thanks [@GarthDB](https://github.com/GarthDB)! - Load platform-owned visual recipes and add `componentAliases`.

  **Spec:**
  - `manifest.schema.json` accepts `componentAliases` (string to string).
  - New error SPEC-081: an alias key must be a foundation component, its target must be declared in
    the platform's `extensions/components/`, aliases must not chain or cycle, and a key must not
    also be replaced there. New conformance fixture `invalid/SPEC-081`.

  **SDK core:**
  - A platform's `extensions/visuals/<component>.json` loads into `graph.visuals` with
    `layer: Platform` and replaces the foundation recipe of the same name. A bad fragment or a
    file name that differs from `component` is an error naming the file.
  - `TokenGraph::canonical_component` returns the alias target under the active platform.

- [#1590](https://github.com/adobe/spectrum-design-data/pull/1590) [`f3d8058`](https://github.com/adobe/spectrum-design-data/commit/f3d8058832f9932aebf6732aaf176da58e0cde77) Thanks [@GarthDB](https://github.com/GarthDB)! - Fix corner rounding when a recipe's radius is larger than half the box.

  **Spec:** `component-visuals.md` gains a normative rule: a uniform `cornerRadius` larger than half
  the shorter side of its box is clamped to that value, so the corner stays circular.

  The renderer clamps a uniform corner radius to `min(radius, width/2, height/2)`, like CSS
  `border-radius`. Before, an SVG `rx` larger than half the height drew an ellipse.

  **Rendered output changes for existing recipes.** Foundation Button icon-only and pending
  variants at the mobile scale (a box narrower than tall) go from elliptical to round corners
  (for example 38x40 with a 20 radius now draws 19). The focus ring and the outline stroke
  follow. 72 of the 96 Button option sets in `recipe-snapshots.json` change; the other
  components are unchanged. Desktop output is unchanged.

  Bump levels: patch for wasm and tui, because this fixes wrong output and adds no API. The spec
  is minor because a new normative rule applies to every renderer. The native binary is versioned
  by `@adobe/design-data-tui`.

- [#1582](https://github.com/adobe/spectrum-design-data/pull/1582) [`9b4ad35`](https://github.com/adobe/spectrum-design-data/commit/9b4ad35c29fb00193e5847625699afb04fa0c560) Thanks [@GarthDB](https://github.com/GarthDB)! - Render component visuals through a platform manifest.
  - `design-data render` and `design-data site` accept the global `--platform <id>` (or
    `DESIGN_DATA_PLATFORM` / `default_platform`) and apply the Foundation to Platform cascade
    before building scenes: tokens are filtered and overridden, and extension components,
    relationships and tokens are layered in.
  - A recipe binding that does not resolve under a platform is reported as
    `warning: platform '<id>': ...`. The site lists these in a panel instead of drawing nothing.
  - The site writes the platform into `data.json` and names it in the nav heading
    ("Foundation" when none is selected).
  - WASM: `Dataset.applyPlatform(manifest)` applies a manifest with its `extensions` merged
    inline, so `renderScene` and `renderSvg` render a platform build.
  - With no platform selected, output is unchanged.

- [#1598](https://github.com/adobe/spectrum-design-data/pull/1598) [`63c60e0`](https://github.com/adobe/spectrum-design-data/commit/63c60e09e16045552cb4b62c6b4d6e6d0b193dfb) Thanks [@GarthDB](https://github.com/GarthDB)! - SPEC-063 lets a component with no `size` option declare a one-entry `sizeScale`, the single
  size renderers draw (for example the fixed-size iOS switch). Zero or several entries on such a
  component are an error. `component-visuals.md` and `rules.yaml` say so. The native binary
  is versioned by `@adobe/design-data-tui`.

## 0.20.2

### Patch Changes

- [#1573](https://github.com/adobe/spectrum-design-data/pull/1573) [`6c59c1f`](https://github.com/adobe/spectrum-design-data/commit/6c59c1ffc26ee80e11b1354c8e97d1479023af30) Thanks [@GarthDB](https://github.com/GarthDB)! - Fix `design-data figma export --platform` dropping the other color-scheme modes of an
  overridden token.
  - An override record carries `manifest.json` as its file, so the exporter grouped it apart from
    its light and dark siblings and let it replace the whole variable.
  - Overrides now group with their foundation siblings; the three iOS seafoam tokens keep their
    dark value.
  - Exports without `--platform` are unchanged.

## 0.20.1

### Patch Changes

- [#1537](https://github.com/adobe/spectrum-design-data/pull/1537) [`2c6cb2f`](https://github.com/adobe/spectrum-design-data/commit/2c6cb2f7bb1c06df34c22137c54c673f9495730b) Thanks [@GarthDB](https://github.com/GarthDB)! - Keep a deprecated token's literal when `--redirect-deprecated` can't export its replacement.
  - **sdk/plugins/figma/**: skip the redirect, and report it in the summary,
    when the terminal replacement's value can't be converted for Figma.

## 0.20.0

### Minor Changes

- [#1547](https://github.com/adobe/spectrum-design-data/pull/1547) [`900b522`](https://github.com/adobe/spectrum-design-data/commit/900b522b5ef746f7d5f9640359a29089884db31e) Thanks [@GarthDB](https://github.com/GarthDB)! - `platform eject` can scaffold an opt-in consumer-codegen smoke workflow (closes h890.7.3).
  - **sdk/cli**: `platform eject --with-consumer-smoke` writes `consumer-smoke.yml`,
    which runs the repo's own `consumer/smoke.sh` when present.
  - **.github/actions/validate**: new `install-only` input installs the CLI and skips checks.
  - **.github/actions/validate**: release install picks the binary by runner OS and arch.
  - **docs/MIGRATION.md**: documents the flag and the `consumer/smoke.sh` contract.

### Patch Changes

- [#1559](https://github.com/adobe/spectrum-design-data/pull/1559) [`926f26b`](https://github.com/adobe/spectrum-design-data/commit/926f26b80eea984a061f4e06c3a710a6a13f167b) Thanks [@GarthDB](https://github.com/GarthDB)! - Hide the `FIGMA_TOKEN` value in `figma * --help` output (closes nd2b).
  - **sdk/cli/src/main.rs**: set `hide_env_values = true` on the token arg
    of `figma read/export/import/diff/pair`; clap no longer prints it.

## 0.19.0

### Minor Changes

- [#1552](https://github.com/adobe/spectrum-design-data/pull/1552) [`51074f2`](https://github.com/adobe/spectrum-design-data/commit/51074f211c78002ec2807207c5dcf745bc3c85d2) Thanks [@GarthDB](https://github.com/GarthDB)! - Make component reads follow the selected platform cascade (closes h890.30).

  <!-- Copyright 2026 Adobe. All rights reserved. -->
  - **design-data component**: with a platform selected, returns the merged
    component (extension components, implementation rows, replacements).
    Unchanged with no platform.
  - **design-data catalog export --out DIR**: new command writing the
    platform-merged `components/` and `guidelines/` catalogs.
  - **sdk/core manifest::load_merged_catalogs**: loads both through
    `apply_configured`.
  - **design-data-agent-mcp**: reads catalogs from `catalog export` instead of
    copying extension files in JS. Needs a `design-data` with `catalog export`.

## 0.18.0

### Minor Changes

- [`e4027eb`](https://github.com/adobe/spectrum-design-data/commit/e4027eb3470b3be44731b88ca28615508e051f91) - Figma export derives collection specs from mode sets and gains opt-in flags (cn3v.3, .4, .7).
  - **sdk/plugins/figma**: specs come from `graph.mode_sets`; variables match per collection.
  - **sdk/cli**: `figma export --modeless-layer` writes a modeless alias layer.
  - **sdk/cli**: `figma export|audit|diff --no-folder-prefix` use bare token names.

- [`30748a8`](https://github.com/adobe/spectrum-design-data/commit/30748a86bc397b648f36b9bcd29c223eb6bcab07) - Validate action can open a PR that bumps `foundationVersion` on drift (closes h890.7.2).
  - **.github/actions/validate**: new `open-pr` input; pins ahead of latest aren't drift.
  - **.github/actions/validate**: default `foundation-tag-prefix` is now
    `@adobe/spectrum-design-data@`; set it to keep `@adobe/spectrum-tokens@`.
  - **sdk/cli**: `platform eject` scaffolds `.github/workflows/foundation-drift.yml`.

## 0.17.0

### Minor Changes

- [#1538](https://github.com/adobe/spectrum-design-data/pull/1538) [`a5fc42f`](https://github.com/adobe/spectrum-design-data/commit/a5fc42ff5dc5b1c0dbc569a733021061e3a57115) Thanks [@GarthDB](https://github.com/GarthDB)! - `design-data figma export` and `figma audit` read the design-data graph, not `packages/tokens/src`.
  - **sdk/cli/**: load the resolved dataset (or `--manifest` cascade), then project it
    through the legacy converter before mapping. The token path argument is now an
    optional override.
  - **sdk/core/src/legacy.rs**: add a per-file graph projection with a global UUID map.
  - **sdk/plugins/figma/**: audit shares the projected input; mapper behavior is unchanged.
  - **sdk/cli/tests/**: a parity test proves the projection equals `packages/tokens/src`.

- [#1538](https://github.com/adobe/spectrum-design-data/pull/1538) [`a5fc42f`](https://github.com/adobe/spectrum-design-data/commit/a5fc42ff5dc5b1c0dbc569a733021061e3a57115) Thanks [@GarthDB](https://github.com/GarthDB)! - Token-type schemas and `naming-exceptions.json` now live in canonical packages.
  - **design-data-spec/schemas**: authoritative `token-types/` and `token-file.json`, exported as
    `@adobe/design-data-spec/schemas/*`. `sync-token-schemas.mjs` generates copies; CI checks drift.
  - **design-data/naming-exceptions.json**: moved here from `packages/tokens`.
  - **packages/tokens**: `schemas/` and `naming-exceptions.json` are now generated copies.
  - **docs/site/public/schemas**: regenerated, which updates six drifted files at the `$id` URLs.
  - **sdk CLI**: resolves the new locations first, falls back to the old layout for older tags,
    and bumps the embedded snapshot layout.
  - **tools/design-data**: `validate` resolves schemas through `@adobe/design-data-spec`.

- [#1539](https://github.com/adobe/spectrum-design-data/pull/1539) [`da64677`](https://github.com/adobe/spectrum-design-data/commit/da6467789ff0277102c4972703842fc0112e73eb) Thanks [@GarthDB](https://github.com/GarthDB)! - Figma export and audit map the design-data graph directly (closes xqln.14).
  - **sdk/plugins/figma/**: the mapper groups cascade records into export tokens without
    the legacy projection; payloads match the previous output byte for byte.
  - **sdk/cli/**: `figma export` and `figma audit` reject flat legacy token directories.
  - **sdk/plugins/figma/src/import/**: `diff_values` no longer takes a legacy token list.
  - **sdk/plugins/figma/tests/**: a pinned cascade fixture has a golden payload.

### Patch Changes

- [#1539](https://github.com/adobe/spectrum-design-data/pull/1539) [`da64677`](https://github.com/adobe/spectrum-design-data/commit/da6467789ff0277102c4972703842fc0112e73eb) Thanks [@GarthDB](https://github.com/GarthDB)! - Stop embedding the legacy `packages/tokens/manifest.json` in the SDK (closes xqln.19).
  - **sdk/core**: remove the embedded `TOKENS_MANIFEST` and `ResolvedData.manifest`.
  - **sdk/core**: bump the embedded snapshot marker so stale snapshots re-extract.

- [#1539](https://github.com/adobe/spectrum-design-data/pull/1539) [`da64677`](https://github.com/adobe/spectrum-design-data/commit/da6467789ff0277102c4972703842fc0112e73eb) Thanks [@GarthDB](https://github.com/GarthDB)! - Reject path traversal and link entries when extracting remote archives.
  - **sdk/core/src/data_source/fetch.rs**: refuse `..`/absolute paths, skip symlinks and hardlinks.

## 0.16.0

### Minor Changes

- [#1531](https://github.com/adobe/spectrum-design-data/pull/1531) [`10f4ddc`](https://github.com/adobe/spectrum-design-data/commit/10f4ddceacca9b66a0ef9f1a883d408d91447f1c) Thanks [@GarthDB](https://github.com/GarthDB)! - Add opt-in `--redirect-deprecated` to `design-data figma export`.
  - **sdk/plugins/figma/**: export a deprecated token with a `renamed`
    replacement as an alias to the terminal replacement in every mode,
    following chains. Cycles, missing targets and schema-class mismatches
    keep the token's own value and are reported.
  - **sdk/cli/**: add the flag and report redirected and skipped counts.
    Default behavior is unchanged.
  - **sdk/README.md**: document the flag.

## 0.15.0

### Minor Changes

- [#1530](https://github.com/adobe/spectrum-design-data/pull/1530) [`04313a4`](https://github.com/adobe/spectrum-design-data/commit/04313a442619c1965d98697088cfedf507f6cebd) Thanks [@GarthDB](https://github.com/GarthDB)! - Guard Figma export writes against concurrent changes and verify their readback.
  - **sdk/plugins/figma/**: retain raw API metadata, compare concurrent state, remap temporary IDs,
    and verify written values and preserved state.
  - **sdk/cli/**: report success only after verification; provide explicit bypasses, numeric tolerance
    and verification reports without retrying ambiguous writes.
  - **sdk/README.md**: document write safeguards, recovery and read-only dry runs.

  <!-- Copyright 2026 Adobe. All rights reserved. Licensed under Apache-2.0. -->

### Patch Changes

- [#1528](https://github.com/adobe/spectrum-design-data/pull/1528) [`9acb38a`](https://github.com/adobe/spectrum-design-data/commit/9acb38ad05f89aedf9ccd6f7d524a63fadde2404) Thanks [@GarthDB](https://github.com/GarthDB)! - Fix Figma export of named font weights, numeric angles, multipliers, and their aliases.
  - **sdk/plugins/figma/src/mapping/**: export named weights as STRING and angles and multipliers
    as FLOAT; preserve schema types, scalar/mode-set alias references, existing IDs,
    and dangling-reference checks.
  - **sdk/plugins/figma/src/audit.rs**: report unsupported units and alias targets
    with explicit reasons.
  - **sdk/cli/**: expose unsupported-unit and target diagnostics and test audit output.
  - **sdk/README.md**: document supported values, aliases, and remaining exclusions.

  <!-- Copyright 2026 Adobe. All rights reserved. Licensed under Apache-2.0. -->

## 0.14.1

### Patch Changes

- [#1516](https://github.com/adobe/spectrum-design-data/pull/1516) [`1cce74b`](https://github.com/adobe/spectrum-design-data/commit/1cce74b35a7ecb48302b7114cd89063604ca8440) Thanks [@GarthDB](https://github.com/GarthDB)! - Fix standalone platform manifest loading with implementation fragments.
  - **sdk/core/src/data_source/embedded.rs**: embed fragment schemas and dependencies.
    Refresh older cached snapshot layouts.
  - **sdk/core/src/manifest.rs**: cover ejected mappings and reject invalid implementation rows.
  - **sdk/core/build.rs**, **sdk/moon.yml**: rebuild and check embedded schema changes.

  <!-- Copyright 2026 Adobe. All rights reserved. -->

## 0.14.0

### Minor Changes

- [#1484](https://github.com/adobe/spectrum-design-data/pull/1484) [`a6b8360`](https://github.com/adobe/spectrum-design-data/commit/a6b83605ff76405d4de830169ab5101b04eb788c) Thanks [@GarthDB](https://github.com/GarthDB)! - Extract Figma and DTCG into plugin crates and add a `TokenExporter` trait (closes #1484).
  - **sdk/core**: adds `export::TokenExporter`, the compiled-in seam for pure graph -> document
    exporters, and widens `suggest::tokenize`, `TokenGraph::has_relationship_record`, and
    `TokenGraph::resolve_alias_in_context` to `pub` so the new plugin crates can use them.

## 0.13.0

### Minor Changes

- [#1434](https://github.com/adobe/spectrum-design-data/pull/1434) [`47db5e9`](https://github.com/adobe/spectrum-design-data/commit/47db5e9c8069b90e7377a0096ad18fa72c86fb2c) Thanks [@GarthDB](https://github.com/GarthDB)! - Route `$ref`-backed color-set CTR tokens (e.g. `action-bar-border-color`,
  `popover-border-color`, `card-selection-background-color`) through the Figma
  variables diff's per-mode comparison instead of reporting them
  `skipped-uncovered` (closes spectrum-design-data-2god).
  - **sdk/core/src/figma/import.rs**: `diff_values`'s multi-mode routing gate
    now also accepts a variable whose design-data token is CTR/relationship-backed
    (`graph.has_relationship_record`), not only one carrying a `conceptId`/`setUuid`
    directly on its resolved record — the link a `$ref`-backed color-set CTR carries
    only on its `RelationshipRecord`, never on the resolved `TokenRecord`.

## 0.12.0

### Minor Changes

- [#1432](https://github.com/adobe/spectrum-design-data/pull/1432) [`0c2efe3`](https://github.com/adobe/spectrum-design-data/commit/0c2efe3b039cf5ee59e9dcbaa0c1fa9a59d807ee) Thanks [@GarthDB](https://github.com/GarthDB)! - Platform manifests can now declare platform-local mode sets via `extensions/mode-sets/`,
  scoped to that platform's resolution (declare-or-replace by name, same as
  `extensions/fields/`).
  - **sdk/core/src/manifest.rs**: added `mode-sets` to `CONCAT_CATEGORIES`, wiring
    per-fragment validation against `mode-set.schema.json`.
  - **sdk/core/src/graph.rs**: `apply_platform_manifest` now reads `extensions.modeSets`
    and upserts each into `graph.mode_sets` (cascade and SPEC-005 already operate on it
    generically).
  - **design-data-spec**: documented `extensions/mode-sets/` in `manifest.md` and
    `mode-sets.md` (closes spectrum-design-data-h890.24).

- [#1430](https://github.com/adobe/spectrum-design-data/pull/1430) [`d3ae6e3`](https://github.com/adobe/spectrum-design-data/commit/d3ae6e3e0a5a35223ac687a72e4b7e6580256eea) Thanks [@GarthDB](https://github.com/GarthDB)! - Load platform-manifest extensions from the sibling `extensions/` directory
  (glob-discovered, per-fragment schema-validated, merged at load time) instead of an
  inline `extensions` object, matching the Layer 1 format change in design-data-spec@4.0.0
  (closes spectrum-design-data-h890.26.6).
  - **sdk/core manifest loader (surfaced via wasm/tui)**: glob-discovers
    `extensions/{tokens,components,fields,guidelines,relationships,platform-extensions}/`,
    validates each fragment against its category schema, and merges them at load time
    (deep-merge for `tokens/`, sorted-path-order/last-wins otherwise); manifests using the
    old inline `extensions` object are now rejected (#1422, #1423).

## 0.11.0

### Minor Changes

- [#1428](https://github.com/adobe/spectrum-design-data/pull/1428) [`6005339`](https://github.com/adobe/spectrum-design-data/commit/6005339a0678226eee3e827fd5bbfa793f5bccc7) Thanks [@GarthDB](https://github.com/GarthDB)! - Add a canonical `conceptId` UUID shared by every mode row of a design concept (closes the
  concept-identity gap in proposal 013), and retire the transitional `set_uuid` cascade-migration
  bridge field in the same release now that `conceptId` fully subsumes its role.
  - **packages/tokens/schemas/token-types/alias.json**: removed `set_uuid`; `conceptId` was
    already documented alongside `uuid` on the token schema.
  - **packages/design-data/tokens/\*.tokens.json**: backfilled `conceptId` on every token
    (reusing existing `set_uuid` values where present) and removed `set_uuid`.
  - **sdk/core/src/{graph,legacy,migrate,figma/import}.rs**: re-keyed concept grouping,
    legacy-output reconstruction, migration, and Figma import onto `conceptId`; CTR-side
    camelCase `setUuid`/`setSchema` bridging is unchanged. `set_schema` is retained as-is —
    it encodes set-type, not concept identity.
  - **sdk/core/src/validate/rules/spec059.rs** (new): `alias-mode-context-compatibility`,
    a mode analogue of SPEC-002 flagging an alias pinned to a mode-mismatched target.
  - **spec/{cascade,token-format}.md**: normativize `conceptId` and context-aware `$ref`
    resolution against a `conceptId` anchor.
  - **conformance fixtures**: renamed `set_uuid` → `conceptId` throughout.

## 0.10.0

### Minor Changes

- [#1388](https://github.com/adobe/spectrum-design-data/pull/1388) [`17239f3`](https://github.com/adobe/spectrum-design-data/commit/17239f31fe23279e1034ef4dd1d1c3072d550a16) Thanks [@GarthDB](https://github.com/GarthDB)! - Let a platform manifest carry field declarations as a first-class,
  cascade-consumable `extensions` section (bead spectrum-design-data-h890.23.2),
  continuing the cascade parity work started for components/platformExtensions
  in h890.22.
  - **packages/design-data-spec/schemas/manifest.schema.json**: `extensions`
    gains `fields` (array of `field.schema.json` items).
  - **packages/design-data-spec/spec/manifest.md**: capability matrix and a new
    `extensions.fields` subsection document the add-or-replace-by-name
    semantics, including the `conceptOrder` name-reference caveat.
  - **sdk/core/src/graph.rs**: `apply_platform_manifest` adds a guarded section
    that add-or-replaces into the field catalog by `name`, reusing the
    existing `FieldRecord`/`load_spec_fields` and `upsert_by_key` — no
    struct change, so no cache-schema-version bump is needed.

- [#1387](https://github.com/adobe/spectrum-design-data/pull/1387) [`eb6e57f`](https://github.com/adobe/spectrum-design-data/commit/eb6e57f47c6bb38e2675418e9ef7f0737a385f3b) Thanks [@GarthDB](https://github.com/GarthDB)! - Let a platform manifest carry guideline documents as a first-class,
  cascade-consumable `extensions` section (bead spectrum-design-data-h890.23.1),
  continuing the cascade parity work started for components/platformExtensions
  in h890.22.
  - **packages/design-data-spec/schemas/manifest.schema.json**: `extensions`
    gains `guidelines` (array of `guideline.schema.json` items).
  - **packages/design-data-spec/spec/manifest.md**: capability matrix and a new
    `extensions.guidelines` subsection document the add-or-replace-by-name
    semantics.
  - **sdk/core/src/graph.rs**: `apply_platform_manifest` adds a guarded section
    that add-or-replaces into the guideline catalog by `name`, reusing the
    existing `GuidelineRecord`/`load_spec_guidelines` and `upsert_by_key` — no
    struct change, so no cache-schema-version bump is needed.

- [#1390](https://github.com/adobe/spectrum-design-data/pull/1390) [`3aa312d`](https://github.com/adobe/spectrum-design-data/commit/3aa312db6a055108f685b832dfafdf195ab088fc) Thanks [@GarthDB](https://github.com/GarthDB)! - Let a platform manifest overlay add/remove naming exceptions onto the base
  set used by naming validation (bead spectrum-design-data-h890.23.4),
  completing the cascade parity work for h890.23.
  - **packages/design-data-spec/schemas/manifest.schema.json**: `extensions`
    gains `namingExceptions` (`{ add, remove }`, both optional arrays of
    non-empty strings).
  - **packages/design-data-spec/spec/manifest.md**: capability matrix and a new
    `extensions.namingExceptions` subsection document the add/remove overlay
    semantics (`remove` applied before `add`, so add wins on overlap).
  - **sdk/core/src/naming.rs**: new `apply_naming_exceptions_overlay` helper;
    naming exceptions stay a plain `HashSet<String>` outside `TokenGraph`, so
    the overlay is applied where `validate_all_with_full_options` already
    loads the sibling `manifest.json`, rather than as a graph-cascade section.

- [#1389](https://github.com/adobe/spectrum-design-data/pull/1389) [`e0300ab`](https://github.com/adobe/spectrum-design-data/commit/e0300ab6167bc237c83d9d45885a10405c10b974) Thanks [@GarthDB](https://github.com/GarthDB)! - Let a platform manifest add, override, or remove Component/Token
  Relationship (CTR) entries via a new `extensions.relationships` section
  (bead spectrum-design-data-h890.23.3), continuing the cascade parity work
  started for components/platformExtensions in h890.22.
  - **packages/design-data-spec/schemas/manifest.schema.json**: `extensions`
    gains `relationships` (array of `relationship.schema.json` items, or
    `{op: "override"|"remove", uuid, value?}` targeting entries).
  - **packages/design-data-spec/spec/manifest.md**: capability matrix and a
    new `extensions.relationships` subsection document the identity model —
    add is positional, override/remove require a `uuid` since relationships
    have no other stable key.
  - **sdk/core/src/graph.rs**: `apply_platform_manifest` adds a guarded
    section handling add/override/remove, reusing the existing
    `RelationshipRecord`. Add always appends, even on a `uuid` collision;
    override/remove require an explicit `uuid` or error.

## 0.9.0

### Minor Changes

- [#1380](https://github.com/adobe/spectrum-design-data/pull/1380) [`cc15f52`](https://github.com/adobe/spectrum-design-data/commit/cc15f524d616e7fe602fa7445950ec89ec7a7279) Thanks [@GarthDB](https://github.com/GarthDB)! - Let a platform manifest carry component specs and platform-extension states
  as first-class, cascade-consumable sections, not just tokens — the first
  step in externalizing iOS-specific design data while keeping iOS capability
  in the monorepo (bead spectrum-design-data-h890.22).
  - **packages/design-data-spec/schemas/manifest.schema.json**: `extensions`
    gains `components` (array of `component.schema.json` items) and
    `platformExtensions` (array of `platform-extension.json` items).
  - **sdk/core/src/graph.rs**: `apply_platform_manifest` adds two guarded
    sections — `extensions.components` add-or-replaces into the component
    catalog by name; `extensions.platformExtensions` add-or-replaces by
    `(platform, extends)` and rejects a `termId` that doesn't exist in the
    referenced base registry.

- [#1376](https://github.com/adobe/spectrum-design-data/pull/1376) [`adf5595`](https://github.com/adobe/spectrum-design-data/commit/adf55951bf3c753f5c448d869c04959cc229bf6b) Thanks [@GarthDB](https://github.com/GarthDB)! - Schema-validate `extensions.tokens` in the platform manifest, closing a gap
  where malformed extension tokens (bad `$schema`, missing `name`) previously
  failed silently or downstream instead of at manifest-validation time (closes
  bead spectrum-design-data-9osr).
  - **packages/design-data-spec/schemas/manifest.schema.json**: `extensions.tokens`
    now references `cascade-file.schema.json`, so entries must match the same
    cascade token shape as `token.schema.json`.
  - **sdk/core/src/schema.rs**: `SchemaRegistry::validate_manifest` now registers
    sibling schemas (`token.schema.json`, `cascade-file.schema.json`,
    `value-types/*`) via `collect_schema_resources`, so the new cross-schema
    `$ref` resolves offline instead of erroring.

## 0.8.0

### Minor Changes

- [#1365](https://github.com/adobe/spectrum-design-data/pull/1365) [`a7d3693`](https://github.com/adobe/spectrum-design-data/commit/a7d369357d997fa3f678225a220d26e5cb7f81ee) Thanks [@GarthDB](https://github.com/GarthDB)! - Enforce cascade type-safety on manifest overrides targeting alias-only tokens.
  - **sdk/core/src/graph.rs**: `resolve_override_targets` now resolves the shadowed
    token's value through its alias chain (`TokenRecord::resolve_leaf`) instead of
    only reading a literal `value`, so an override that changes a `$ref`-aliased
    token's value type (e.g. color → dimension) is rejected like the existing
    literal-value case, instead of silently applying.

- [#1367](https://github.com/adobe/spectrum-design-data/pull/1367) [`fdff7f5`](https://github.com/adobe/spectrum-design-data/commit/fdff7f5af05b19e61ecb6d20c87df0b77445109b) Thanks [@GarthDB](https://github.com/GarthDB)! - Add a standalone `validate-manifest` CLI subcommand (closes bead spectrum-design-data-h890.5).
  - **sdk/cli/src/main.rs**: new `validate-manifest [PATH] [--manifest FILE] [--format]`
    subcommand — validates a configured Layer 2 platform manifest (Layer 1 schema shape +
    apply-time cascade checks) with CI-friendly exit codes, without running a query.
  - **sdk/core/src/data_source/mod.rs**: `CliPathOverrides` gains a `platform_manifest`
    override so the manifest can be supplied on the command line, winning over the
    `.design-data.toml` `manifest` key.

### Patch Changes

- [#1360](https://github.com/adobe/spectrum-design-data/pull/1360) [`4b841f2`](https://github.com/adobe/spectrum-design-data/commit/4b841f2dba5089bd37f96afd6c22d98c93401f62) Thanks [@GarthDB](https://github.com/GarthDB)! - Load tokens from the resolved `[source]` for `query`/`resolve`/legacy-output-cascaded (h890.19).
  - **sdk/cli/src/main.rs**: `run_query`, `run_resolve`, and
    `run_migrate_legacy_output_cascaded` now load the dataset from
    `resolved.tokens_root` (an explicit PATH argument still wins) instead of always
    reading the raw CWD, so a `.design-data.toml` `[source]` block actually takes
    effect — matching the pattern already used by `run_primer`/`run_cache_build`.

- [#1366](https://github.com/adobe/spectrum-design-data/pull/1366) [`30a282c`](https://github.com/adobe/spectrum-design-data/commit/30a282c7c6493188cc6370e20be5eb3bd783048c) Thanks [@GarthDB](https://github.com/GarthDB)! - Ship spec schemas in the GitHub tarball so manifest Layer-1 validation runs (closes bead h890.4).
  - **sdk/core/src/data_source/fetch.rs**: `should_extract` now retains
    `packages/design-data-spec/schemas/**`, which was previously dropped during
    tarball extraction of a fetched foundation.
  - **sdk/core/src/manifest.rs**: `apply_configured` now errors when a platform
    manifest is configured but `manifest.schema.json` cannot be located, instead of
    silently skipping Layer 1 validation.
  - **sdk/core/src/data_source/embedded.rs**: the embedded fallback snapshot (used
    outside a monorepo checkout, with no fetched or local source) now also bakes in
    `manifest.schema.json`, so the new guard above doesn't newly break that path.

- [#1363](https://github.com/adobe/spectrum-design-data/pull/1363) [`01e7a9c`](https://github.com/adobe/spectrum-design-data/commit/01e7a9cce239d42167dc88fdc998c3a87413c1dd) Thanks [@GarthDB](https://github.com/GarthDB)! - Load tokens from the resolved `[source]` for `validate`/`dump-legacy-keys` (h890.20).
  - **sdk/cli/src/main.rs**: `run_validate` and `run_dump_legacy_keys` now load the
    dataset from `resolved.tokens_root` (an explicit PATH argument still wins)
    instead of always reading the raw CWD, so a `.design-data.toml` `[source]`
    block actually takes effect — matching the pattern already used by
    `run_query`/`run_resolve`/`run_migrate_legacy_output_cascaded` (h890.19).

## 0.7.1

### Patch Changes

- [#1358](https://github.com/adobe/spectrum-design-data/pull/1358) [`46a5a8b`](https://github.com/adobe/spectrum-design-data/commit/46a5a8baf54063697b476c90196adf186231654b) Thanks [@GarthDB](https://github.com/GarthDB)! - Expose legacy-name decomposition for platform-manifest tooling (closes h890.8).
  - **sdk/cli/src/main.rs**: new `decompose-legacy-name` subcommand (exposes
    `naming::parse_legacy_name`/`roundtrips`) and `dump-legacy-keys` subcommand
    (exposes `naming::extract_legacy_key` per token, undeduped) so external
    importers can resolve legacy slugs without reimplementing the algorithm.

- [#1358](https://github.com/adobe/spectrum-design-data/pull/1358) [`46a5a8b`](https://github.com/adobe/spectrum-design-data/commit/46a5a8baf54063697b476c90196adf186231654b) Thanks [@GarthDB](https://github.com/GarthDB)! - Add `migrate legacy-output-cascaded` for feeding classic-schema consumers (e.g. iOS
  tokentool) from a manifest-resolved dataset (h890.10).
  - **sdk/core/src/graph.rs**: `apply_platform_manifest` overrides now replace the
    targeted Foundation-layer record in place instead of shadowing it under a
    synthetic key, so every graph consumer (not just this new command) sees one
    deterministic record per token.
  - **sdk/cli/src/main.rs**: new `migrate legacy-output-cascaded [PATH] --output FILE`
    applies the configured platform manifest cascade before converting to legacy
    schema.
  - **sdk/core/src/legacy.rs**: new `convert_records` entry point converts an
    already-cascaded in-memory array; `build_mode_entry`'s `$schema` fallback for
    schema-less override records now matches alias-ness instead of copying an
    unrelated sibling's schema, and no longer matches the token being processed.

- [#1356](https://github.com/adobe/spectrum-design-data/pull/1356) [`33225fb`](https://github.com/adobe/spectrum-design-data/commit/33225fb76a313247bcd054a6ef21eb6dbeb7ebbc) Thanks [@GarthDB](https://github.com/GarthDB)! - Fix manifest overrides silently no-oping when targeted by a token's legacy slug.
  - **sdk/core/src/graph.rs**: `resolve_override_targets` now resolves non-query
    `target` values through `resolve_alias_key` (uuid → graph key → legacy-name
    index) instead of a partial uuid/direct-key-only lookup, so overrides written
    against legacy names (e.g. `blue-100`) actually apply.

## 0.7.0

### Minor Changes

- [#1353](https://github.com/adobe/spectrum-design-data/pull/1353) [`b983e40`](https://github.com/adobe/spectrum-design-data/commit/b983e401d50d06f69df8bc711788842ec80fdf85) Thanks [@GarthDB](https://github.com/GarthDB)! - Decouple the platform manifest from the source and let the GitHub source pin any ref.
  - **sdk/core/src/data_source/mod.rs**: hoist `manifest` to a top-level, source-independent
    `.design-data.toml` key so a Layer 2 platform manifest cascades over any source (path, github,
    or the embedded/probed default), not only `type = "path"`; `deny_unknown_fields` now rejects
    misplaced keys instead of silently dropping them.
  - **sdk/core/src/data_source/fetch.rs**: the `github` source pins by exactly one of `tag`,
    `branch`, or `sha` (release tarball over HTTPS — no Node, no git binary); branch pins refetch
    each run, tag/sha stay cached. Also fixes stale-cache eviction, which scanned a non-existent
    parent dir and never pruned old refs — now prunes the same repo's other refs, leaving other
    repos untouched.

## 0.6.0

### Minor Changes

- [#1302](https://github.com/adobe/spectrum-design-data/pull/1302) [`50d0ffe`](https://github.com/adobe/spectrum-design-data/commit/50d0ffe75b7303bea6b113877b7e559fd4a985de) Thanks [@GarthDB](https://github.com/GarthDB)! - Change token name-object `state` from a single (optionally hyphenated) string to
  an ordered array of atomic state ids (Proposal 006, supersedes Proposal 005's
  hyphenated-compound encoding).
  - **docs/proposals/006-compound-states-as-array.md**: new proposal; Proposal 005
    marked superseded.
  - **packages/design-data/fields/state.json**, **registry/states.json**: `state`
    is now `array` type; dropped the dead compound-hyphenation pattern.
  - **packages/design-data-spec/schemas**: name-object `state` is now an array of
    atomic ids, `minItems: 1`; `field.schema.json`'s `valueType` enum gained
    `"array"` so `state.json` validates structurally.
  - **packages/design-data/tokens/\*.tokens.json**: every token's `name.state`
    migrated to array form (`"hover"` → `["hover"]`, `"selected-hover"` →
    `["selected", "hover"]`).
  - **sdk/core**: `NameObject.state` is `Option<Vec<String>>`; legacy-key
    generation and validation rules updated for array state. Query filters
    (`state=x`) now match any element of a compound array — see `spec/query.md`.
  - **tools/token-mapping-analyzer**: JS decomposer kept in parity with Rust.

## 0.5.0

### Minor Changes

- [#1229](https://github.com/adobe/spectrum-design-data/pull/1229) [`b4f79db`](https://github.com/adobe/spectrum-design-data/commit/b4f79db78d8b889b46b98d0fc26d424c1d4fe5fe) Thanks [@GarthDB](https://github.com/GarthDB)! - Route tab-item, menu-item, and in-field-stepper anatomy sub-parts to their real parent
  component, clearing 123 SPEC-009 warnings (part of spectrum-design-data-uep; remaining
  71 tokens tracked separately pending a taxonomy ruling).
  - **packages/design-data/registry/anatomy-terms.json**: add `in-field-stepper`; mark
    `tab-item`/`menu-item` `usedIn: ["tokens"]`.
  - **packages/design-data/tokens/{layout,color}-component.tokens.json**: 123 tokens gain
    `component` (real parent: `tabs`, `menu`, `number-field`) + `anatomy` (sub-part) + a
    pinned `legacyKey` so the published key is unchanged.
  - **packages/tokens/src/{layout,color}-component.json**: regenerated; only the flat
    `component` attribute value changed (67 tokens), no key renames.
  - **packages/tokens/naming-exceptions.json** / **validation-snapshot.json**: track the
    49 tokens whose pinned legacy key no longer roundtrips through canonical name
    generation (category `anatomy-decomposition`).
  - **packages/tokens/test/checkComponentProps.js**: recognize anatomy sub-part prefixes
    (via the anatomy registry) as valid even when they don't match `component`.
  - **sdk/core/src/migrate.rs**: `thin_name_val` now pins `legacyKey` when a corrected
    `component` no longer reproduces the original key, fixing legacy→cascade roundtrip.

## 0.4.0

### Minor Changes

- [#1192](https://github.com/adobe/spectrum-design-data/pull/1192) [`c10d8cb`](https://github.com/adobe/spectrum-design-data/commit/c10d8cbe1a2d87edc258b5510778e6d5042ab33c) Thanks [@GarthDB](https://github.com/GarthDB)! - Add cascade lifecycle ops and wire token creation to cascade format
  (Phase B / B2, closes #1192).
  - **sdk/core/src/authoring/lifecycle.rs**: new module with five lifecycle
    mutation ops against `*.tokens.json` cascade arrays — `edit_token`,
    `deprecate_token`, `rename_token`, `rewire_alias`, and `remove_token` —
    enforcing UUID stability, cross-field deprecation rules, and
    ref-resolution guards on alias-rewire and remove.
  - **sdk/core/src/authoring/session.rs**: `commit_session` now writes via
    `write_cascade_token`; new tokens are stamped with `introduced` at the
    active dataset spec version (`authoring-workflow.md` L71).

- [#1195](https://github.com/adobe/spectrum-design-data/pull/1195) [`836e4d4`](https://github.com/adobe/spectrum-design-data/commit/836e4d4249a8e3463bfcac917f0a77e703b1fd84) Thanks [@GarthDB](https://github.com/GarthDB)! - Add core mode-set lifecycle operations (Phase B / B3, closes #spectrum-design-data-122.3).
  - **sdk/core/src/authoring/mode_set.rs**: new module with five mode-set mutation
    ops — `add_mode`, `rename_mode` (with full cascade propagation to token `name`
    fields), `remove_mode` (guarded against referenced tokens and the active default),
    `create_mode_set` (authors a new mode-set file with canonical `$schema` /
    `specVersion`), and `remove_mode_set` (guarded against any token referencing the
    dimension).

- [#1194](https://github.com/adobe/spectrum-design-data/pull/1194) [`57045de`](https://github.com/adobe/spectrum-design-data/commit/57045def583992511624c5a077bdb4a7193a1aa9) Thanks [@GarthDB](https://github.com/GarthDB)! - Add catalog-aware token classification (Phase B / B4, closes #122.4).
  - **sdk/scripts/generate-registry-data.js**: emit `build_field_catalog()` alongside
    `build_registry_map()` — 24 field entries with position, validation severity,
    scope, required, has_registry, and value_type embedded at compile time.
  - **sdk/core/src/registry.rs**: add `FieldValidation`, `FieldCatalogEntry`, and
    `FieldCatalog::embedded()` / `get()` types backed by the generated catalog.
  - **sdk/core/src/authoring/session.rs**: new `validate_classification` validates
    every name-object field against the catalog — unknown keys are errors, advisory
    out-of-vocab values are warnings, and SPEC-042 scope mismatches are warnings.
  - **sdk/core/src/authoring/draft.rs**: add `FieldDiagnostic` (uses `report::Severity`)
    to carry advisory warnings in `ClassificationDraftDto`; `build_name_object` now
    orders fields by `serialization.position` and emits integer-typed fields as JSON
    numbers.
  - **sdk/core/src/validate/rules/mod.rs**: widen `schema_domain` / `DOMAIN_SCHEMAS`
    to `pub(crate)` for reuse by the authoring validator.

- [#1196](https://github.com/adobe/spectrum-design-data/pull/1196) [`3723271`](https://github.com/adobe/spectrum-design-data/commit/37232711dc69fca79c4baa37ff301412f8ccc7bd) Thanks [@GarthDB](https://github.com/GarthDB)! - add lifecycle action-picker modal to the TUI (closes spectrum-design-data-si6.2).
  - **sdk/tui/src/authoring.rs**: new `AuthoringMenuState` state machine with
    PickAction → PickToken → Form → Confirm flow for five lifecycle ops.
  - **sdk/tui/src/view/authoring.rs**: renderer for all five op forms
    (edit, deprecate, rename, rewire alias, remove).
  - **sdk/tui/src/update/lifecycle.rs**: deferred `Task::cmd` calling core
    lifecycle ops; `handle_lifecycle_done` for the new `LifecycleDone` message.
  - **sdk/tui/src/model/views.rs**: add `uuid` + `source_path` to `QueryRow`;
    add `Modal::Authoring` variant with all required `impl Modal` arms.
  - **sdk/tui/src/message.rs**: add `Message::LifecycleDone` variant.
  - **sdk/tui/src/wizard_common/classification.rs**: add `handle_key_event`
    method for reuse in the rename form.

- [#1196](https://github.com/adobe/spectrum-design-data/pull/1196) [`3723271`](https://github.com/adobe/spectrum-design-data/commit/37232711dc69fca79c4baa37ff301412f8ccc7bd) Thanks [@GarthDB](https://github.com/GarthDB)! - Add TUI mode-set op forms and split authoring module (Phase B / si6.3).
  - **sdk/tui/src/authoring/**: split monolithic `authoring.rs` into `mod.rs`,
    `forms.rs`, and `mode_set.rs` to stay under the 800-LOC budget; public API
    unchanged.
  - **sdk/tui/src/authoring/mode_set.rs**: five mode-set op forms behind
    "Mode-sets…" in the authoring action-picker (add mode, rename mode, remove
    mode, create mode-set, remove mode-set).
  - **sdk/tui/src/update/lifecycle.rs**: add `LifecycleExecute::ModeSet` arm
    dispatching all five core mode-set ops.
  - **sdk/tui/src/view/authoring.rs**: renderers for mode-set menu, file picker,
    mode picker, and all three op forms.

### Patch Changes

- [#1196](https://github.com/adobe/spectrum-design-data/pull/1196) [`3723271`](https://github.com/adobe/spectrum-design-data/commit/37232711dc69fca79c4baa37ff301412f8ccc7bd) Thanks [@GarthDB](https://github.com/GarthDB)! - Split at-cap mode-set modules to restore LOC headroom.
  - **sdk/tui/src/authoring/mode_set_handlers.rs**: new file — handler/builder methods
    extracted from `mode_set.rs` which was at the 800-LOC cap; now 238 LOC.
  - **sdk/tui/src/authoring/mode_set.rs**: retains data types only (238 LOC, was 799).
  - **sdk/tui/src/view/authoring_mode_set.rs**: new file — six mode-set renderers
    extracted from `view/authoring.rs` which was at the 798-LOC cap.
  - **sdk/tui/src/view/authoring.rs**: retains dispatcher and lifecycle renderers
    (581 LOC, was 798).

## 0.3.0

### Wizard improvements

Wizards (authoring, find, naming) are more consistent and easier to navigate.

- **Esc goes back, not cancel**: Esc on any screen past the first goes back one step; Esc on
  screen 1 still cancels. Applies to all three wizard types.
  ([#1160](https://github.com/adobe/spectrum-design-data/pull/1160),
  [#1172](https://github.com/adobe/spectrum-design-data/pull/1172))
- **Step indicator**: Title bar now shows `Step N of M — Name` uniformly across all wizards.
  ([#1169](https://github.com/adobe/spectrum-design-data/pull/1169))
- **Context-sensitive help**: `?` opens a help overlay from inside any wizard, with the WIZARD
  section promoted to the top; scroll with j/k, dismiss with `?` or Esc.
  ([#1172](https://github.com/adobe/spectrum-design-data/pull/1172))
- **Find wizard Preview button**: Tab now cycles to an explicit `▶ Preview N token(s) →` button;
  Enter only advances to the preview screen when that button is focused, ending the Enter-key
  overload on filter fields.
  ([#1173](https://github.com/adobe/spectrum-design-data/pull/1173))
- **Readline editing in text fields**: Ctrl-A/E/W/U now work in authoring wizard text fields.
  ([#1172](https://github.com/adobe/spectrum-design-data/pull/1172))

### Command palette

- **Fuzzy matching with highlights**: Candidates are ranked by subsequence score; matched
  characters are underlined in the list and bolded on the selected row.
  ([#1168](https://github.com/adobe/spectrum-design-data/pull/1168))
- **Did-you-mean suggestions**: Invalid commands show a hint when a close match exists
  (e.g. `unknown command: descrbe — did you mean \`describe\`?`).
  ([#1172](https://github.com/adobe/spectrum-design-data/pull/1172))

### Result views

Improvements across query, resolve, validate, and describe result views.

- **Cell truncation**: Long names and tokens are clipped with `…` using unicode-aware widths so
  CJK/emoji glyphs count as two columns.
  ([#1161](https://github.com/adobe/spectrum-design-data/pull/1161))
- **Validate grouping**: Findings are grouped by `(rule, message)` with a `×N ▶/▼` badge;
  Enter expands or collapses a group.
  ([#1165](https://github.com/adobe/spectrum-design-data/pull/1165))
- **Validate message cleanup**: Embedded JSON refs in error messages are rewritten as readable
  `key=value` pairs (e.g. `component=chevron-icon property=size-75`).
  ([#1162](https://github.com/adobe/spectrum-design-data/pull/1162))
- **Describe row selection and yank**: j/k/g/G/PgUp/PgDn navigate a highlighted line cursor;
  `y` yanks the selected line, `Y` yanks the full JSON document.
  ([#1170](https://github.com/adobe/spectrum-design-data/pull/1170))
- **Navigation and empty states**: g/G jump to first/last row in all list views; zero-result
  and zero-issue states show a centered message instead of a blank list.
  ([#1164](https://github.com/adobe/spectrum-design-data/pull/1164))
- **Persistent selection-mode indicator**: A bold `[SEL]` badge appears in the status line
  whenever mouse text-selection mode is active.
  ([#1172](https://github.com/adobe/spectrum-design-data/pull/1172))

### Infrastructure

- **Auto-dismissing toast**: Clipboard copy confirmations and momentary notices now show as a
  3 s toast overlay in the right half of the view, leaving the status line for persistent state.
  ([#1167](https://github.com/adobe/spectrum-design-data/pull/1167))
- **Click-region registry**: Replaced `compute_hit_regions` with `ratatui-interact`
  `ClickRegionRegistry`; click regions are registered co-located with rendering, eliminating
  ~110 lines of duplicated layout math.
  ([#1171](https://github.com/adobe/spectrum-design-data/pull/1171))

## 0.2.1

### Patch Changes

- [#1158](https://github.com/adobe/spectrum-design-data/pull/1158) [`143abaf`](https://github.com/adobe/spectrum-design-data/commit/143abaf0b5f5af66de88ad5c8a5bad31597fca69) Thanks [@GarthDB](https://github.com/GarthDB)! - Fix wizard S1 suggestion list to show readable token names, not file-path IDs.
  - **sdk/tui/src/view.rs** (`render_intent_content`): use `display_name()` as
    the primary label; show source file basename as a dimmed secondary column.
  - **sdk/core/src/suggest.rs** (`SuggestionResult::display_name`): new method
    deriving the legacy name from the token's `name` object via
    `extract_legacy_key`; falls back to the raw graph key when no name object
    is present.

## 0.2.0

### Minor Changes

- [#1121](https://github.com/adobe/spectrum-design-data/pull/1121) [`1b45ddd`](https://github.com/adobe/spectrum-design-data/commit/1b45ddd4b4fa1e3adb115bcd9b4d71056fc0f2e7) Thanks [@GarthDB](https://github.com/GarthDB)! - Improve SDK test ergonomics, regression guards, coverage, and add property/snapshot tests.
  - **sdk/tui/src/update_ctx.rs** (new): Extract `UpdateCtx` + `UpdateCtxBuilder`; fluent
    builder removes repetitive 8-field struct literals in write/describe/validate tests.
  - **sdk/tui/tests/common/mod.rs**: Add `settle()`, `type_str()`, `feed_keys()`,
    `assert_emits_cmd()`, `assert_no_effect()`, `buffer_to_string()` helpers.
  - **sdk/tui/src/task.rs**: Add `Task::has_cmd()` for recursive Batch traversal.
  - **sdk/tui/src/runtime.rs**: Add `hit_regions_align_with_rendered_buffer_rows` guard
    pinning `compute_hit_regions` geometry against rendered buffer positions.
  - **sdk/tui/tests/task_intent.rs** (new): 9 tests asserting `Task` side-effect intent.
  - **sdk/tui/tests/subscription.rs**: Expand from 3 to 7 timing tests.
  - **sdk/tui/tests/snapshots.rs** (new): 4 insta render snapshots (home, query, wizard).
  - **sdk/core/src/discovery.rs**: 6 inline unit tests (was zero).
  - **sdk/core/src/cascade.rs**: 5 edge-case tests (Platform layer, double-mode-set).
  - **sdk/core/tests/prop_naming.rs** (new): 6 proptest properties for naming + query.

- [#1127](https://github.com/adobe/spectrum-design-data/pull/1127) [`4d19ad3`](https://github.com/adobe/spectrum-design-data/commit/4d19ad3477e79382829ee70328a3ab9d0e2ec0ba) Thanks [@GarthDB](https://github.com/GarthDB)! - Route TUI palette dispatch through a `Command` enum and enforce
  COMMANDS <-> dispatch sync (closes #1096).
  - **sdk/tui/src/command.rs** (new): `Command` enum is the single source of truth for
    palette commands, with `ALL`, `canonical`, `aliases`, and `parse`.
  - **sdk/tui/src/update_command.rs**: dispatch matches on `Command::parse`; `describe`/
    `component` and `new`/`create` collapse into single arms via aliases.
  - **sdk/tui/src/update.rs**: Tab autocomplete derives from `Command::ALL`; removes the
    hand-maintained `KNOWN_COMMANDS` const in `app_views.rs`.
  - **sdk/tui/src/logo.rs** / **help.rs**: surface the previously orphaned `:name` command
    so COMMANDS, HELP_TEXT, and dispatch agree.
  - **sdk/tui/src/command.rs** (tests): bidirectional COMMANDS <-> `Command` checks plus
    alias coverage, closing the loop left open by `commands_present_in_help_text` (#1094).

## 0.1.1

### Patch Changes

- [#1107](https://github.com/adobe/spectrum-design-data/pull/1107) [`a113e86`](https://github.com/adobe/spectrum-design-data/commit/a113e860e6dc8fbaa1a079542f43e0bb68a779c7) Thanks [@GarthDB](https://github.com/GarthDB)! - Add tui-verify skill, generic rmux runner, and layout size-breakpoint tests.
  - **.claude/skills/tui-verify/SKILL.md**: new agent skill teaching the 3-tier
    verification strategy (in-process buffer assertions, live rmux+asciinema,
    visual asciinema+agg / Ghostty+screencapture).
  - **tools/demo/auto/verify-tui.sh**: generic ad-hoc TUI verification runner;
    sources `lib/rmux-drive.sh`, accepts a step file
    (send/type/wait/expect/refute directives), drives the real binary at 120×36.
  - **tools/demo/moon.yml**: add `demo:tui-verify` task (local, rmux on PATH).
  - **sdk/tui/tests/layout.rs**: committed layout breakpoint tests at 120×36,
    80×24, 80×33 (exact logo threshold), 80×32 (one below), and panic-safety
    cases. Documents that the logo threshold in terminal coordinates is 33 rows
    (content area = terminal_height - 2).
