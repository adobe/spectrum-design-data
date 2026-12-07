<!-- Copyright 2026 Adobe. All rights reserved. -->

# Platform team onboarding

How to add a platform to this repo and what checks it has to pass. Background and the
ejection path are in [`README.md`](README.md); the manifest format is in
[`manifest.md`](../packages/design-data-spec/spec/manifest.md).

Build the CLI once: `moon run sdk:build` (or `cargo build -p design-data-cli` in `sdk/`).
The commands below assume `design-data` is that binary.

## Add a platform

1. **Register the id** in `packages/design-data/registry/platform-implementations.json`
   (the manifest's `platform` field should match an id there).

2. **Create `platforms/<id>/manifest.json`**, copying the shape of
   [`web-components/manifest.json`](web-components/manifest.json): `specVersion`,
   `foundationVersion` pin, `platform`, `platformVersion`, `repository`, then filters,
   `overrides` and `formatting` as needed. Add `extensions/` fragments for records only
   your platform has.

3. **Select it** by adding `<id> = "platforms/<id>/manifest.json"` under `[platforms]`
   in the repo-root `.design-data.toml`.

4. **Record what you ship.** `platforms/<id>/usage.json` is the independent list of token
   names your implementation uses, written by `tools/platform-usage/usage-extract.mjs`
   (see `tools/platform-usage/README.md`).

5. **Declare it with `includeNames`** instead of an `exclude` list, so a token added to the
   foundation does not ship to you until you use it. Generate the list from `usage.json`:

   ```bash
   node tools/platform-usage/include-names.mjs --platform <id> --cli path/to/design-data
   node tools/platform-usage/include-names.mjs --platform <id> --check --cli path/to/design-data  # exit 2 when stale
   ```

   Point the manifest at the file (`"includeNames": "include-names.json"`).
   `design-data platform names --platform <id>` prints what an existing manifest ships as
   `includeNames` JSON (`tokens` is the same list as `include-names.json`; `relationships` is also
   printed). Before and after converting an `exclude` manifest the two outputs must match.
   `web-components` is converted; the other platforms are being converted.

6. **Ownership.** Add or reassign your line in `.github/CODEOWNERS` (one line per path; the
   owner is a placeholder, [**@GarthDB**](https://github.com/GarthDB), until your team is assigned).

## Check your work

```bash
design-data validate-manifest --platform <id>
design-data platform doctor --platform <id>
node tools/platform-usage/report.mjs --cli path/to/design-data   # platform report, all platforms
```

`validate-manifest` on `web-components` prints `.../platforms/web-components/manifest.json is valid`.
`platform doctor` runs the manifest, recipe-binding, extension, pin, CLI-version and registry
checks and ends with `0 error(s), 0 warning(s)` when clean. It exits 1 on an error.

If you edit `platforms/ios/extensions/tokens/`, regenerate the own-records fixture:
`UPDATE_OWN_RECORDS=1 node --test --test-name-pattern 'committed set' .github/scripts/ios-manifest-tokens.test.mjs`
(the DESIGN_DATA_CLI env var or `sdk/target/debug/design-data` must exist).

## What CI runs

From `.github/ci-targets.json` (the ones that look at platforms):

* `root:validate-platforms`: `validate-manifest` for every `platforms/<id>/manifest.json`; prints
  `platform show` (foundation drift is advisory).
* `root:validate-platform-recipes`: every recipe binding that resolves on the foundation also
  resolves under each manifest (SPEC-076, with a baseline in `.github/scripts/platform-recipe-gaps-baseline.json`).
* `root:test-swc-manifest-tokens`, `root:test-ios-manifest-tokens`,
  `root:test-react-spectrum-manifest-tokens`: per-platform checks of the applied token set.
* `platform-usage:test`, `platform-capture:test`: the report and capture tools.

Run them locally with `moon run root:validate-platforms` (and the other target names).

## Who to ask

Open an issue in this repo or ask the monorepo maintainers: the stewards of `platforms/` today.
