---
"@adobe/spectrum-design-data": patch
"@adobe/design-data-spec": patch
"@adobe/design-data-wasm": patch
---

An item-addressed key (`input.item` in a behavior vector) that the item's role
has no binding for, in any phase, now runs the container role's binding on the
group, so Left and Right can reach a group's traversal while Up and Down stay
with an item that binds them. A key the item role binds, even for another
phase, stays with the item; a container role with no bindings entry fails the
step. The web bindings gain a `group` role with ArrowRight and ArrowLeft
(`navigate-next`, `navigate-previous`). Swatch group and Select box group
declare a traversal, so group-level arrows now navigate them (new vectors in
`bindings/web/group.json`); the other `group` contracts declare none and are
unchanged.
