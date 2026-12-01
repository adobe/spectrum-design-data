---
"@adobe/design-data-spec": minor
"@adobe/spectrum-design-data": minor
"@adobe/design-data-wasm": patch
---

Add `tablist` to the canonical accessibility role vocabulary, with its web, iOS and Android adapter
mappings. Add behavior contracts for Tabs (`tablist`, `tab` items, selection follows focus by
default) and Segmented control (`radiogroup`, `radio` items, manual activation by default), both
with roving arrow traversal that skips disabled items and mirrors in right-to-left. Add the
`followsFocus` facet, derived from `keyboardActivation`.

Tabs: `keyboardActivation` moves from the `items` entry to a component option and now defaults to
`automatic`. The tab-to-panel link (`aria-controls`) is left to the adapter.
