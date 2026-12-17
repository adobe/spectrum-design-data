---
"@adobe/design-data-spec": minor
---

A manifest override may now deprecate a foundation token on one platform.

An `overrides[]` entry can set `deprecatedIn`, `deprecatedComment` and `replacedBy` (no other
lifecycle field). They land in the applied record's `lifecycle`.

New rule `MANIFEST-020` reports a lifecycle field without `deprecatedIn`, a `replacedBy` that does
not exist or is deprecated, and a lifecycle field on a token the manifest does not override.
