---
"@adobe/spectrum-design-data": patch
---

Remove the radio-button fill selector arm for checked and disabled. It repeated the
default fill relationship, which already resolves the disabled checked fill through
the "Control (disabled checked fill)" relationship. Renders and spec sheets are unchanged.
