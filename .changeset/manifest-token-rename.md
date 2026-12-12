---
"@adobe/design-data-spec": minor
---

A platform manifest can rename a foundation token.

- **spec/manifest.md**: new Renaming a token section. An `overrides[]` entry with `name` (a whole
  name object) targets a token by `uuid` and renames it: the applied graph keeps the `uuid` and
  holds the new name, and the old name no longer resolves. `name` can sit in one entry with `value`
  or `$ref`. `basis.name` records the old name. Promoting a rename is a breaking output change under
  Evolution and is documented, not implemented.
- **schemas/manifest.schema.json**: `overrides[]` entries take `name`; the one-of becomes "at least
  one of `value`, `$ref`, `name`, and not both `value` and `$ref`".
- **rules/rules.yaml**: MANIFEST-013 (a rename that targets several tokens or takes a name another
  token has, error); MANIFEST-010 also compares the name.
- **conformance/manifest-extensions**: `valid/rename-token`, `invalid/rename-collision`,
  `invalid/rename-name-malformed`, `invalid/rename-many-targets`.
- **CLI**: `validate-manifest` and `platform doctor` report MANIFEST-013; no new command.
