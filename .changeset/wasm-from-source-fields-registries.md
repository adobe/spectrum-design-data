---
"@adobe/design-data-wasm": minor
---

<!-- Copyright 2026 Adobe. All rights reserved. -->

Let `Dataset.fromSource` take a caller-owned field catalog and registries.

- **`fields`**: optional field declarations (the `fields/*.json` shape). When given they replace the
  embedded catalog; `[]` means no fields; omitted keeps the embedded one.
- **`registries`**: optional registry documents keyed by registry file name. Each replaces the
  embedded registry of that name; registries not named keep the embedded copy.
- Mode-set `uuid`s in the source are now recorded as identity, so `op: rename` by uuid works on a
  `fromSource` dataset (the foundation `colorScheme`, `scale` and `contrast` stay refused).
