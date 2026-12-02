---
"@adobe/design-data-spec": patch
---

Fix the behavior schemas so the segment contracts validate: a transition's
`set` accepts `null` (clearing a value), and the web bindings key list gains
`Backspace` and `Delete`.
