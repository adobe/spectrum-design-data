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
- `tabs`, `side-navigation`, `segmented-control` and `accordion` draw a focus ring around an item
  in `keyboard-focus`. `accordion` items accept `state` in their schema.
- Renders that set no item state are unchanged.
