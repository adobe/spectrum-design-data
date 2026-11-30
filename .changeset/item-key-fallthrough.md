---
"@adobe/spectrum-design-data": patch
---

An item-addressed key (`input.item` in a behavior vector) that the item's role
has no binding for now runs the container role's binding on the group, so
Left and Right can reach a group's traversal while Up and Down stay with an
item that binds them. The web bindings gain a `group` role with ArrowRight and
ArrowLeft (`navigate-next`, `navigate-previous`); the existing `group`
contracts declare no traversal, so their vectors are unchanged.
