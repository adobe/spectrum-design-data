# Spectrum Web Components platform manifest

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

* `exclude` lists name-key queries (`property`, `colorFamily`, `scaleIndex`,
  `anatomy`, ...) for the foundation token records SWC does not ship, plus a few
  `uuid` queries for records no name-key query separates from a shipped one.
* `extensions/tokens/swc-only.tokens.json` records the 43 names with no foundation
  counterpart (animation durations and easings, font-family stacks, light/dark
  suffixed opacity and checkerboard tokens, `font-size`).
* `extensions/relationships/swc-unshipped.json` removes the live relationship
  records SWC has no name for. Remove ops target a record by `uuid`, so this is a
  uuid list.
* No `overrides`: among the 237 shipped tokens with a single literal value in both
  places, none differ in value (only syntax, such as `rgb(0 0 0)` against
  `rgb(0, 0, 0)`). Aliased, light/dark and scale-dependent values are not compared.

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
