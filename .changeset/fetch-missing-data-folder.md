---
"@adobe/spectrum-design-data": patch
---

A github source fetch now fails with a clear error when the extracted archive
has no `packages/design-data/tokens` folder, instead of caching an empty
result. The half-written cache is removed so the next run refetches.
