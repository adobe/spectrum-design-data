---
"@adobe/spectrum-design-data": patch
"@adobe/design-data-wasm": patch
---

Add the anatomy parts that live spacing records already name.

`select-box`, `in-line-alert` and `card` gain a `content` part, `coach-mark` gains a
`footer` part and `tag-group` gains an `actions` group around its action button. The
edge-to-content and body-to-footer records now resolve to a declared part. No recipe
changes and no rendering changes. The `footer` and `actions` registry descriptions are
tightened.
