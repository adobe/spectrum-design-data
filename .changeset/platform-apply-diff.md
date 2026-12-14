---
"@adobe/design-data-spec": patch
---

Add `design-data platform diff` and `design-data platform apply`.

`platform diff <id> [--against <id2>] [--json]` compares the foundation (or another platform)
with a platform's applied graph and names the manifest entry behind each changed token,
relationship, component and recipe.

`platform apply <id> --out <dir> [--force]` writes the applied dataset (tokens, relationships,
components, mode sets, recipes, fields and registry terms) in the layout the loaders read, without
the override markers. It refuses a non-empty `--out` unless `--force`.

The record diff now pairs tokens that share a name and have no `uuid` one to one, taking an
identical record first, so two copies of a token no longer show as an add plus a remove.
