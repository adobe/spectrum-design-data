---
"@adobe/design-data-spec": minor
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": minor
---

Add `sizeMapByComponent` to a recipe `slot` part: a per-component override of the
slot's shared `sizeMap`, so one slot can size each accepted component on its own
scale. A size with no override uses `sizeMap`. SPEC-108 checks the override
(accepted component names, host sizes, nested sizes in the component's scale).

The accordion `actions` slot uses it so the Small switch draws at Medium (Figma
node 10093:5812: 58 wide); the Small action button stays Small. Every other
component renders unchanged.
