---
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": minor
---

Draw interaction state on one item of a collection or slot.

- A slot fill takes `state`: one state name (`hover`, `down` or
  `keyboard-focus`). `{ "component": "radio-button", "state": "keyboard-focus" }` draws that radio
  button focused and leaves the others in the default state.
- An entry of a collection's `items` option takes the same `state` field, so one tab, side
  navigation item, segmented control item or accordion item can show hover or keyboard focus.
- `tabs`, `side-navigation`, `segmented-control` and `accordion` draw a focus ring on an entry whose
  `state` is `keyboard-focus`, and only on that entry. The ring is present when the new
  `isFocusVisible` option is set; an entry with `state: keyboard-focus` sets it for its own copy.
  A request with `keyboard-focus` on the whole component draws no ring, as before. The accordion
  ring outlines the header, not an expanded item's content. `accordion` items accept `state` in
  their schema.
- A slot fill's own `state` is the only way a nested component takes a state; the request's
  `states` still apply to the host only. The spec text says so.
- `items[].state` is now honored by every collection that declares it, including the `calendar`
  days and the `list-view` items, which ignored it before.
- Renders that set no item state are unchanged.
