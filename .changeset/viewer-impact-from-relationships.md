---
"s2-tokens-viewer": patch
---

"See impact" now reads the component relationship records and the alias graph.

- Lists the aliases that reference a token.
- Per component, shows the part, property and options that use it, and the alias it goes through.
- Replaces the stale `data/token-impact-analysis` snapshot, which is removed.
- Search ignores hyphens and word order, so `blue 100` finds `blue-100`.
- Relationships marked deprecated no longer count as usage.
