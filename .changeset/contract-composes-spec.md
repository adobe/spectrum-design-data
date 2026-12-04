---
"@adobe/design-data-spec": minor
"@adobe/design-data-wasm": patch
---

Add `composes` to the behavior contract schema and spec. A contract names another component's
contract by alias, and a part of it is addressed `alias.part` (`calendar.grid`) in
`overlay.initialFocus.part`, relation ends and `expect.focus`. Steps gain `in: alias` and
expectations gain `composed: { alias: ... }`. A composed session lives only while the host's
`open` is `true`, and its events are prefixed with the alias.

SPEC-118 checks that each composed component has a contract, that no composition cycle exists and
that `alias.part` resolves. SPEC-120 checks that `in` and `composed` aliases are declared, and
SPEC-126 that relation ends resolve. The runner does not execute composition yet, so SPEC-118
warns on a contract that uses `composes`. No contract data changes.
