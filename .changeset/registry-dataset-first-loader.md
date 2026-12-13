---
"@adobe/design-data-spec": minor
---

The CLI now builds its registry vocabulary from the dataset's `registry/` folder (one JSON file per
registry) instead of only its embedded copy, so a dataset that adds a term to a registry is
validated against it. Each registry the dataset lacks, or whose file is not valid JSON of the
registry shape, falls back to the embedded copy of that one registry with a warning; unknown extra
files are ignored. A dataset without a `registry/` folder behaves as before. On the repository
dataset the result is byte-identical to the embedded copy. `behavior graph`, `behavior test`, site
behavior pages and the authoring classification step read the same dataset vocabulary. The wasm
build stays embedded-only.

What a user sees:

- A dataset's `registry/` files are read, so a term a dataset adds stops being flagged, and legacy
  keys, spec sheets and the state diagram use that vocabulary too.
- A registry that fell back to the embedded copy (missing, invalid, empty or not the registry shape)
  prints one `warning:` line on stderr from every command that loads a dataset (`validate`,
  `status`, `spec-sheet`, `behavior test`, `behavior graph`, `dump-legacy-keys`,
  `migrate legacy-output`, the TUI). stdout is unchanged.
- The command-line tool is now version 0.64.0.
