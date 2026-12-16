---
"@adobe/design-data-spec": minor
"@adobe/design-data-wasm": patch
---

Add `design-data platform promote` and `platform demote` for tokens and relationships.

- **spec/artifact-moves.md**: new "The commands" section (proposal required, uuid copied, stub left
  on demotion, basis entries for other platforms, refusals), registry term and field rows, and
  `MANIFEST-008` as the single-owner rule.
- **rules/rules.yaml**: `MANIFEST-008` accepts the deprecated stub a demotion to this platform
  leaves. `MANIFEST-009` also compares a token or relationship `uuid` held by a peer manifest (info
  when equal, error when different). `SPEC-077` stays reserved.
- **spec/manifest.md**: the same-uuid case is specified, and promoting a rename is refused.
- **conformance**: manifest-canonical cases for the stub exception and the peer `uuid` check.
- **wasm**: the new `MANIFEST-008` and `MANIFEST-009` behavior reaches `diagnoseManifest`.
