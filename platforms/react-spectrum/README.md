# React Spectrum platform manifest (incubating)

**Status:** Incubating in this monorepo — React Spectrum does not yet own this
manifest. See `platforms/README.md` for the incubation model and ejection
contract.

## What this is

React Spectrum (specifically Spectrum 2 / S2) reads the legacy `@adobe/spectrum-tokens@14.15.0` JSON
(`dist/json/variables.json`) by name inside its `style()` build macro and inlines the values at build time
(`packages/@react-spectrum/s2/style/tokens.ts`). There are no CSS variables and no renamed tokens, so the
manifest changes no names (no `formatting` block): it records which foundation tokens S2 ships. It pins
foundation `@adobe/spectrum-design-data@4.17.0`.

## Shipped token set

The shipped set is the token names S2's source references, closed over aliases: **587 names**. The package S2
imports holds 2,469 names; only the ones the macro can emit are encoded.

How the set is derived, at `adobe/react-spectrum@944367b88`:

- Literal names: the first string argument of `getToken`, `colorToken`, `weirdColorToken`, `fontSizeToken`,
  `shadowToken` and `rawColorToken` in `packages/@react-spectrum/s2/style/*.ts` (173 names).
- Scales: `colorScale('<prefix>')` and `simpleColorScale('<prefix>')` in `style/spectrum-theme.ts` (26 prefixes:
  19 color families, `accent-color`, `informative-color`, `negative-color`, `notice-color`, `positive-color`,
  `transparent-white`, `transparent-black`) take every `<prefix>-<number>` token (567 names with the literals).
- Alias closure: every `{name}` a referenced token points at, repeated until nothing new appears (587 names).
  The `indexes` table in `tokens.ts` is a lookup of font sizes by name, not a token reference, so it adds none.
- Not counted: `@react-spectrum/ai` and the docs site, which are separate packages.

Each name maps to the foundation by its `legacyKey`: 539 match token records, 47 match live relationship records
(body, code, detail, title and heading typography) and 1 matches only a deprecated relationship record.

- `includeNames` points at `include-names.json`: the 539 foundation token legacy keys S2 ships. The manifest
  declares what S2 uses instead of excluding what it does not, so a token added to the foundation does not ship
  to S2 until S2 uses it. The list is the names in `usage.json` (the independent record of the style macro
  references at a release tag) that are foundation token legacy keys, sorted. The other usage names have no
  foundation token record: the 47 relationship-only names (typography) and 1 deprecated one are not token
  legacy keys. The manifest has no `exclude`: every former entry was a name-key or `uuid` query, none was a
  mode-level query, so nothing is kept. 1,319 records remain, as before (a legacy key covers all of its variants).
- `extensions/relationships/rsp-unshipped.json` removes the 511 live relationship records S2 has no name for.
  Remove ops target a record by `uuid`, so this is a uuid list.
- No `overrides` are needed: the alias closure keeps every alias target, and no shipped token resolves to
  nothing. There are no platform-only tokens, so there is no `extensions/tokens`.
- Value check: every shipped token record was resolved with `query --platform react-spectrum --format dtcg`
  (light and dark, desktop and mobile) and compared with `variables.json`: 477 light-dark, 42 literal, 12
  scale-dependent and 8 alias names, 4 combinations each (2,156 comparisons). None resolves to an empty value and
  none differs in value. The only difference is representation: S2 stores the 3 composite `drop-shadow-*` values as
  strings with color sets, DTCG gives structured dimensions. Relationship-only names are not in DTCG output, so
  they are not value-checked.

### Recipe-gap baseline

Foundation recipes that bind a token or relationship this platform does not ship cannot resolve here, so the
recipe guard (`.github/scripts/validate-platform-recipes.mjs`) lists those 931 gaps in 71 recipes in
`.github/scripts/platform-recipe-gaps-baseline.json`. S2 sets component dimensions in code, not through tokens.
The baseline only shrinks: a new gap fails the guard, and so does a listed gap that no longer reports
(`--print-baseline` regenerates the list).

### Known limits

- The 1,319 records include the `colorScheme=wireframe` records (384), kept on purpose: they are part of the
  platform's web-level data and are to be excluded only in legacy-format outputs.
- A name S2 uses that the foundation renames or removes fails SPEC-133 until `include-names.json` is
  regenerated. A new S2 release is picked up by refreshing `usage.json` and then the names file.
- Relationships are not declared by name here: the 511 removals stay in `extensions/relationships/rsp-unshipped.json`.

A CLI released before `includeNames` (design-data-cli 0.63.20 and older) ignores the field without an error and ships
every record. Use a CLI that supports `includeNames` (0.63.21 or later once released); the manifest has no
minimum-CLI field.

### Refreshing the names

`include-names.json` is derived from `usage.json`, never from the applied manifest:

```sh
node tools/platform-usage/usage-extract.mjs --only react-spectrum   # refresh usage.json (optional)
node tools/platform-usage/include-names.mjs --platform react-spectrum --cli path/to/design-data   # rewrite include-names.json
node tools/platform-usage/include-names.mjs --platform react-spectrum --check --cli path/to/design-data   # exit 2 when stale
```

Check it with `node --test .github/scripts/react-spectrum-manifest-tokens.test.mjs` (needs `moon run sdk:build`).

### Legacy aliases the platform still references

S2 still references `heading-size-xxs`, which matches only a deprecated relationship record. It has no extension
record here; it is listed so the platform can retire it.

## `extensions/`

`extensions/implementations/` holds one fragment per component mapping it to
its `@react-spectrum/s2` export. The fragments are **staged by the design-data team, not
authored by the React Spectrum team**: they were generated from a local source checkout by
`tools/s2-implementation-metadata/verify.mjs --emit-platform react-spectrum`, which only
accepts exact export matches. Regenerate rather than hand-edit until the team
takes ownership (see `packages/design-data-spec/spec/manifest.md#extensionsimplementations`).

The other React Spectrum-specific extension is `extensions/relationships/rsp-unshipped.json` (the 511
relationship removals above). See `extensions/README.md` for the category layout.

## Validating locally

```bash
design-data --platform react-spectrum validate-manifest
design-data platform show react-spectrum
```
