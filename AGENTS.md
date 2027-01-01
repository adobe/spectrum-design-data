<!-- Copyright 2026 Adobe. All rights reserved. -->

# Agent Instructions

Canonical instructions for every AI tool in this repository. `CLAUDE.md` files only import the `AGENTS.md` next to them. Package-level `AGENTS.md` files add local commands; [docs/repo-index.md](docs/repo-index.md) lists every project with its audience and lifecycle.

Shared rules and skills live in `.ai/` (see [.ai/README.md](.ai/README.md)). Edit them there, then run `pnpm ai:sync`. Never edit `.github/instructions/`, `.cursor/rules/`, or the `.claude/`/`.cursor/` symlinks by hand.

## Repository Rules

* **pnpm\@10.17.1** only (never npm or yarn); **moon** for tasks (`moon run <project>:<task>`, `moon query projects`); **AVA** for JS tests; Node 22.22.0; ESM throughout.
* **Changesets**: `pnpm changeset` for every user-facing change. Body ≤ 20 lines; verify with `node tools/changeset-linter/src/cli.js check --fail-on-warnings`. Details: `.ai/rules/changesets.md`.
* **Conventional commits** (`type(scope): description`, `!` for breaking), enforced by commitlint.
* **Copyright**: every new file starts with `Copyright YYYY Adobe. All rights reserved.` (current year, language-appropriate comment style). License: Apache-2.0.
* **Code style**: 2-space indent, single quotes in docs examples, `const` over `let`, `async/await`. See `.ai/rules/javascript.md`.
* **Tests**: `moon run test` (all), `pnpm --filter <package> test` (one), `moon run sdk:test` (Rust).
* **GitHub**: use the `gh` CLI. Fill every section of `.github/PULL_REQUEST_TEMPLATE.md`; link issues and describe how you tested.
* **Layout**: `packages/` core libraries, `tools/` internal tooling, `docs/` sites and explorers, `sdk/` Rust workspace, `platforms/` incubating platform manifests.
* **Orchestrated work** (author or reviewer for an orchestrator): read `.ai/rules/orchestrated-work.md`; prompt templates are in `.ai/prompts/`.

## Maintainer Workflows

The rest of this file covers maintainer tooling (Beads, Scout, Jira, session close). It isn't needed to contribute to a package.

### Issue tracking

This project uses **bd** (beads) for issue tracking. Run `bd prime` for full workflow context and commands.

### Quick Reference

```bash
bd ready              # Find available work
bd show <id>          # View issue details
bd update <id> --claim  # Claim work atomically
bd close <id>         # Complete work
bd dolt push          # Push beads data to remote
```

## Rules

* Track tasks in `bd`, not in TodoWrite, TaskCreate, or markdown TODO lists
* Run `bd prime` for detailed command reference and session close protocol
* Save persistent project knowledge with `bd remember`, not in MEMORY.md files

## Non-Interactive Shell Commands

Agents can't answer prompts, so pass the flag that prevents one: `-o BatchMode=yes` for `ssh` and `scp`, `HOMEBREW_NO_AUTO_UPDATE=1` for `brew`. Use `-f` with `cp`, `mv` or `rm` only on files you mean to overwrite or delete.

## Session Completion

Commit, push, or run `bd dolt push` only when the user or your orchestrator asked for it. Before you finish:

1. Create beads for remaining work, and update the status of the ones you worked on.
2. If code changed, run the tests and linters for it.
3. Report what changed, what you ran, and anything not yet committed or pushed.

## Jira Initiative Tracking

Beads sync to Jira (`DNA` project) weekly. Use the `beads-jira-sync` skill (`.ai/skills/beads-jira-sync/SKILL.md`) for the sync, initiative labels, the initiative list, and key lookups.

* Only **Epics** link to Initiatives, through the `initiative:DNA-XXXX` label, one per epic. Create new beads with `--parent <epic>` so work rolls up to an initiative; environment and personal-tooling tasks are exempt. The sync reports closed work with no initiative.
* Ad hoc Jira work uses the `corp-jira` MCP server tools.

## Code Intelligence (MCP)

`.mcp.json` configures Scout, Ferrograph, tuiwright, design-data, figma, and corp-jira.

* **Scout**: semantic search and cross-package references for the whole repo. Run `memory_search` before `investigate`, and `memory_write` after durable findings. If a Scout tool isn't listed, load it through tool discovery (for example `select:mcp__scout__review_pr`); use the Scout CLI only if that fails.
* **Ferrograph**: exact call graph, blast radius, and dead code for `sdk/` Rust only. Its index is at `sdk/.ferrograph`; `cd sdk` before using the CLI.
* Rust structural questions go to Ferrograph; everything else goes to Scout.
* **Worktrees** (`../sdd-<topic>`): MCP servers are bound to the directory they started in.
  * Start the agent in the worktree, and Ferrograph builds `sdk/.ferrograph` there on first launch (about 5 seconds).
  * An agent that moves into a worktree later keeps talking to the original checkout. Run `ferrograph index --output .ferrograph` in the worktree's `sdk/` and use the CLI (`ferrograph callers`, `blast`), or restart the agent there.
  * Scout attaches a worktree on its own as an overlay of the main checkout. Its default repository is still the one the server started in, so pass `repo` with the worktree path on every Scout call, or you read the main checkout's files.
* **corp-jira** needs a local `adobe-mcp-servers` checkout; its path in `.mcp.json` is machine-specific.

## Render comparison harness

For any change that can move a rendered pixel, scene value or spec-sheet row (recipes, relationships, tokens, components, the render engine), run `node tools/render-compare/render-compare.mjs --changed` from the repo root instead of comparing BASE and PR by hand, and quote its summary. It does not cover slot fills of non-collection slots, table, `behavior test` or `validate`. Details: [tools/render-compare/README.md](tools/render-compare/README.md).
