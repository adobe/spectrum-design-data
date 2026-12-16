---
"@adobe/design-data-wasm": minor
---

<!-- Copyright 2026 Adobe. All rights reserved. -->

Add batch value resolution for editors that resolve many tokens across mode contexts at once.

- **ValueResolver**: resolves a batch of tokens against caller-declared mode sets, keeping
  identities, contexts, structured values and issues. Modes may be strings or `{ name, uuid }`
  objects; a mode without a name is rejected.
- **design-data resolve-values**: CLI command with the same JSON contract, read from stdin.
