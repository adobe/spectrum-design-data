---
"@adobe/design-data-wasm": patch
---

Draw the calendar's previous and next buttons and its help text.

Each month now has a header row. The first month draws a quiet action-button
before its title and the last month draws one after it (a single month draws
both). A new `description` option draws help text under the first month,
negative when `isError` is true. The buttons draw the action-button's default
icon, since a nested part cannot yet carry its own icon.
