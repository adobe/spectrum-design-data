---
"@adobe/design-data-spec": minor
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": patch
---

Add behavior contracts for Tag and Tag group. A tag has the `listitem` role, a `removable` facet
derived from `isRemovable`, and a `dismiss` intent that emits `remove` while the tag is removable
and not disabled; a completed press on its clear button dismisses it. A tag group has the `list`
role and a roving arrow traversal that does not wrap and skips disabled tags; choosing does
nothing, so `isSelected` on a tag stays display only. The adapter binds Delete and Backspace to
`dismiss` and moves focus after a removal.
