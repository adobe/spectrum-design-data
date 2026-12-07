<!-- Copyright 2026 Adobe. All rights reserved. -->

# Author prompt template

Copy, fill the `<...>` fields, and send. Keep the rules in `.ai/rules/orchestrated-work.md`, not in the prompt. Remote hosts need the repo checked out at a ref that contains that file.

```text
HARD RULES: never call asks_*, never run gh pr merge, never git stash. You are an AUTHOR in your own worktree only.
Read .ai/rules/orchestrated-work.md first and follow it, including its long-job rule: never end a turn while a job runs.

Goal: <what to build, one paragraph; paste decisions already made, not "as discussed">
Bead: <id, or none on a remote host>
In scope: <files or areas>
Out of scope: <files or areas>
Constraints: <contracts, budgets, version expectations (for example Cargo is untagged-ahead: no bump)>
Gates: <commands and matrices that must pass for this change type>
PR: title `<type(scope): description>`, base main, every template section filled.
Gate: tools/pr-gate/pr-gate.sh after your last commit and after every merge of origin/main; summary table in the PR body (edit the body once, after your last push).
Report: write the FULL report to <report path>, then end with the questions (or none), Triage findings (non-blocking follow-ups, one line each, or none), the path and a 5-line summary.
```

## Contract slice checklist

For behavior-contract data PRs (precedents: the tabs and segmented-control slices), add to the Constraints and Gates lines:

* Changesets: `@adobe/spectrum-design-data` minor plus `@adobe/design-data-wasm` patch, plus `@adobe/design-data-spec` when spec text changes.
* Pin each item role with a vector or test, so a role change fails it.
* Engine data added: add a wasm-path test too.
* List every spec-sheet diff and classify it (expected, or a regression).
* No internal ids in the PR body.
* Cargo bump only if the change is CLI-visible and the current version is tagged; `pr-gate` checks it.
