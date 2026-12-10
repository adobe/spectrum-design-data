---
"@adobe/spectrum-design-data": patch
---

fix(tag): pin the six `minimum-width` relationships to the size and scale
of the token each one aliases.

They had no size or scale in scope, so the renderer reported an ambiguous
match and drew 33px for every tag, and the spec sheet could disagree with
the render.

- Size S: 21px desktop, 25px mobile.
- Size M: 27px desktop, 34px mobile.
- Size L: 33px desktop, 42px mobile.
