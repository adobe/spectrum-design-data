---
description: Changeset format and bump rules enforced by CI
paths: ".changeset/*.md"
---

<!-- Copyright 2026 Adobe. All rights reserved. -->

# Changesets

* Create a changeset for every user-facing change; never edit package versions by hand.

* Bump level: `patch` for a bug fix or packaging fix, `minor` for additive or validation-behavior changes, `major` for breaking changes.

* The body is at most 20 lines: one intro sentence plus one bullet per changed artifact. Put rationale in the PR description. The pre-commit hook wraps changesets to 100 columns; the 20-line limit still needs trimming by hand.

* Format:

  ```md
  Short summary (closes #NNN).

  - **path/to/file**: what changed and why it matters.
  ```

* Write the file directly rather than using the interactive `pnpm changeset` wizard when working non-interactively.

* Verify with `node tools/changeset-linter/src/cli.js check --fail-on-warnings`.
