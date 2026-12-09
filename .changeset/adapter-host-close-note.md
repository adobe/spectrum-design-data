---
"@adobe/design-data-spec": patch
---

Document that an adapter must reset a host state read by a composes `when`
guard (such as the coach mark's `isMenuOpen`, behind the `expanded` facet) when
the host closes. An entry guarded only by `open`, or with no `when`, needs no reset.
