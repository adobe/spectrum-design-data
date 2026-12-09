---
"@adobe/design-data-mcp": patch
---

The `states` view no longer gives a pinned default the state values of an unpinned layer.

A state record that pins fewer options than the default beside it is a layer beneath that
default, as the renderer ranks candidates by pinned options. The button Icon row keeps its
white default without a dark hover. Modes (`colorScheme`, `scale`, `contrast`) are not pins.
