---
"@adobe/design-data-spec": minor
"@adobe/design-data-wasm": patch
---

A nested component part's `with.icon` can now name an icon, such as `"chevron-left"`, instead of
only `true`. The name is looked up in the `workflow` set, then the `ui` set, and replaces the nested
component's content icons the way a request icon does (upright; size and color unchanged). `true`
behaves as before. A name in neither set is a SPEC-085 error when the icon catalog is loaded; a
renderer draws the placeholder with a diagnostic. SPEC-089 accepts a kebab-case name.
