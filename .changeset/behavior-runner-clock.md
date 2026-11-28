---
"@adobe/design-data-spec": minor
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": patch
---

Add a clock to the behavior vector runner so a contract can express a time-based transition.

- Schema: a vector step may be `{ "tick": { "ms": <integer 1..86400000> } }`.
- Registry: `timeout` (category `event`), raised by the runner when a `tick` step advances the
  clock, and by an adapter when its own timer ends.
- Spec: new "Clock" section. The vector says how many ms elapse, the contract says what `timeout`
  does; the duration stays with the adapter. Pause on hover or focus (WCAG 2.2.1) is not covered.
