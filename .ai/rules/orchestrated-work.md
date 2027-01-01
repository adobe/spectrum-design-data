---
description: Standing rules for author and reviewer agents working a slice for an orchestrator
paths: ".ai/prompts/*.md"
---

<!-- Copyright 2026 Adobe. All rights reserved. -->

# Orchestrated work

Read this when an orchestrator assigns you a slice as an author or a reviewer. Prompt templates: `.ai/prompts/`.

## Hard rules (author and reviewer)

* Never call `asks_*` tools. Put every question in your report.
* Never merge PRs (`gh pr merge`), and never close beads or issues.
* Never `git stash`: every worktree shares one stash list, so you can pop another agent's work. Never touch the shared checkout (branch, files, stash); work only in your own worktree.
* Push only your own branch, with `--force-with-lease`. If your branch depends on another open PR, use `gh stack init` and `gh stack add` only to link the PR base. Never run `gh stack sync` or `submit` on a stack someone else owns: they force-push every branch.
* A `bd` clone on a remote host is stale: do not rely on bead ids there.
* After `pnpm install`, run `chmod 644 tools/design-data-mcp/src/cli.js`. Never commit that mode change or `paseo.json`. Run AVA as `pnpm exec ava`.
* Never end a turn while a job runs: the job's result is lost and the orchestrator must re-prompt. The shell tool moves a command that exceeds its timeout to the background. For anything that can run longer than 2 minutes (`render-compare`, `pr-gate`, builds, test suites), either pass an explicit long timeout in milliseconds (for example `3600000`), or start it with `nohup <cmd> > <log> 2>&1 &` and poll in a loop with `sleep` inside the same turn until it exits, then read the log.
* Disk: before a cold build, run `df -h "$(dirname "${CARGO_TARGET_DIR:-$PWD/sdk/target}")"` from the repo root (the volume the build writes to; `pr-gate` checks the same) and stop and report below 15 GB free. On a host whose target dirs live on another volume, the system disk filling up does not block builds: report it, do not stop. Delete your own `mktemp -d` scratch and scratch worktrees before you finish. Never glob-delete `/var/folders/*/T/tmp.*`: other agents' scratch lives there. Reuse an existing warm `CARGO_TARGET_DIR` for the same worktree.
* Edit files with the edit tool or a short `python3` script, never `sed -i`: macOS ships BSD `sed`, which differs from GNU on `-i`, `\n` in replacements and `-E`, so an edit can fail or silently change nothing. After an edit that matters (a PR body, a changeset, spec text), re-read the file or run `gh pr view --json body` to confirm the change landed.
* Report only commands you actually ran. A command that errored did not check anything.

## Author: CI and merge state are yours

* After every push run `gh pr checks <n>` until nothing is pending, including Rust. Read failures with `gh run view <run> --log-failed` and fix what you caused.
* Transient: ghcr or moon plugin network errors, re-run once. An AVA timeout in design-data-mcp under load is a known flake, re-run once. `pr-gate` re-runs a `sdk-wasm-visual:test` latency failure once and, above load 8, reports it as a flake row (CI is authoritative); any other failure there stays a failure. Say so in the report.
* Check `gh pr view <n> --json mergeable,mergeStateStatus`. If conflicting or behind, merge origin/main with a merge commit whose subject starts `chore(design-data): merge origin/main` (commitlint rejects the default subject), keep both sides in shared fixtures, re-test, push.
* Do not report done with a red or pending required check unsaid.

## Author: CLI version

* Bump `sdk/cli/Cargo.toml` and `sdk/Cargo.lock` only when your PR changes CLI-visible behavior under `sdk/` and the current Cargo version already has a release tag: `git ls-remote --tags origin 'design-data-cli@*'`.
* Main may be untagged-ahead of the last release. If so, do not bump again. Data-only and CI-only PRs never bump.
* Never change `requires.cli` in `dataset.json` in a feature PR. It is a release-time step (releases happen only when no changesets are pending and the Version Packages PR is merged, see `.github/workflows/release.yml`). The only exception is a change that needs a newer CLI (a layout-revision bump): it raises `requires.cli` in the same change, per `sdk/cli/AGENTS.md` and `tools/cli-minimum-gate/gate.sh`.
* `LAYOUT_REVISION` and the dataset `layoutRevision` move together, only when snapshots change geometry (see `sdk/cli/AGENTS.md`).

## Author: changesets and PR

* Changeset: write the file in `.changeset` directly, then run `node tools/changeset-linter/src/cli.js check --fail-on-warnings`. Body at most 20 lines. See `.ai/rules/changesets.md`.
* PR body: fill every section of `.github/PULL_REQUEST_TEMPLATE.md` in a file from `mktemp` outside the repo. Use a conventional title and `Fixes #N`. Always tick the CLA box (`- [x]`), the owner has signed it. Tick no other checkbox you did not satisfy. Run `gh pr create --body-file`, then re-read with `gh pr view <n> --json body` to confirm it is yours. Never write to a shared path such as `/tmp/pr.md`.
* The repo is public: no ask ids (A###), bead ids or decision ids in the PR body, commit messages or changeset. Run the pr-gate body scan and read its result before opening, and again after your last body edit.
* Edit the PR body only before your last push, or batch every body change into one `gh pr edit --body-file` call: each body edit re-runs the Render compare workflow (it reruns on edited events when the body changed, because the body carries the Expected diffs) and cancels the run in progress, and an engine PR's run takes 14 to 22 minutes.
* Every change to a `*-baseline.json` gets one line in the PR body: the rule, the old and new count, and why the change is expected (for a raise: why it is not a real error).
* Every number or "no new X" claim in the PR body is pasted from a command run on the final head, before and after. Re-check after merging main. Update `anatomyReview.notes` when the data reverses them.
* Before the final push, run `git diff origin/main --stat` and confirm it lists only files your slice needs. Revert formatter reflows and lockfile changes (a `pnpm install` can add a `deprecated:` line to pnpm-lock.yaml) that are not part of the change.
* New files start with `Copyright YYYY Adobe. All rights reserved.`

## Author: gates by change type

* Run `tools/pr-gate/pr-gate.sh` (long: see the first hard rule) after your last commit and after every merge of origin/main. It runs the affected CI targets (`.github/ci-targets.json`), the changeset linter, and the legacy output check when affected. Paste its table in the PR body; `--list` shows targets only.
* Validate with the moon task `design-data:validate`, not `validate-dataset` or `design-data validate packages/design-data`: only it passes `--relationships-path`, `--visuals-path` and `--icons-path`, so only it finds SPEC-062 and SPEC-093. Report error counts before and after.
* Legacy output stays byte-identical. CI (and pr-gate) check that `legacy-output` leaves `packages/tokens/src` unchanged, but CI does not run `legacy-verify`: run it yourself from `packages/design-data`, `design-data migrate legacy-verify ./tokens --reference ../tokens/src`, then `design-data migrate legacy-output ./tokens --output <mktemp dir>` and `diff -rq <that dir> ../tokens/src`. The input path is required; a command that errors proves nothing. New design-data tokens need `"excludeFromLegacy": true` unless a `legacyKey` is intended.
* Deprecated records are a frozen archive. Check `lifecycle.deprecatedIn` on every record you bind, point at or edit. A live record must not point at a deprecated one: report it instead.
* Rust: `cargo test --workspace --no-fail-fast`, `cargo fmt --check`, `cargo clippy -D warnings`, the sdk-wasm gate from `.github/workflows/ci.yml`, and `moon run sdk:codegen-check` when schemas or the registry change.
* New or changed validation rule: register it in `default_rules()` (guard list in `sdk/core/src/lib.rs`) and add a test that fails when the rule is disabled.
* wasm-visual size budget: the limits are in `sdk/wasm-visual/test/budget.test.mjs`, which enforces them. Never raise it.
* Mutation check for every new behavior or binding: revert, zero or swap it in a scratch copy and show which test or golden fails. "No new rule" is not an excuse for recipes. A binding or option whose mutation survives is dead or a duplicate: remove it, or explain why it is an equivalent mutant.
* A new behavior step or field is added to the schema, the spec text and the runner together. Add a validate-behaviors vector that uses it and a rejection vector for a malformed value. Run `node packages/design-data/scripts/validate-behaviors.js` for any `behaviors/**` or behavior schema change and report its exit code: the moon validate task does not take `behaviors/**` as an input, so CI can pass schema-invalid behavior JSON.
* Each new runner assertion or validation branch gets a failing fixture or tmp-suite test; removing the call or ignoring one field must fail a test.
* After rewording a normative clause in `rules.yaml` or a spec doc, read each MUST and MUST NOT back against the code and the conformance fixture before you push. A spec sentence that claims a behavior the engine does not implement (for example an exact comparison the code does by text) is a defect.
* When the task names a precedent PR or component, diff your recipe against it before you report and explain every structural difference.
* Before you add or rename an anatomy part, read the `anatomyReview` notes in `packages/design-data/components/<name>.json`. If a reviewed decision covers the part, follow it or ask.
* Design-data tokens are the contract. If Figma or React Spectrum S2 differ, report a source-conflict gap (one flat bead proposal each, labels `comp:`, `layer:`, `kind:source-conflict`, `disp:needs-design`). Never edit data or invent a literal to match Figma.

## Author: render changes

* Compare BASE and PR renders with `node tools/render-compare/render-compare.mjs --changed` (also `--components a,b`, `--sample N`, `--same-cli` for a data-only PR). It builds one base CLI per base commit in `~/.cache/sdd-render-compare/<sha>/`: never build your own, and run `tools/render-compare/base-cli.sh prune 3` when you finish. It runs both sides from identical repo-root layouts. Exit 0 is PASS, 1 a diff, 2 a vacuous run or setup error. If your branch is behind main it compares against the merge base and prints a NOTE; merge origin/main first. Quote its summary lines (cases total/run, distinct outputs, diffs, rows lost/gained/regrouped, option-pair cover) in your report. It does not cover slot fills, platform manifests, `behavior test`, `validate` or three-way combinations: run those yourself.
* `render-compare` builds and runs the optimized `render-compare` profile by default (`RC_PROFILE=dev` opts out; pass `--pr-cli` when `CARGO_TARGET_DIR` is not `sdk/target`). Keep the BASE CLI cache between trials on one base and prune only when the series ends. During trials run targeted Rust tests; run the full `moon run sdk:test` and pr-gate once before the PR and after merging main.
* The matrix covers every text, label and content option (a missing `content` text hid a disabled-color regression) and every state. Report the case counts. A matrix with no differences must be shown not vacuous: confirm cases actually render the option. Judge a recipe by the default data path from the repo root (what the goldens, snapshots and wasm use), never by `render --path packages/design-data`: that path resolves a `$ref` to a relationship record that the default path leaves unresolved, so a recipe can look right there and render wrong in its goldens. Always open the new golden SVG or PNG.
* `render-compare` draws collection items (selected, unselected, disabled, mixed, crossed with `selection*` options) for components with a collection slot and compares spec-sheet block scenes, not only rows. It does not draw list-view or table (no recipe) or non-collection slot fills: for those, and for relationship or recipe changes, also read the sheet scene diff it prints and draw the case yourself.
* Point each record's `$ref` at the token uuid of its own scale or state, not a concept or relationship-record id. Render without `--path` (from the repo root) and open the goldens.
* Goldens and recipe snapshots for groups, collections and slots draw slot fills and several items (selected, unselected, disabled), not an empty group.
* A change that touches token pins or `legacyKey` also needs recipe renders, `recipe_snapshots`, SPEC-062 selector checks and `moon run design-data:validate-visuals` (script `packages/design-data/scripts/validate-visuals.js`). Recipes select by those pins, not only legacy output.

## Author: report

Write the full report to the path named in your task. End your message with the Questions for the owner first (or `none`), then the path and a 5-line summary. Notifications are cut at roughly 4,000 characters, so lead with the questions. Sections:

* What changed (file level).
* Gates, with the commands actually run, and mutation checks.
* Decisions I made, each tagged `meaning`, `contract`, `local-reversible` or `scope`. Report meaning calls, do not decide them.
* Questions for the owner, one item per question (never bundle): the question in one line, 2 to 4 options, your recommendation, `Blocks:` (beads or PRs), `If unanswered:` the default, evidence (file:line, bead, PR). Write `none` if empty.
* Triage findings: every follow-up, nit or gap that does not block the task's epic exit criterion, one line each (title, one-sentence detail, bead id if known). Do not create beads for them: the orchestrator files them as `--priority 4 --label triage --defer 2027-01-15`. Write `none` if empty.

Commit work in progress often.

## Reviewer

* Create reviewers in `worker` mode (or build mode on a host without it), not plan mode: plan mode blocks the scratch work, and `worker` denies `git stash` and `gh pr merge`. Make no edits, additions or deletions inside the worktree. Put scratch and the report under `mktemp` outside the repo. Run codemods only in report or check mode, or on a copy.
* Input is the PR URL: `gh pr view`, `gh pr diff`, and read whole modified files and repo conventions (AGENTS.md, .editorconfig). A diff alone is not enough. For a branch or commit, use `git diff <branch>...HEAD` or `git show <sha>`; for uncommitted work, `git diff`, `git diff --cached` and `git status --short`.
* Hunt bugs first (logic, guards, edge cases, security, swallowed errors, behavior changes), then fit to the codebase, then obvious performance problems. Review changed code only. Be certain before calling a bug and name the realistic scenario that triggers it; otherwise say "I'm not sure about X". Do not flag pre-existing code, hypothetical problems, or style violations that are the simplest option.
* Build your own adversarial vectors. Do not rely only on the author's tests or matrix.
* Run mutation checks in a copy: revert each new behavior and confirm a test fails.
* Read the PR's CI results (`gh pr checks <n>`) and the author's `pr-gate` table first. The table is stale unless its header names the PR head sha; re-run `pr-gate` only when it is missing or stale, and do not redo what it or CI already shows. Spend the time on mutation checks, precedent comparison and judgment. In round 2, re-check only what the fix touched.
* Run the author gates above that apply and are not covered by `pr-gate` or CI, and check the mergeable state. A failing or pending required check is a blocker unless shown unrelated. Conflicting or behind is a should-fix.
* Output is direct and matter-of-fact, with severity (not overstated) stated alongside its scenario, no flattery. Write the full report to the path named in your task. The first line of your final message is `VERDICT: APPROVE | CHANGES | BLOCK` (one of the three, nothing before it), then the questions block, then `Triage findings` (non-blocking nits and follow-ups, or `none`), then the path and a 5-line summary. A message without that first line is re-requested. Notifications are cut at roughly 4,000 characters.
