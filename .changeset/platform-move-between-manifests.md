---
"@adobe/design-data-spec": minor
---

Add `design-data platform move <from> <to>` for a token or relationship between two platform
manifests.

- **spec/artifact-moves.md**: new "Move" section (same uuid, added to the target before it is
  removed from the source, proposal required, refusals) and the half-finished-move note. A target
  that holds an equal record completes an interrupted move.
- **schemas/token.schema.json**: `lifecycle.moves[].direction` also accepts `move` (manifest to
  manifest). A record that uses it needs this schema or later.
- **conformance**: manifest-canonical cases for a relationship `uuid` shared with or in conflict
  with a peer, and for a token move that stopped after its add.
- **platforms/README.md**: names the new command.
