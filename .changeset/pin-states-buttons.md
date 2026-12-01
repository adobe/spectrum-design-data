---
"@adobe/spectrum-design-data": minor
---

Pin interaction states, disabled and static color in the button family relationships.

- button, action-button, close-button and clear-button: 43 records now state in scope what their token name said (state, `isDisabled`, `staticColor`).
- The pin-states script also maps a token's disabled or selected state to the declared boolean option, and writes `staticColor` from token variant static.
- Renders are unchanged. The spec sheet shows the states in the state column and adds disabled blocks.
