#!/usr/bin/env bash
# Copyright 2026 Adobe. All rights reserved.
# Self-test: a commit that edits only .ai/rules (then runs `pnpm ai:sync`) must pass the
# pre-commit lint-staged task and leave `pnpm ai:check` green. Run: bash tools/pre-commit-check/test.sh
set -eu
root=$(cd "$(dirname "$0")/../.." && pwd)
tmp=$(mktemp -d)
trap 'git -C "$root" worktree remove --force "$tmp/wt" >/dev/null 2>&1; rm -rf "$tmp"' EXIT
git -C "$root" worktree add --detach "$tmp/wt" HEAD >/dev/null 2>&1
cd "$tmp/wt"
cp "$root/.lintstagedrc.js" .lintstagedrc.js
ln -s "$root/node_modules" node_modules
printf '\n- item with *emph* and _other_\n+ plus bullet\n\n| a | b |\n|--|--|\n| 1 | 2 |\n' >> .ai/rules/javascript.md
node .ai/scripts/sync.js >/dev/null && node .ai/scripts/inventory.js >/dev/null && node .ai/scripts/llms.js >/dev/null
git add -A .ai .cursor .github
git -c user.name=t -c user.email=t@example.com commit -q --no-verify -m "chore: scratch"
git reset -q --soft HEAD~1
node node_modules/lint-staged/bin/lint-staged.js >/dev/null 2>&1 || { echo "FAIL: lint-staged rejected the commit"; exit 1; }
node .ai/scripts/validate.js >/dev/null 2>&1 || { echo "FAIL: ai:check fails after the hook ran"; exit 1; }
echo "PASS: hook leaves generated rule copies in sync"
