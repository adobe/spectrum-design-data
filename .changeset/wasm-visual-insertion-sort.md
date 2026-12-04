---
"@adobe/design-data-wasm": patch
---

Sort the short lists in the visual solver and the text-metrics and image decoders with one
insertion sort instead of a standard-library sort per element type. The wasm-visual module is
25.9 KB raw and 8.7 KB gzip smaller. Output is unchanged.
