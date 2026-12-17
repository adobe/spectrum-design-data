---"@adobe/design-data-spec": minor
---

The `design-data query` CLI command now prints a compact result by default.

- **Default output changed**: `query` prints name, resolved value, uuid, component and property per
  match, at most 25 matches, with a note when output was truncated. This applies to
  `--format pretty` and `--format json`.
- **`--detail full`**: prints the previous full record output (unlimited unless `--limit N`).
- **`--limit N`**: raises or lowers the match cap. `0` is rejected.
- **Token names**: a cascade record without a name object is no longer named by its file path; its
  uuid is shown instead.
