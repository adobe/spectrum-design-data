---
name: verify-change
description: Select bounded Studio checks from the executable inventory. Use before tests, lint, builds, browser checks or performance commands, and when finishing a feature.
---

<!-- Copyright 2026 Adobe. All rights reserved. -->

# Verify a change

Prove the requested behavior with the smallest covering selection. Do not turn
verification into another feature or a whole-domain investigation.

## Select checks

1. State what changed, which check IDs cover it and why.
2. Inspect `pnpm check:list --only <id,...>`. IDs, declared scope/resource class
   and prerequisites come from `scripts/checkInventory.ts`. A filename is not
   proof of small work: full catalogs and broad fixtures are integration checks.
   Do not expand grouped aliases or invent a second test map.
3. Run exact element-level IDs with `pnpm check:focused --only <id,...>`.
   Small jobs reserve 512 MiB and have a 30-second whole-selection deadline.
   At most two may overlap; never start extra commands outside admission.
4. For changed types, inspect `types-files --files <file,...>` or `runner-types`;
   for lint, inspect `lint-files --files <file,...>`. These follow actual imports
   but do not append every tooling root. They are conservatively heavy.
   Also run the matching [standard checks](#standard-checks) below. Do not add
   `tooling-types` or other `test-types-*` shards beyond those triggers.
5. Add lifecycle/Changes checks only when persisted behavior changes. Integration
   or project scope needs an explicit user request and `--scope-approved`.
   Named heavy checks need explicit approval and `--heavy-approved`; they run
   alone, with 4 GiB and a 180-second selection deadline. Profiles and flags record
   approval, not grant it. Existing comprehensive CI coverage is unchanged.

The runner owns deadlines, shared admission, process accounting, output limits
and stopping. See [the execution contract](../../../docs/agent-execution.md).
Its cutoffs are provisional safety limits, not performance baselines.

## Standard checks

The user has given standing approval for these checks. Run each one as soon as
its trigger happens, not only at the end. Add the flags shown; no further
approval is needed. They are quick (seconds each) and catch most problems CI
would find an hour later. Heavy checks still run one at a time. If the runner
says busy, continue other work and run the check later in the task, before the
final report; never start a parallel job to get around it.

| Trigger                                                                                                                         | Check                                                                                                                                  | Catches                                                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Any change under `src/`                                                                                                         | `pnpm check:focused --only app-types --scope-approved --heavy-approved`                                                                | Whole-app type errors, such as wrong upgrader paths, missing icon keys, story query options, browser API types              |
| A test file is edited                                                                                                           | `pnpm check:focused --only types-files --files tests/<name>.ts --heavy-approved` (types that test and what it imports)                 | Tests importing things that no longer exist                                                                                |
| An export is removed or renamed                                                                                                 | Search `tests/` for its name, find each file's shard in `pnpm check:list --only test-types-01,test-types-02,...` (shards are alphabetical, 16 files each), then `pnpm check:focused --only test-types-NN --scope-approved --heavy-approved` | Tests still importing the old name                                                                                          |
| After `pnpm data:snapshot` or `design-data-snapshot-write`                                                                      | `pnpm check:focused --only design-data-snapshot --scope-approved --heavy-approved` (needs the SDK CLI built)                          | Copy drift, `Refresh available` when behind main, SDK validation errors, and SDK warnings summarized by rule                |
| `package.json`, `pnpm-lock.yaml` or `pnpm-workspace.yaml` changes                                                               | From the repo root: `pnpm install --frozen-lockfile`                                                                                    | Lockfile entries that break CI installs                                                                                     |
| `.github/workflows/**`, `.github/ci-targets.json` or any `moon.yml` changes                                                     | From the repo root: `PATH="$HOME/.proto/tools/moon/2.3.3:$PATH" node .github/scripts/check-ci-coverage.mjs` (needs moon 2.3.3 from `.prototools`: `proto install moon 2.3.3`) | Tasks in the wrong CI list, unsupported moon flags                                                                          |
| Any docs or code text changes                                                                                                   | From the repo root: `node scripts/check-us-spelling.mjs`                                                                                | British spellings, such as the UK forms of "labeled" and "color"                                                                            |

The last three are repository guards from CI's Node and guard jobs. They run
outside the Studio runner, so run them from the repo root, one at a time, and
not while a heavy Studio check is running. Run them exactly as shown, without
Studio file paths: the Studio hook blocks commands that name Studio paths. Report SDK warnings from the
snapshot check as findings; they are diagnostics, not failures. These checks
do not replace CI's complete profile.

If `check-ci-coverage.mjs` fails with a JSON parse error, the older moon
(1.x) from `node_modules` ran instead of moon 2.3.3. Put only moon's own
directory first in `PATH`, as shown above, not `~/.proto/shims`: the shims
also replace `node` and ask for Node 22.22.0. If moon 2.3.3 is not installed,
report the check as not run because of the tool version, not as passed or
failed.

## Browser checks

- Run only after the relevant major feature is complete, or after separate
  approval. UI changes do not automatically require a browser.
- Prefer existing isolated Storybook checks for input, focus, keyboard, menus
  and layout. Inspect IDs with `pnpm check:list --profile browser`.
- Select a file with
  `pnpm check:focused --profile browser --only browser-storybook-<name>`.
  The configurations enforce one worker, zero retries and bounded execution.
- Before any actual app-page check, ask for explicit permission. Explain what
  integration a story cannot prove and name the scenario. Add `--app-approved`
  only after receiving that permission; the flag records approval, not grants it.
- Collect page errors and assert user-visible behavior. Screenshots alone do
  not prove interaction correctness. Do not add a viewport/page matrix without
  a requirement. Report skipped evidence plainly.

## Stop instead of expanding

- Busy returns "not run" immediately. Continue independent work; do not wait,
  poll or retry (standard checks are the one exception: run them later in the
  task). A resource cutoff, timeout, cancellation or incomplete cleanup
  blocks that evidence: do not retry it or increase scope/limits without
  approval. Mark it not verified and keep doing in-scope work that does not
  depend on it.
- When the user cannot answer (for example in autopilot), do not stop at the
  first approval or blocked check. Batch every pending approval and unverified
  item into one list in the final report. Stop the task only when all remaining
  work depends on the blocked evidence or the device is sluggish.
- Do not launch another job, background agent, duplicate server or repository
  copy to get around a blocked run.
- A failing check does not authorize an unrelated fix or expensive baseline.
  Separate task regressions from existing/unconfirmed failures. Never change
  pins, snapshots or assertions just to obtain a pass.
- Do not repeat a passing check unless its relevant source, configuration,
  data or toolchain changed. Results are not cached by command name.
- Search only Studio/source packages, excluding dependencies, caches, generated
  output and reports. Default to one scoped search and direct agent work.
- Keep the requested outcome and non-goals in view. New debt is a finding, not
  an instruction to create more implementation tasks.

## Handoff

State the outcome, exact selected commands and results, remaining evidence gaps,
and any intentionally running task-owned process. Do not equate tool launch
success with a passing check, a type check with browser correctness, or moving
work to a worker with bounded memory. Ask about a local commit as required by
`AGENTS.md`; never push automatically.
