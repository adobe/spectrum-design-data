---
"@adobe/design-data-spec": minor
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": patch
---

Add the Side navigation behavior contract (`collection` block) and exempt
Bottom navigation (Android).

- Data: Side navigation has an inline item contract. Its `row` has role `link`,
  `tab-stop` focus and `press: activate`. `activate` chooses `isSelected` unless
  the item is disabled, and emits `change`. The item exposes `aria-current`
  (`true` maps to `page`, `false` to `false`) through the new facet `current`.
  The `choose` mode comes from the `selection` facet (`selectionMode`: none,
  single or multiple) and `allowsEmpty` is false, so the current page cannot be
  cleared. There is no `traversal`: items are reached with Tab.
- Registry: facet `current` (`false`, `true`); `bottom-navigation-android` is a
  `deprecated` behavior exemption.
- Spec: 11 conformance vectors. Nesting (`level`, `disclosure-button`) and the
  container landmark are not covered.
- The `accessibility` block stays; the spec sheet and the render are
  unchanged. The embedded registry changes, hence the wasm patch.
