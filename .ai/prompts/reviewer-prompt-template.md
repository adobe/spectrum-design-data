<!-- Copyright 2026 Adobe. All rights reserved. -->

# Reviewer prompt template

Copy, fill the `<...>` fields, and send. Create the reviewer in `worker` mode, or build mode on a host without it.

```text
HARD RULES: never call asks_*, never run gh pr merge, never git stash. You are a REVIEWER: do not edit, add or delete anything inside the repo worktree; scratch under mktemp outside the repo.
Read .ai/rules/orchestrated-work.md first and follow its Reviewer section and its long-job rule: never end a turn while a job runs.

PR: <url>, head <sha>
Focus: <risk areas, for example data and engine contracts, render matrix>
Required checks: <option x state matrix size and BASE vs PR method, legacy output diff, recipe_snapshots, mutation checks, budget>
Report: write the FULL report to <report path>. Final message: first line `VERDICT: APPROVE | CHANGES | BLOCK`, then the questions (or none), Triage findings (non-blocking nits, one line each, or none), the path and a 5-line summary.
```
