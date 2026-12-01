---
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": minor
---

Rewrite the typography options (D2a, H1a) and add set options to the engine.

- **components/{body,heading,detail,title,code}.json**: `classification` is removed
  (`family` is declared already); `emphasis` is a `type: array` option listing `emphasized`,
  `strong` and, deprecated on heading and detail, `light`.
- **components/heading.json**: `weight` is `default|heavy`. **components/detail.json**: the
  unused `weight` option is removed.
- **relationships/{body,heading,detail,title,code}.json**: hyphen-joined `emphasis` strings
  become arrays and `heavy` moves to `options.weight` on heading. Every `uuid` and `legacyKey`
  is unchanged.
- **visuals/{body,heading,detail,title}.json**: `notVisual` is empty, as records pin `weight`.
- **sdk/core/src/visual.rs**: an array pin on a `type: array` option is all-of; the pin with
  the most members wins, and a scalar request is a set of one.
- **sdk/core/src/validate/rules/spec100.rs**: records differing in a set option do not merge.
- **packages/design-data-spec/spec/relationship-format.md**: documents set options.
