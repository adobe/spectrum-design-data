---
"@adobe/design-data-tui": minor
---

Read and keep an optional `uuid` on mode sets, modes, fields and components.

A mode set may list a mode as `{ "name", "uuid" }`; every command reads it as its name, so
`validate`, `primer`, `spec-sheet` and the legacy output are unchanged. `SPEC-005` also reports a
mode name repeated across the string and object forms. `mode-set add-mode`, `rename-mode`,
`remove-mode` and `platform apply` keep an object mode and its uuid instead of writing a string. The
cache holds the uuids in a separate table and its schema version moves to 5, so a cache an older CLI
built is rebuilt once.
