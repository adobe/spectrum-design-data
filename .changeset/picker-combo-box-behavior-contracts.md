---
"@adobe/spectrum-design-data": minor
---

Add the behavior contracts for `picker` and `combo-box`.

- Picker and combo box each own `isOpen` for their popup list. The field has the `combobox`
  role and exposes `aria-expanded` and `aria-controls` (while open). The options have the
  `option` role and expose `aria-selected` and `aria-disabled`; a disabled option is skipped
  and chooses nothing.
- Picker: ArrowDown, ArrowUp and Enter open the list on the selected option (else the first,
  or the last for ArrowUp). Arrow keys move, Enter or Space choose and close, Escape closes
  without choosing.
- Combo box: the focus stays on the input and `aria-activedescendant` names the focused
  option. `menuTrigger` decides what opens the list: `input` (typing), `focus`, or `manual`.
- The spec sheet's Keyboard rows for a combo box list only the keys that reach the input (Enter
  chooses; Space types), and the registry gains the `menuTrigger` facet.
- Enter on a combo box with no focused option closes the list; on a closed combo box it does
  nothing.
- Left out: typeahead, text filtering, Tab, Space on a closed picker, Home and End in a picker,
  Alt+ArrowDown, and clearing the text on a second Escape.
