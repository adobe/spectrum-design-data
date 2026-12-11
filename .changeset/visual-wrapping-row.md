---
"@adobe/design-data-spec": minor
---

A recipe root can bind `direction: "wrap"`, a row that breaks into lines. Children flow along a
line and a child that would end past the root's inner width starts the next line; `gap` spaces
children and lines, `justify` places each line and `align` a child in its line. With no fixed
width the row hugs on one line. The engine, the spec (Wrapping row) and a conformance recipe
(`valid/wrap-direction`) are added; no existing recipe binds `wrap`, so current renders are
unchanged.
