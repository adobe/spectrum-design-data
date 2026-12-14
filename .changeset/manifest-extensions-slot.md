---
"@adobe/design-data-spec": minor
---

Allow an optional `$extensions` object on the platform manifest root, on each `overrides[]` entry
and on each `modeSetRestrictions` entry, with the same reverse-DNS key rule as record `$extensions`.
A tool can mark a manifest as tool-written, carry a generated baseline on an override, or hold its
own settings. The engine ignores the content. `includeNames`, `namingExceptions`, `formatting` and
`componentAliases` stay closed.
