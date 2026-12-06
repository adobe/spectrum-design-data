---
"@adobe/design-data-wasm": patch
---

Draw the calendar's previous and next buttons and its help text.

Each month now has a header row of equal height. The first month draws an
in-field-button before its title and the last month draws one after it (a
single month draws both). A new `description` option draws help text under the
first month, negative when `isError` is true. Both buttons point the same way
until a nested part can carry its own icon.
