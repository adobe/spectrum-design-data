---
"@adobe/design-data-spec": minor
"@adobe/spectrum-design-data": patch
---

Add the recipe field `impliesState`, which maps a boolean option to the
interaction state it implies while true (SPEC-066 checks the names). The
checkbox recipe uses it: an indeterminate checkbox now draws the selected
hover, down and keyboard-focus tokens, not only the selected fill. Recipes
without the field render as before.
