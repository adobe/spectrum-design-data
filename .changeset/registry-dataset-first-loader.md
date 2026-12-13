---
"@adobe/design-data-spec": patch
---

The CLI now builds its registry vocabulary from the dataset's `registry/` folder (one JSON file per
registry) instead of only its embedded copy, so a dataset that adds a term to a registry is
validated against it. Each registry the dataset lacks, or whose file is not valid JSON of the
registry shape, falls back to the embedded copy of that one registry with a warning; unknown extra
files are ignored. A dataset without a `registry/` folder behaves as before. On the repository
dataset the result is byte-identical to the embedded copy. `behavior graph`, `behavior test`, site
behavior pages and the authoring classification step read the same dataset vocabulary. The wasm
build stays embedded-only.
