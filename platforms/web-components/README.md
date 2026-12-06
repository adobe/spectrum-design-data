# Spectrum Web Components platform manifest

Owner: to be assigned by the platform team.

This manifest is being incubated here on behalf of the [Spectrum Web Components
(SWC)](https://github.com/adobe/spectrum-web-components) team, following the
model described in [`platforms/README.md`](../README.md). It is not yet owned
or reviewed by that team — it exists so the flexible platform-manifest
machinery in this monorepo can be built and dogfooded against a real,
sourced naming convention before SWC (or a separate `*-design-data` repo)
takes it over.

## Target and pin

This manifest targets the second-generation SWC package (`gen2/packages/swc`),
which emits every token as `--swc-<kebab-case-token-name>`. The first-generation
`--spectrum-` set is out of scope. The manifest pins foundation
`@adobe/spectrum-design-data@4.17.0`.

## Why `formatting.prefix`

The token name itself is **not** renamed or reordered; only a literal `--swc-`
prefix wraps it at the CSS custom-property emission layer, so the manifest uses
the schema's `formatting.prefix` field rather than
`casing`/`delimiter`/`conceptOrder` overrides.

## Shipped token set

The manifest encodes the tokens SWC gen2 ships, taken from
`gen2/packages/swc/stylesheets/tokens.css` (1,771 names) at
`spectrum-web-components@43dffef4f47159dbea0954cdbcfc70e5889633df`. Each name maps
to the foundation by its `legacyKey`: 1,029 match token records, 478 match only a
live relationship record, 221 match only a deprecated relationship record, and 43
match neither.

* `includeNames` points at `include-names.json`: the foundation token legacy keys SWC ships (1,029).
  The manifest declares what SWC uses instead of excluding what it does not, so a token added to the
  foundation does not ship to SWC until SWC uses it. The list is the names in `usage.json` (the
  independent record of `tokens.css` and the `token()` and `var()` references at a release tag) that are
  foundation token legacy keys, sorted. The other 742 usage names have no foundation token: the 43 in
  `extensions/tokens` and the component-level names that belong to implementations. The manifest has no
  `exclude`: no entry was a mode-level query, and `colorScheme=wireframe` records stay in the applied set
  as before (a legacy key covers all of its variants).
* `extensions/tokens/swc-only.tokens.json` records the 43 names with no foundation
  counterpart (animation durations and easings, font-family stacks, light/dark
  suffixed opacity and checkerboard tokens, `font-size`).
* `extensions/relationships/swc-unshipped.json` removes the live relationship
  records SWC has no name for. Remove ops target a record by `uuid`, so this is a
  uuid list.
* `overrides` (16): 15 shipped tokens that alias a foundation token the manifest excludes
  (`overlay-color`, `static-{black,white}-{focus-indicator,text,track,track-indicator}-color`,
  `disabled-static-{black,white}-{background,border,content}-color`) are re-pointed with `$ref` at the
  `transparent-static-*` tokens SWC aliases them to. Without this they resolved to nothing. One more
  (`component-size-width-ratio-down`) takes SWC's literal `0.33` for the foundation's `0.3333`.
* Value check: every shipped token was resolved with `query --platform web-components --format dtcg`
  (light and dark, desktop and mobile) and compared with `tokens.css`: 333 literal, 22 alias, 654
  light-dark and 63 scale-dependent names, 4 combinations each. None resolves to an empty value. The
  remaining differences are representation only: 4 composite `drop-shadow-*` values (SWC writes colors as
  variables, not compared field by field), `50%` against `0.5` for the two full corner radii, percent
  against fraction for the genai and premium gradient stops (`33%` and `67%` against `0.3333` and `0.6666`),
  and font weights as words against numbers.

### Recipe-gap baseline

Foundation recipes that bind a token this platform does not ship cannot resolve here, so the recipe guard
(`.github/scripts/validate-platform-recipes.mjs`) lists those gaps in
`.github/scripts/platform-recipe-gaps-baseline.json`. The baseline only ever shrinks: a new gap fails the
guard, and so does a listed gap that no longer reports (remove it; `--print-baseline` regenerates the list).

### Known limits

* Aliases and relationships that point at a token the platform excluded are not re-pointed by the engine:
  they resolve to nothing. This manifest fixes the 15 cases above by hand. A future foundation token that
  aliases an excluded token needs the same treatment; the test fails on any shipped token with no value.
* 25 of the 44 records in `extensions/tokens/swc-only.tokens.json` carry a `$schema` token type (opacity,
  font-family, font-style, font-size, alias), so DTCG output has a `$type` for them. The 19 animation
  records (14 durations, 5 easings) carry none: `token-types/` has no duration or easing type, so DTCG
  output has no `$type` for them until one is added. `font-style` has no DTCG type either.
* The 2,125 records include the `colorScheme=wireframe` records (495), kept on purpose: they are part of the
  platform's web-level data and are to be excluded only in legacy-format outputs.
* A name SWC uses that the foundation renames or removes fails SPEC-133 until `include-names.json` is
  regenerated. A new SWC release is picked up by refreshing `usage.json` and then the names file.
* Relationships are not declared by name here: the 6 removals stay in `extensions/relationships/swc-unshipped.json`.

A CLI released before `includeNames` (design-data-cli 0.63.20 and older) ignores the field without an error and ships
every record. Use a CLI that supports `includeNames` (0.63.21 or later once released); the manifest has no
minimum-CLI field.

### Refreshing the names

`include-names.json` is derived from `usage.json`, never from the applied manifest:

```sh
node tools/platform-usage/usage-extract.mjs --only web-components   # refresh usage.json (optional)
node tools/platform-usage/include-names.mjs --cli path/to/design-data   # rewrite include-names.json
node tools/platform-usage/include-names.mjs --check --cli path/to/design-data   # exit 2 when stale
```

Check it with `node --test .github/scripts/swc-manifest-tokens.test.mjs`
(needs `moon run sdk:build`).

### Legacy aliases the platform still ships

SWC gen2 still ships these 221 names, which match only deprecated relationship
records. They have no extension records here; they are listed so the platform can
retire them:

`accordion-minimum-width`, `action-bar-height`, `action-bar-minimum-width`, `alert-banner-minimum-height`, `alert-banner-width`, `alert-dialog-maximum-width`, `avatar-group-size-100`, `avatar-group-size-200`, `avatar-group-size-300`, `avatar-group-size-400`, `avatar-group-size-50`, `avatar-group-size-500`, `avatar-group-size-75`, `avatar-size-100`, `avatar-size-1000`, `avatar-size-1100`, `avatar-size-1200`, `avatar-size-1300`, `avatar-size-1400`, `avatar-size-1500`, `avatar-size-200`, `avatar-size-300`, `avatar-size-400`, `avatar-size-50`, `avatar-size-500`, `avatar-size-600`, `avatar-size-700`, `avatar-size-75`, `avatar-size-800`, `avatar-size-900`, `button-minimum-width-multiplier`, `card-default-width-extra-large`, `card-default-width-extra-small`, `card-default-width-large`, `card-default-width-medium`, `card-default-width-small`, `card-maximum-width-extra-large`, `card-maximum-width-extra-small`, `card-maximum-width-large`, `card-maximum-width-medium`, `card-maximum-width-small`, `card-minimum-height-extra-large`, `card-minimum-height-extra-small`, `card-minimum-height-large`, `card-minimum-height-medium`, `card-minimum-height-small`, `card-minimum-width-default`, `card-minimum-width-extra-large`, `card-minimum-width-extra-small`, `card-minimum-width-medium`, `card-minimum-width-small`, `card-preview-minimum-height`, `checkbox-control-size-extra-large`, `checkbox-control-size-large`, `checkbox-control-size-medium`, `checkbox-control-size-small`, `coach-mark-maximum-width`, `coach-mark-media-height`, `coach-mark-media-minimum-height`, `coach-mark-minimum-width`, `coach-mark-width`, `collection-card-minimum-height-extra-large`, `collection-card-minimum-height-extra-small`, `collection-card-minimum-height-hero-extra-large`, `collection-card-minimum-height-hero-extra-small`, `collection-card-minimum-height-hero-large`, `collection-card-minimum-height-hero-medium`, `collection-card-minimum-height-hero-small`, `collection-card-minimum-height-large`, `collection-card-minimum-height-medium`, `collection-card-minimum-height-small`, `color-loupe-height`, `color-loupe-width`, `color-slider-length`, `combo-box-minimum-width-multiplier`, `contextual-help-minimum-width`, `divider-horizontal-minimum-width`, `divider-thickness-large`, `divider-thickness-medium`, `divider-thickness-small`, `divider-vertical-minimum-height`, `drop-zone-width`, `field-default-width-extra-large`, `field-default-width-large`, `field-default-width-medium`, `field-default-width-small`, `illustrated-message-horizontal-maximum-width`, `in-field-progress-circle-size-100`, `in-field-progress-circle-size-200`, `in-field-progress-circle-size-300`, `in-field-progress-circle-size-75`, `in-line-alert-minimum-width`, `list-view-minimum-height`, `list-view-minimum-width`, `meter-minimum-width`, `meter-thickness-extra-large`, `meter-thickness-large`, `meter-thickness-medium`, `meter-thickness-small`, `meter-width`, `number-field-minimum-width-multiplier`, `number-field-with-stepper-minimum-width-extra-large`, `number-field-with-stepper-minimum-width-large`, `number-field-with-stepper-minimum-width-medium`, `number-field-with-stepper-minimum-width-small`, `picker-minimum-width-multiplier`, `progress-bar-minimum-width`, `progress-bar-thickness-extra-large`, `progress-bar-thickness-large`, `progress-bar-thickness-medium`, `progress-bar-thickness-small`, `progress-circle-size-large`, `progress-circle-size-medium`, `progress-circle-size-small`, `radio-button-control-size-extra-large`, `radio-button-control-size-large`, `radio-button-control-size-medium`, `radio-button-control-size-small`, `rating-height-medium`, `rating-height-small`, `search-field-minimum-width-multiplier`, `segmented-control-item-height`, `segmented-control-item-maximum-width`, `select-box-horizontal-minimum-height`, `select-box-horizontal-minimum-width`, `select-box-horizontal-width`, `select-box-vertical-height`, `side-navigation-indicator-height`, `side-navigation-indicator-thickness`, `side-navigation-minimum-width`, `side-navigation-width`, `slider-handle-extra-large`, `slider-handle-height-precision-extra-large`, `slider-handle-height-precision-large`, `slider-handle-height-precision-medium`, `slider-handle-height-precision-small`, `slider-handle-large`, `slider-handle-medium`, `slider-handle-precision-width`, `slider-handle-small`, `standard-dialog-maximum-width-large`, `standard-dialog-maximum-width-medium`, `standard-dialog-maximum-width-small`, `standard-panel-maximum-width`, `standard-panel-minimum-width`, `standard-panel-width`, `status-light-dot-size-extra-large`, `status-light-dot-size-large`, `status-light-dot-size-medium`, `status-light-dot-size-small`, `steplist-step-default-height-extra-large`, `steplist-step-default-height-large`, `steplist-step-default-height-medium`, `steplist-step-default-height-small`, `steplist-step-default-width-extra-large`, `steplist-step-default-width-large`, `steplist-step-default-width-medium`, `steplist-step-default-width-small`, `steplist-step-to-track-size-extra-large`, `steplist-step-to-track-size-large`, `steplist-step-to-track-size-medium`, `steplist-step-to-track-size-small`, `steplist-track-thickness-medium`, `swatch-rectangle-width-multiplier`, `swatch-size-extra-small`, `swatch-size-large`, `swatch-size-medium`, `swatch-size-small`, `switch-control-height-extra-large`, `switch-control-height-large`, `switch-control-height-medium`, `switch-control-height-small`, `tab-item-height-extra-large`, `tab-item-height-large`, `tab-item-height-medium`, `tab-item-height-small`, `table-row-height-extra-large`, `table-row-height-large`, `table-row-height-medium`, `table-row-height-small`, `table-section-header-row-height-extra-large`, `table-section-header-row-height-large`, `table-section-header-row-height-medium`, `table-section-header-row-height-small`, `tag-field-default-width-large`, `tag-field-default-width-medium`, `tag-field-default-width-small`, `tag-field-minimum-height-large`, `tag-field-minimum-height-medium`, `tag-field-minimum-height-small`, `tag-field-minimum-width`, `takeover-dialog-height`, `takeover-dialog-width`, `text-area-minimum-height`, `text-area-minimum-width`, `text-field-minimum-width-multiplier`, `thumbnail-size-100`, `thumbnail-size-1000`, `thumbnail-size-200`, `thumbnail-size-300`, `thumbnail-size-400`, `thumbnail-size-50`, `thumbnail-size-500`, `thumbnail-size-600`, `thumbnail-size-700`, `thumbnail-size-75`, `thumbnail-size-800`, `thumbnail-size-900`, `toast-height`, `toast-maximum-width`, `tooltip-maximum-width`, `tree-view-minimum-height`, `tree-view-minimum-width`, `user-card-minimum-height-extra-large`, `user-card-minimum-height-large`, `user-card-minimum-height-medium`, `user-card-minimum-height-small`, `user-card-minimum-height-title-below-extra-large`, `user-card-minimum-height-title-below-large`, `user-card-minimum-height-title-below-medium`, `user-card-minimum-height-title-below-small`.

`formatting.casing`, `.delimiter`, and `.conceptOrder` are intentionally left
at their kebab-case defaults, since SWC does not reorder or recase concepts —
only wraps the existing name.

## Extensions

`extensions/platform-extensions/web-components-states.json` holds SWC-specific
terminology for interaction states (`hover`, `focus`, `disabled`,
`keyboard-focus`), migrated out of the shared foundation registry
(`packages/design-data/registry/platform-extensions/`) — the exact parallel of
the completed iOS `ios-states.json` migration. It's reachable through the
Foundation→Platform cascade whenever `web-components` is the selected
platform (`design-data validate-manifest --platform web-components`, etc.).

`extensions/implementations/` holds one fragment per component mapping it to
its `@adobe/spectrum-wc` gen2 package and
`components/<name>` subpath export. The fragments are **staged by the design-data team, not
authored by the SWC team**: they were generated from a local source checkout by
`tools/s2-implementation-metadata/verify.mjs --emit-platform web-components`, which only
accepts exact export matches. Regenerate rather than hand-edit until the team
takes ownership (see `packages/design-data-spec/spec/manifest.md#extensionsimplementations`).

## Ejection

When SWC is ready to own this manifest directly (in their main repo or a
dedicated `*-design-data` repo), `platforms/web-components/` is designed to
be extracted wholesale — see the ejection contract in
[`platforms/README.md`](../README.md).
