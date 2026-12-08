---
"@adobe/design-data-spec": minor
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": minor
---

A host transition can bind an event a composed contract raises.

- A transition's `on` may be `alias.event` (`calendar.change`). When the composed session
  raises the event, the host runs the transition right after it, in the order raised, and the
  events it raises follow the bubbled one.
- The alias must be a key of `composes` and the composed contract must raise the event, or the
  contract fails to load; SPEC-119 warns of the same.
- A bubbled event no host transition binds changes nothing, as before.
