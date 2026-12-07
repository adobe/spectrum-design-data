<!-- Copyright 2026 Adobe. All rights reserved. -->

# iOS platform manifest

This is an incubating proof of concept, not a production iOS implementation
or an iOS-team adoption commitment. Monorepo maintainers steward the data until
an implementation team is ready to own it.

Author iOS manifest data in this directory. The Swift demo and historical
findings remain in the consumer-only
[`GarthDB/spectrum-ios-design-data`](https://github.com/GarthDB/spectrum-ios-design-data).
That repository pins the foundation and this manifest to an immutable monorepo
commit and builds the CLI from the same commit. It has no writable manifest or
extensions. Update its pins deliberately after verifying its Swift demo.

## Source and attribution

The manifest and six extension files are a snapshot of
[`GarthDB/spectrum-ios-design-data@8687fc911339c6eb3ce8abe74410d224b0ab4f82`](https://github.com/GarthDB/spectrum-ios-design-data/tree/8687fc911339c6eb3ce8abe74410d224b0ab4f82),
maintained by Garth Braithwaite. The source repository retains its Git history
and contributor attribution; this import does not merge unrelated histories.
The data retains its Apache-2.0 license under this repository's
[`LICENSE`](../../LICENSE). Copyright 2026 Adobe. All rights reserved.

The manifest and the tab-bar, button and switch extension files began as that snapshot; the shipped-set
rebuild below changed the token data (see [Shipped token set](#shipped-token-set)). The data retains its
original attribution. The manifest carries `platform` and `repository` identity fields and keeps the
`componentAliases`, formatting and naming exceptions of the snapshot.
Repository formatting may differ from the source.

The one-time `tools/ios-override-importer` produced the original token import.
It is not a supported writer for this directory: it reconstructs manifest
fields and does not preserve all identity metadata. Do not rerun it over this
manifest to maintain the data.

## Select and validate

From the monorepo:

```bash
design-data validate-manifest --platform ios
design-data query --platform ios --filter 'component=tab-bar-ios' --format json
design-data platform show ios
moon run root:validate-platforms
```

The root config has no default platform. Commands without platform selection
continue to use the foundation alone. For the authoring MCP, select this local
profile with `DESIGN_DATA_PLATFORM=ios` and point `DESIGN_DATA_CONFIG` at the
monorepo's `.design-data.toml`.

## Shipped token set

The manifest pins foundation `@adobe/spectrum-design-data@4.17.0` and encodes the tokens Spectrum iOS ships,
taken from the `designName:` metadata of `Sources/SpectrumTokens/GeneratedFiles/*.generated.swift` in
`spectrum-tokens-ios@352cd9d` (2,272 names, 170 of them deprecated in iOS). Each name maps to the foundation by
its `legacyKey`: 952 live names match token records, 394 match only a live relationship record, 550 match only a
deprecated relationship record, and 206 match neither. `formatting.casing` stays `camelCase`.

- `includeNames` points at `include-names.json`: the 968 foundation token legacy keys iOS ships. The manifest
  declares what iOS uses instead of excluding what it does not, so a token added to the foundation does not ship
  to iOS until iOS uses it. The list is the names in `usage.json` (the independent record of the generated Swift
  token names at a release tag) that are foundation token legacy keys, sorted. The other usage names have no
  foundation token record: they match relationship records only, or nothing, and are covered by the relationship
  removals and the extension records below. `includeNames` narrows foundation token records only: the records
  this platform adds itself (`extensions/tokens`, 1,377 of them) are never filtered by it.
- `exclude` keeps one entry, `colorScheme=wireframe`, which removes the 496 wireframe records. It is a mode-level
  query, not a name, so `includeNames` cannot express it: iOS ships only light and dark, and a declared name would
  otherwise pull in its wireframe variants (a legacy key covers every variant of a record). The 134 name-key and
  `uuid` excludes it replaces are gone; 2,984 records remain, as before.
- `extensions/relationships/ios-unshipped.json` removes the 88 live relationship records iOS has no name for.
- `extensions/tokens/ios-only.tokens.json` holds 194 of the 206 names with no foundation record: 79 colors (14
  alias a foundation color and follow the color scheme), 105 measurements, font sizes, a font family and weight,
  a multiplier, an opacity and a gradient stop. Every record carries its `$schema` token type except `semi-bold-font-weight` (`semiBold`; the font-weight
  schema has no semi-bold) and the stopgap font weights `button-*-font-weight` (`600`) and `switch-font-weight` (`400`). `slider-track-tick-background-color`
  and `switch-thumb-tint-color` are literals, because their foundation targets (`black`, `white`) are deprecated.
  The 121 Figma-only names (`ai-button-*`, `background-{browsing,editing,grouped}-*`, `fill-*`, `button-*`, `toast-*`, `list-*` and so on)
  come from Figma through `figma-tokens.json` in `spectrum-tokens-ios`, the 85 iOS-owned names from its `ios-tokens/*.json`. The other 12 (the
  `button-{sm,md,lg}-{h-gap,h-padding,v-padding,radius-capsule}` names) live in `button-ios-stopgap.tokens.json`,
  where the `button-ios` recipe binds them. Eleven `letter-spacing-*` names scale with dynamic type size on iOS;
  the record holds the `Large` (default) step.
- `overrides` (26): 7 `corner-radius-*` base records take iOS's own radius scale (`100` is `8px`, `1000` is
  `9999`; the other radius tokens alias these), 18 `font-size-*` mobile records take the values iOS ships (iOS
  font sizes are the desktop scale: `font-size-100` is `14px`), and `neutral-content-color-default` re-points at `gray-1000`
  (`icon-color-primary-default` aliases it, so it follows). The three teal overrides of the old manifest are gone:
  iOS now ships the foundation seafoam value.
- Existing recipes, `componentAliases`, and naming exceptions are kept. `validate --platform ios` raises no
  SPEC-079 on `button-ios` or `switch-ios`.
- Value check: every shipped token was resolved with `query --platform ios --format dtcg` (light and dark,
  mobile and desktop) and compared with the generated Swift values (literal, alias, light-dark and
  scale-dependent). None resolves to an empty value. Differences that remain: see Known limits.
  The values of names that match only a relationship record are **not value-checked** (dtcg output has no
  relationship records).

### Recipe-gap baseline

Foundation recipes that bind a token iOS does not ship cannot resolve here, so the recipe guard
(`.github/scripts/validate-platform-recipes.mjs`) lists 494 gaps in `.github/scripts/platform-recipe-gaps-baseline.json`.
The baseline only shrinks: a new gap fails the guard, and so does a listed gap that no longer reports.

### Known limits

- **Contrast data.** `extensions/tokens/imported.tokens.json` keeps its increased-contrast records. The resolver
  does not select by contrast yet, so with no `--contrast` argument a shipped color name that an imported record also names can resolve to the
  increased-contrast value instead of the regular one, and which names do so changes from run to run (two
  runs of the same query differed on 95 to 100 keys; 173 distinct names varied over six runs); with `--contrast regular` those names return nothing.
  Regenerating contrast data and an elevated color scheme (10 iOS-only colors) is a separate follow-up that waits
  on resolver support; this change adds neither. Sixty imported light and dark records for names that
  `ios-only.tokens.json` now generates were removed as duplicates. Three imported increased-contrast values
  (`seafoam-700` dark, `background-editing-layer-2-color` light, `neutral-extra-subdued-content-color-default`
  dark) differ from today's Swift.
- **Stopgap records.** 39 `button-ios` and `switch-ios` stopgap names are not shipped by iOS (`button-primary-*`,
  `button-lg-font-*`, `switch-*`), but the two recipes and the switch render golden bind them, so they stay.
- **Colors the engine cannot override.** Only 2 of the 9 Figma-mobile colors that differ from the foundation resolve to iOS's value:
  `neutral-content-color-default` is overridden and `icon-color-primary-default` follows it (pure black and white). The
  other 7 need scheme-aware overrides, which the engine cannot express yet. iOS ships transparent disabled colors (`disabled-{background,border,content}-color`),
  `drop-shadow-color` (dark), `drop-shadow-elevated-key-color`, `neutral-subdued-content-color-default` and
  `overlay-color` with different light and dark values from the foundation. An override changes one record, and
  these are scheme-less aliases, so no override can carry both schemes. These names resolve to the foundation
  value and are not overridden. The `slider-*-disabled-*` iOS-only colors alias the disabled colors and carry the
  same gap.
- **Representation only.** Font families (`adobeClean` against `Adobe Clean Spectrum VF`), font weights
  (`extraBold` against `extra-bold`), relative measurements (`2.0 dp`) and `letter-spacing` units differ in
  spelling only. Deprecated `field-width-*` tokens differ in value from the foundation and are not overridden.
- One deprecated iOS name carries a stray character: `button-trailing-list-⛔icon-only-h-padding`. No foundation
  record matches it and it has no extension record.
- Deprecated iOS names with no foundation record (28, for example `charteuse-*`) get no new extension record;
  the imported data already covers the `charteuse-*` colors.
- The applied record count is 2,984 today. The test derives it from the data (declared names, the wireframe
  exclude and the platform's own records), so a foundation PR that adds or removes a token record needs no test edit.
- A name iOS uses that the foundation renames or removes fails SPEC-133 until `include-names.json` is
  regenerated. A new iOS release is picked up by refreshing `usage.json` and then the names file.
- The wireframe exclude is the one query that stays: it removes every wireframe record, including ones added later.
- 11 shipped names have no applied manifest record (the 6 `button-*-icon-only-*` names, `h-gap`, `h-padding`,
  `v-padding`, `semantic-accent-default` and the stray-character name). They are an extension-record gap, not part
  of `includeNames`, and are tracked separately.
- `design-data platform eject` does not write `include-names.json` yet, so an ejected iOS manifest keeps the
  `includeNames` path but not the file (a CLI gap tracked separately).

A CLI released before `includeNames` ignores the field without an error and ships every foundation record. Use
design-data-cli 0.63.21 or later; older CLIs ignore `includeNames` and ship everything. The manifest has no
minimum-CLI field.

### Refreshing the names

`include-names.json` is derived from `usage.json`, never from the applied manifest:

```sh
node tools/platform-usage/usage-extract.mjs --only ios   # refresh usage.json (optional)
node tools/platform-usage/include-names.mjs --platform ios --cli path/to/design-data   # rewrite include-names.json
node tools/platform-usage/include-names.mjs --platform ios --check --cli path/to/design-data   # exit 2 when stale
```

Check it with `node --test .github/scripts/ios-manifest-tokens.test.mjs` (needs `moon run sdk:build`).

### Legacy aliases the platform still ships

iOS still ships these 550 live names, which match only deprecated relationship records. They have no extension
records here; they are listed so the platform can retire them:

`accordion-bottom-to-text-compact-extra-large`, `accordion-bottom-to-text-compact-large`, `accordion-bottom-to-text-compact-medium`, `accordion-bottom-to-text-compact-small`, `accordion-bottom-to-text-regular-extra-large`, `accordion-bottom-to-text-regular-large`, `accordion-bottom-to-text-regular-medium`, `accordion-bottom-to-text-regular-small`, `accordion-bottom-to-text-spacious-extra-large`, `accordion-bottom-to-text-spacious-large`, `accordion-bottom-to-text-spacious-medium`, `accordion-bottom-to-text-spacious-small`, `accordion-content-area-bottom-to-content`, `accordion-content-area-edge-to-content-extra-large`, `accordion-content-area-edge-to-content-large`, `accordion-content-area-edge-to-content-medium`, `accordion-content-area-edge-to-content-small`, `accordion-content-area-top-to-content`, `accordion-disclosure-indicator-to-text-extra-large`, `accordion-disclosure-indicator-to-text-large`, `accordion-disclosure-indicator-to-text-medium`, `accordion-disclosure-indicator-to-text-small`, `accordion-edge-to-text`, `accordion-focus-indicator-gap`, `accordion-item-to-divider`, `accordion-minimum-width`, `accordion-small-top-to-text-spacious`, `accordion-top-to-text-compact-extra-large`, `accordion-top-to-text-compact-large`, `accordion-top-to-text-compact-medium`, `accordion-top-to-text-compact-small`, `accordion-top-to-text-regular-extra-large`, `accordion-top-to-text-regular-large`, `accordion-top-to-text-regular-medium`, `accordion-top-to-text-regular-small`, `accordion-top-to-text-spacious-extra-large`, `accordion-top-to-text-spacious-large`, `accordion-top-to-text-spacious-medium`, `accordion-top-to-text-spacious-small`, `action-bar-bottom-to-content-area`, `action-bar-close-button-to-counter`, `action-bar-edge-to-content-area`, `action-bar-height`, `action-bar-label-to-action-group-area`, `action-bar-minimum-width`, `action-bar-top-to-content-area`, `action-bar-top-to-item-counter`, `action-button-edge-to-hold-icon-extra-large`, `action-button-edge-to-hold-icon-extra-small`, `action-button-edge-to-hold-icon-large`, `action-button-edge-to-hold-icon-medium`, `action-button-edge-to-hold-icon-small`, `alert-banner-bottom-to-text`, `alert-banner-minimum-height`, `alert-banner-top-to-alert-icon`, `alert-banner-top-to-text`, `alert-banner-top-to-workflow-icon`, `alert-banner-width`, `alert-dialog-maximum-width`, `avatar-group-size-100`, `avatar-group-size-200`, `avatar-group-size-300`, `avatar-group-size-400`, `avatar-group-size-50`, `avatar-group-size-500`, `avatar-group-size-75`, `avatar-size-100`, `avatar-size-1000`, `avatar-size-1100`, `avatar-size-1200`, `avatar-size-1300`, `avatar-size-1400`, `avatar-size-1500`, `avatar-size-200`, `avatar-size-300`, `avatar-size-400`, `avatar-size-50`, `avatar-size-500`, `avatar-size-600`, `avatar-size-700`, `avatar-size-75`, `avatar-size-800`, `avatar-size-900`, `avatar-to-avatar-100`, `avatar-to-avatar-200`, `avatar-to-avatar-300`, `avatar-to-avatar-400`, `avatar-to-avatar-50`, `avatar-to-avatar-500`, `avatar-to-avatar-75`, `bar-panel-spacing-extra-spacious`, `breadcrumbs-bottom-to-text-multiline`, `breadcrumbs-end-edge-to-text`, `breadcrumbs-separator-to-bottom-text-multiline`, `breadcrumbs-start-edge-to-text-large`, `breadcrumbs-start-edge-to-text-medium`, `breadcrumbs-start-edge-to-text-multiline`, `breadcrumbs-start-edge-to-truncated-menu`, `breadcrumbs-text-to-separator-large`, `breadcrumbs-text-to-separator-medium`, `breadcrumbs-text-to-separator-multiline`, `breadcrumbs-top-text-to-bottom-text`, `breadcrumbs-top-to-separator-icon-multiline`, `breadcrumbs-top-to-separator-large`, `breadcrumbs-top-to-separator-medium`, `breadcrumbs-top-to-separator-multiline`, `breadcrumbs-top-to-text-multiline`, `breadcrumbs-top-to-truncated-menu`, `breadcrumbs-truncated-menu-to-bottom-text`, `breadcrumbs-truncated-menu-to-separator`, `button-minimum-width-multiplier`, `card-minimum-width`, `card-preview-minimum-height`, `checkbox-control-size-extra-large`, `checkbox-control-size-large`, `checkbox-control-size-medium`, `checkbox-control-size-small`, `checkbox-top-to-control-extra-large`, `checkbox-top-to-control-large`, `checkbox-top-to-control-medium`, `checkbox-top-to-control-small`, `coach-indicator-collapsed-gap`, `coach-indicator-expanded-gap`, `coach-mark-edge-to-content`, `coach-mark-maximum-width`, `coach-mark-media-height`, `coach-mark-media-minimum-height`, `coach-mark-minimum-width`, `coach-mark-pagination-text-to-bottom-edge`, `coach-mark-width`, `color-loupe-height`, `color-loupe-width`, `color-slider-length`, `combo-box-minimum-width-multiplier`, `combo-box-visual-to-field-button`, `contextual-help-minimum-width`, `divider-horizontal-minimum-width`, `divider-thickness-large`, `divider-thickness-medium`, `divider-thickness-small`, `divider-vertical-minimum-height`, `drop-zone-border-dash-gap`, `drop-zone-border-dash-length`, `drop-zone-content-maximum-width`, `drop-zone-width`, `field-default-width-extra-large`, `field-default-width-large`, `field-default-width-medium`, `field-default-width-small`, `field-label-text-to-asterisk-extra-large`, `field-label-text-to-asterisk-large`, `field-label-text-to-asterisk-medium`, `field-label-text-to-asterisk-small`, `field-label-to-component`, `field-label-to-component-quiet-extra-large`, `field-label-to-component-quiet-large`, `field-label-to-component-quiet-medium`, `field-label-to-component-quiet-small`, `field-label-top-margin-extra-large`, `field-label-top-margin-large`, `field-label-top-margin-medium`, `field-label-top-margin-small`, `field-label-top-to-asterisk-extra-large`, `field-label-top-to-asterisk-large`, `field-label-top-to-asterisk-medium`, `field-label-top-to-asterisk-small`, `field-text-to-alert-icon-extra-large`, `field-text-to-alert-icon-large`, `field-text-to-alert-icon-medium`, `field-text-to-alert-icon-small`, `field-text-to-validation-icon-extra-large`, `field-text-to-validation-icon-large`, `field-text-to-validation-icon-medium`, `field-text-to-validation-icon-small`, `help-text-to-component`, `help-text-top-to-workflow-icon-extra-large`, `help-text-top-to-workflow-icon-large`, `help-text-top-to-workflow-icon-medium`, `help-text-top-to-workflow-icon-small`, `illustrated-message-horizontal-maximum-width`, `in-field-button-edge-to-disclosure-icon-stacked-extra-large`, `in-field-button-edge-to-disclosure-icon-stacked-large`, `in-field-button-edge-to-disclosure-icon-stacked-medium`, `in-field-button-edge-to-disclosure-icon-stacked-small`, `in-field-button-edge-to-fill-extra-large`, `in-field-button-edge-to-fill-large`, `in-field-button-edge-to-fill-medium`, `in-field-button-edge-to-fill-small`, `in-field-button-inner-edge-to-disclosure-icon-stacked-extra-large`, `in-field-button-inner-edge-to-disclosure-icon-stacked-large`, `in-field-button-inner-edge-to-disclosure-icon-stacked-medium`, `in-field-button-inner-edge-to-disclosure-icon-stacked-small`, `in-field-button-outer-edge-to-disclosure-icon-stacked-extra-large`, `in-field-button-outer-edge-to-disclosure-icon-stacked-large`, `in-field-button-outer-edge-to-disclosure-icon-stacked-medium`, `in-field-button-outer-edge-to-disclosure-icon-stacked-small`, `in-field-button-stacked-inner-edge-to-fill`, `in-field-progress-circle-edge-to-fill`, `in-field-progress-circle-size-100`, `in-field-progress-circle-size-200`, `in-field-progress-circle-size-300`, `in-field-progress-circle-size-75`, `in-field-stepper-to-end-extra-large`, `in-field-stepper-to-end-large`, `in-field-stepper-to-end-medium`, `in-field-stepper-to-end-small`, `in-line-alert-minimum-width`, `menu-item-edge-to-content-not-selected-extra-large`, `menu-item-edge-to-content-not-selected-large`, `menu-item-edge-to-content-not-selected-medium`, `menu-item-edge-to-content-not-selected-small`, `menu-item-label-to-description-extra-large`, `menu-item-label-to-description-large`, `menu-item-label-to-description-medium`, `menu-item-label-to-description-small`, `menu-item-top-to-disclosure-icon-extra-large`, `menu-item-top-to-disclosure-icon-large`, `menu-item-top-to-disclosure-icon-medium`, `menu-item-top-to-disclosure-icon-small`, `menu-item-top-to-selected-icon-extra-large`, `menu-item-top-to-selected-icon-large`, `menu-item-top-to-selected-icon-medium`, `menu-item-top-to-selected-icon-small`, `menu-item-top-to-thumbnail-extra-large`, `menu-item-top-to-thumbnail-large`, `menu-item-top-to-thumbnail-medium`, `menu-item-top-to-thumbnail-small`, `menu-section-header-to-description-extra-large`, `menu-section-header-to-description-large`, `menu-section-header-to-description-medium`, `menu-section-header-to-description-small`, `meter-minimum-width`, `meter-thickness-extra-large`, `meter-thickness-large`, `meter-thickness-medium`, `meter-thickness-small`, `meter-width`, `number-field-minimum-width-multiplier`, `number-field-visual-to-in-field-stepper-extra-large`, `number-field-visual-to-in-field-stepper-large`, `number-field-visual-to-in-field-stepper-medium`, `number-field-visual-to-in-field-stepper-small`, `number-field-with-stepper-minimum-width-extra-large`, `number-field-with-stepper-minimum-width-large`, `number-field-with-stepper-minimum-width-medium`, `number-field-with-stepper-minimum-width-small`, `picker-end-edge-to-disclosure-icon-quiet`, `picker-minimum-width-multiplier`, `picker-visual-to-disclosure-icon-extra-large`, `picker-visual-to-disclosure-icon-large`, `picker-visual-to-disclosure-icon-medium`, `picker-visual-to-disclosure-icon-small`, `popover-edge-to-content-area`, `progress-bar-minimum-width`, `progress-bar-thickness-extra-large`, `progress-bar-thickness-large`, `progress-bar-thickness-medium`, `progress-bar-thickness-small`, `progress-circle-size-large`, `progress-circle-size-medium`, `progress-circle-size-small`, `radio-button-control-size-extra-large`, `radio-button-control-size-large`, `radio-button-control-size-medium`, `radio-button-control-size-small`, `radio-button-top-to-control-extra-large`, `radio-button-top-to-control-large`, `radio-button-top-to-control-medium`, `radio-button-top-to-control-small`, `rating-bottom-to-content-area-medium`, `rating-bottom-to-content-area-small`, `rating-edge-to-content-area-medium`, `rating-edge-to-content-area-small`, `rating-height-medium`, `rating-height-small`, `rating-indicator-to-icon`, `rating-indicator-width`, `rating-top-to-content-area-medium`, `rating-top-to-content-area-small`, `search-field-minimum-width-multiplier`, `segmented-control-item-height`, `select-box-edge-to-checkbox`, `select-box-horizontal-end-to-content`, `select-box-horizontal-illustration-to-label`, `select-box-horizontal-label-to-description`, `select-box-horizontal-minimum-height`, `select-box-horizontal-start-to-content`, `select-box-horizontal-top-to-content`, `select-box-horizontal-width`, `select-box-top-to-checkbox`, `select-box-vertical-edge-to-content`, `select-box-vertical-height`, `select-box-vertical-illustration-to-label`, `side-navigation-bottom-to-text`, `side-navigation-header-to-item`, `side-navigation-item-to-header`, `side-navigation-item-to-item`, `side-navigation-maximum-width`, `side-navigation-minimum-width`, `side-navigation-second-level-edge-to-text`, `side-navigation-third-level-edge-to-text`, `side-navigation-width`, `side-navigation-with-icon-second-level-edge-to-text`, `side-navigation-with-icon-third-level-edge-to-text`, `slider-bottom-to-handle-extra-large`, `slider-bottom-to-handle-large`, `slider-bottom-to-handle-medium`, `slider-bottom-to-handle-small`, `slider-control-height-extra-large`, `slider-control-height-large`, `slider-control-height-medium`, `slider-control-height-small`, `slider-control-to-field-label-editable-extra-large`, `slider-control-to-field-label-editable-large`, `slider-control-to-field-label-editable-medium`, `slider-control-to-field-label-editable-small`, `slider-control-to-field-label-extra-large`, `slider-control-to-field-label-large`, `slider-control-to-field-label-medium`, `slider-control-to-field-label-side-extra-large`, `slider-control-to-field-label-side-large`, `slider-control-to-field-label-side-medium`, `slider-control-to-field-label-side-small`, `slider-control-to-field-label-small`, `slider-control-to-text-field-extra-large`, `slider-control-to-text-field-large`, `slider-control-to-text-field-medium`, `slider-control-to-text-field-small`, `slider-handle-border-width-down-extra-large`, `slider-handle-border-width-down-large`, `slider-handle-border-width-down-medium`, `slider-handle-border-width-down-small`, `slider-handle-extra-large`, `slider-handle-height-precision-extra-large`, `slider-handle-height-precision-large`, `slider-handle-height-precision-medium`, `slider-handle-height-precision-small`, `slider-handle-large`, `slider-handle-medium`, `slider-handle-precision-width`, `slider-handle-size-extra-large`, `slider-handle-size-large`, `slider-handle-size-medium`, `slider-handle-size-small`, `slider-handle-small`, `standard-dialog-maximum-width-large`, `standard-dialog-maximum-width-medium`, `standard-dialog-maximum-width-small`, `standard-panel-edge-to-close-button-compact`, `standard-panel-edge-to-close-button-regular`, `standard-panel-edge-to-close-button-spacious`, `standard-panel-maximum-width`, `standard-panel-minimum-width`, `standard-panel-top-to-close-button-compact`, `standard-panel-top-to-close-button-regular`, `standard-panel-top-to-close-button-spacious`, `standard-panel-width`, `status-light-dot-size-extra-large`, `status-light-dot-size-large`, `status-light-dot-size-medium`, `status-light-dot-size-small`, `status-light-text-to-visual-100`, `status-light-text-to-visual-200`, `status-light-text-to-visual-300`, `status-light-text-to-visual-75`, `status-light-top-to-dot-extra-large`, `status-light-top-to-dot-large`, `status-light-top-to-dot-medium`, `status-light-top-to-dot-small`, `swatch-group-spacing-spacious`, `swatch-rectangle-width-multiplier`, `swatch-size-extra-small`, `swatch-size-large`, `swatch-size-medium`, `swatch-size-small`, `switch-control-height-extra-large`, `switch-control-height-large`, `switch-control-height-medium`, `switch-control-height-small`, `switch-top-to-control-extra-large`, `switch-top-to-control-large`, `switch-top-to-control-medium`, `switch-top-to-control-small`, `tab-item-bottom-to-text-compact-extra-large`, `tab-item-bottom-to-text-compact-large`, `tab-item-bottom-to-text-compact-medium`, `tab-item-bottom-to-text-compact-small`, `tab-item-bottom-to-text-extra-large`, `tab-item-bottom-to-text-large`, `tab-item-bottom-to-text-medium`, `tab-item-bottom-to-text-small`, `tab-item-focus-indicator-gap-extra-large`, `tab-item-focus-indicator-gap-large`, `tab-item-focus-indicator-gap-medium`, `tab-item-focus-indicator-gap-small`, `tab-item-height-extra-large`, `tab-item-height-large`, `tab-item-height-medium`, `tab-item-height-small`, `tab-item-start-to-edge-extra-large`, `tab-item-start-to-edge-large`, `tab-item-start-to-edge-medium`, `tab-item-start-to-edge-quiet`, `tab-item-start-to-edge-small`, `tab-item-to-tab-item-horizontal-extra-large`, `tab-item-to-tab-item-horizontal-large`, `tab-item-to-tab-item-horizontal-medium`, `tab-item-to-tab-item-horizontal-small`, `tab-item-to-tab-item-vertical-extra-large`, `tab-item-to-tab-item-vertical-large`, `tab-item-to-tab-item-vertical-medium`, `tab-item-to-tab-item-vertical-small`, `tab-item-top-to-text-compact-extra-large`, `tab-item-top-to-text-compact-large`, `tab-item-top-to-text-compact-medium`, `tab-item-top-to-text-compact-small`, `tab-item-top-to-text-extra-large`, `tab-item-top-to-text-large`, `tab-item-top-to-text-medium`, `tab-item-top-to-text-small`, `tab-item-top-to-workflow-icon-compact-extra-large`, `tab-item-top-to-workflow-icon-compact-large`, `tab-item-top-to-workflow-icon-compact-medium`, `tab-item-top-to-workflow-icon-compact-small`, `tab-item-top-to-workflow-icon-extra-large`, `tab-item-top-to-workflow-icon-large`, `tab-item-top-to-workflow-icon-medium`, `tab-item-top-to-workflow-icon-small`, `table-checkbox-to-text`, `table-column-header-row-bottom-to-text-extra-large`, `table-column-header-row-bottom-to-text-large`, `table-column-header-row-bottom-to-text-medium`, `table-column-header-row-bottom-to-text-small`, `table-column-header-row-top-to-text-extra-large`, `table-column-header-row-top-to-text-large`, `table-column-header-row-top-to-text-medium`, `table-column-header-row-top-to-text-small`, `table-edge-to-content`, `table-header-row-checkbox-to-top-extra-large`, `table-header-row-checkbox-to-top-large`, `table-header-row-checkbox-to-top-medium`, `table-header-row-checkbox-to-top-small`, `table-row-bottom-to-text-extra-large`, `table-row-bottom-to-text-extra-large-compact`, `table-row-bottom-to-text-extra-large-spacious`, `table-row-bottom-to-text-large`, `table-row-bottom-to-text-large-compact`, `table-row-bottom-to-text-large-spacious`, `table-row-bottom-to-text-medium`, `table-row-bottom-to-text-medium-compact`, `table-row-bottom-to-text-medium-spacious`, `table-row-bottom-to-text-small`, `table-row-bottom-to-text-small-compact`, `table-row-bottom-to-text-small-spacious`, `table-row-checkbox-to-top-extra-large`, `table-row-checkbox-to-top-extra-large-compact`, `table-row-checkbox-to-top-extra-large-spacious`, `table-row-checkbox-to-top-large`, `table-row-checkbox-to-top-large-compact`, `table-row-checkbox-to-top-large-spacious`, `table-row-checkbox-to-top-medium`, `table-row-checkbox-to-top-medium-compact`, `table-row-checkbox-to-top-medium-spacious`, `table-row-checkbox-to-top-small`, `table-row-checkbox-to-top-small-compact`, `table-row-checkbox-to-top-small-spacious`, `table-row-height-extra-large`, `table-row-height-large`, `table-row-height-medium`, `table-row-height-small`, `table-row-top-to-text-extra-large`, `table-row-top-to-text-extra-large-compact`, `table-row-top-to-text-extra-large-spacious`, `table-row-top-to-text-large`, `table-row-top-to-text-large-compact`, `table-row-top-to-text-large-spacious`, `table-row-top-to-text-medium`, `table-row-top-to-text-medium-compact`, `table-row-top-to-text-medium-spacious`, `table-row-top-to-text-small`, `table-row-top-to-text-small-compact`, `table-row-top-to-text-small-spacious`, `table-section-header-row-height-extra-large`, `table-section-header-row-height-large`, `table-section-header-row-height-medium`, `table-section-header-row-height-small`, `table-thumbnail-to-top-minimum-extra-large`, `table-thumbnail-to-top-minimum-extra-large-compact`, `table-thumbnail-to-top-minimum-extra-large-spacious`, `table-thumbnail-to-top-minimum-large`, `table-thumbnail-to-top-minimum-large-compact`, `table-thumbnail-to-top-minimum-large-spacious`, `table-thumbnail-to-top-minimum-medium`, `table-thumbnail-to-top-minimum-medium-compact`, `table-thumbnail-to-top-minimum-medium-spacious`, `table-thumbnail-to-top-minimum-small`, `table-thumbnail-to-top-minimum-small-compact`, `table-thumbnail-to-top-minimum-small-spacious`, `tag-edge-to-clear-icon-large`, `tag-edge-to-clear-icon-medium`, `tag-edge-to-clear-icon-small`, `tag-label-to-clear-icon-large`, `tag-label-to-clear-icon-medium`, `tag-label-to-clear-icon-small`, `tag-top-to-avatar-large`, `tag-top-to-avatar-medium`, `tag-top-to-avatar-small`, `tag-top-to-cross-icon-large`, `tag-top-to-cross-icon-medium`, `tag-top-to-cross-icon-small`, `takeover-dialog-height`, `takeover-dialog-width`, `text-area-minimum-height`, `text-area-minimum-width`, `text-field-minimum-width-multiplier`, `thumbnail-size-100`, `thumbnail-size-1000`, `thumbnail-size-200`, `thumbnail-size-300`, `thumbnail-size-400`, `thumbnail-size-50`, `thumbnail-size-500`, `thumbnail-size-600`, `thumbnail-size-700`, `thumbnail-size-75`, `thumbnail-size-800`, `thumbnail-size-900`, `toast-bottom-to-text`, `toast-height`, `toast-maximum-width`, `toast-top-to-text`, `toast-top-to-workflow-icon`, `tooltip-maximum-width`, `tray-top-to-content-area`, `tree-view-bottom-to-label`, `tree-view-edge-to-checkbox`, `tree-view-end-edge-to-action-area`, `tree-view-header-to-item`, `tree-view-item-to-header`, `tree-view-item-to-item`, `tree-view-item-to-item-detached`, `tree-view-label-to-action-area`, `tree-view-level-increment`, `tree-view-minimum-height`, `tree-view-minimum-top-to-context-area`, `tree-view-minimum-width`, `tree-view-top-to-action-button`, `tree-view-top-to-checkbox`, `tree-view-top-to-disclosure-indicator`, `tree-view-top-to-label`.

## Foundation compatibility and handoff

The original snapshot targeted `@adobe/spectrum-tokens@15.4.0`. That release's
manifest schema rejects the added `platform` and `repository` fields, so the
manifest targets foundation `4.17.0` and both data sources pin a compatible
monorepo commit instead of that release.

The `high` to `increased` crosswalk targets the `contrast` mode set. Consumers
need a CLI with mode-set terminology crosswalk support; registry-only
validation rejects it. Build the demo's CLI from its pinned monorepo commit
until a published CLI includes that support.

`foundationVersion` is compatibility metadata, not source selection. Local
commands use this checkout's foundation. Verify remote consumption in the
demo repository when changing its source pin; local validation alone does
not prove compatibility.

When an iOS implementation team accepts ownership, use the
[migration runbook](../../docs/MIGRATION.md) to move the manifest to its
repository and update the named profile. Keep one writable data source.
