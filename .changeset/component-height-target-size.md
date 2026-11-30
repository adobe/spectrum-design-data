---
"@adobe/spectrum-design-data": patch
---

Checkbox, radio-button and switch no longer stretch the container to the
component-height token. The token stays a minimum target size; the container
height now follows the label line height, like React Spectrum (single line at
size M: 18 instead of 32, wrapped labels shorter by 8 to 26 px by size).
Components that embed these controls (list-view, tree-view, menu and others)
render shorter rows.
