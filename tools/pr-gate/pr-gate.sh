#!/usr/bin/env bash
# Copyright 2026 Adobe. All rights reserved.
#
# pr-gate: run, locally, the CI checks that your branch's changes affect.
#
# It runs `moon ci` on the targets from .github/ci-targets.json (the same list
# the CI workflow uses), limited to the ones moon finds affected between the
# merge base with origin/main and HEAD. It then repeats two checks CI runs
# outside moon: the committed legacy output check (only when design-data:legacy-output
# is affected; CI always runs it), the changeset linter and check-data-bump,
# the CLI Cargo version / requires.cli check, a PR body scan (internal ids fail, unticked
# CLA / tests boxes warn) and a PR body freshness check (FAIL when the '### pr-gate <sha>' header is
# not the PR head or the quoted 'N of M CI targets affected' differs; skipped without a PR or gh).
# All in checks.sh, tested by test.sh.
# --list skips the clean-tree check; mode-only changes never count as dirty.
#
# Usage: tools/pr-gate/pr-gate.sh [--list] [--base REF] [--render-compare]
#   --list            print the affected CI targets and exit (fast, no build)
#   --base REF        compare against REF instead of origin/main
#   --render-compare  also run tools/render-compare --changed (slow, advisory)
#
# Commit first: moon compares commits, so uncommitted changes are not checked.
# The last lines are a summary to paste into the PR body.

set -uo pipefail
# shellcheck source=checks.sh
. "$(dirname "${BASH_SOURCE[0]}")/checks.sh"

base_ref="origin/main"
list_only=0
render_compare=0
while [ $# -gt 0 ]; do
  case "$1" in
    --list) list_only=1 ;;
    --base) base_ref="$2"; shift ;;
    --render-compare) render_compare=1 ;;
    -h|--help) sed -n '4,18p' "$0"; exit 0 ;;
    *) echo "pr-gate: unknown option $1" >&2; exit 2 ;;
  esac
  shift
done

root=$(git rev-parse --show-toplevel) || exit 2
cd "$root" || exit 2

fail() { echo "pr-gate: $*" >&2; exit 2; }

# Prefer the built CLI of the repo version over a stale installed one (brew design-data breaks platform-capture:test).
repo_ver=$(sed -n 's/^version = "\(.*\)"/\1/p' sdk/cli/Cargo.toml | head -1)
tdir=${CARGO_TARGET_DIR:-$root/sdk/target}
cli_dir=$(pick_cli_dir "$tdir" "$repo_ver")
debug_ok=$(cli_debug_ok "$tdir" "$repo_ver")
if [ -n "$cli_dir" ]; then PATH="$cli_dir:$PATH"; export PATH; fi
path_cli=$(command -v design-data || true)
path_ver=""; [ -n "$path_cli" ] && path_ver=$("$path_cli" --version 2>&1 | head -1)
if [ -n "$cli_dir" ]; then
  cli_row="$cli_dir/design-data ($path_ver)"
  echo "pr-gate: design-data CLI $cli_row"
else
  echo "pr-gate: design-data CLI ${path_cli:-none} ($path_ver), no built CLI $repo_ver in target dir; repo CLI $repo_ver"
  cli_row="WARN: no built CLI $repo_ver in target dir; PATH binary ${path_cli:-none} ($path_ver) vs repo CLI $repo_ver: (cd sdk && cargo build -p design-data-cli)"
fi

if [ "$list_only" = 0 ]; then
  [ -z "$(git -c core.fileMode=false status --porcelain --untracked-files=no)" ] \
    || fail "uncommitted changes: commit them first (moon only sees commits)."
fi

if [ "$base_ref" = "origin/main" ]; then git fetch -q origin main || fail "git fetch failed"; fi
merge_base=$(git merge-base "$base_ref" HEAD) || fail "no merge base with $base_ref"
head_sha=$(git rev-parse HEAD)

# Affected CI targets = moon's affected tasks that are also in ci-targets.json.
ci_list=$(jq -r '.node[], .rust[], .rustIntegration[], .rustStudio[]' .github/ci-targets.json | sort)
affected_list=$(MOON_BASE="$merge_base" MOON_HEAD="$head_sha" \
  moon query tasks --affected 2>/dev/null | jq -r '(.options.affected.tasks // {}) | keys[]' | sort) \
  || fail "moon query failed"
targets=$(comm -12 <(echo "$affected_list") <(echo "$ci_list"))
all_count="$(echo "$targets" | grep -c .) of $(echo "$ci_list" | grep -c .)"
# PR_GATE_ONLY="a:b c:d" narrows the run to those targets (they must be affected).
if [ -n "${PR_GATE_ONLY:-}" ]; then
  targets=$(comm -12 <(echo "$targets") <(tr ' ' '\n' <<<"$PR_GATE_ONLY" | sort))
fi

echo "pr-gate: base $(git rev-parse --short "$merge_base") ($base_ref), head $(git rev-parse --short HEAD)"
echo "pr-gate: $(echo "$targets" | grep -c .) of $(echo "$ci_list" | grep -c .) CI targets affected:"
echo "$targets" | sed 's/^/  /'
[ "$list_only" = 1 ] && exit 0
missing=$(cli_missing_result "$targets" "$path_cli" "$path_ver" "$repo_ver" "$debug_ok")

# moon tasks call ../../sdk/target/debug/design-data. When CARGO_TARGET_DIR
# points elsewhere, link sdk/target to it, or those tasks run a missing or stale binary.
moon_log=
linked=0
cleanup() {
  [ -n "$moon_log" ] && rm -f "$moon_log"
  [ "$linked" = 1 ] && [ -L sdk/target ] && rm -f sdk/target
  return 0
}
trap cleanup EXIT
trap 'exit 130' INT TERM

if [ -n "${CARGO_TARGET_DIR:-}" ]; then
  # Absolute, physical, no trailing slash (a relative path would dangle from sdk/).
  mkdir -p "$CARGO_TARGET_DIR" || fail "cannot create CARGO_TARGET_DIR=$CARGO_TARGET_DIR"
  ctd=$(cd "$CARGO_TARGET_DIR" && pwd -P) || fail "cannot resolve CARGO_TARGET_DIR=$CARGO_TARGET_DIR"
  if [ ! -e sdk/target ] && [ ! -L sdk/target ]; then
    ln -s "$ctd" sdk/target && linked=1
    echo "pr-gate: linked sdk/target -> $ctd"
  elif [ -L sdk/target ]; then
    [ "$(cd sdk/target 2>/dev/null && pwd -P)" = "$ctd" ] \
      || fail "sdk/target links to $(readlink sdk/target), not CARGO_TARGET_DIR=$ctd"
  elif [ ! -d sdk/target/debug ] && [ ! -d sdk/target/release ]; then
    # cargo nextest leaves sdk/target/nextest even with CARGO_TARGET_DIR set.
    st=$(cd sdk/target && pwd -P) || fail "cannot resolve sdk/target"
    case "$ctd/" in "$st/"*) fail "CARGO_TARGET_DIR=$ctd is sdk/target or inside it ($st): move it elsewhere." ;; esac
    case "$st/" in "$ctd/"*) fail "sdk/target ($st) is inside CARGO_TARGET_DIR=$ctd: cannot move it into itself." ;; esac
    dest="$ctd/nextest-from-worktree.$$"
    [ ! -e "$dest" ] || fail "$dest already exists"
    mkdir "$dest" && cp -R sdk/target/. "$dest/" && diff -rq sdk/target "$dest" >/dev/null \
      || fail "could not copy sdk/target to $dest; sdk/target left in place."
    rm -rf sdk/target
    ln -s "$ctd" sdk/target && linked=1
    [ "$(cd sdk/target 2>/dev/null && pwd -P)" = "$ctd" ] || fail "sdk/target link to $ctd does not resolve"
    echo "pr-gate: moved sdk/target (no debug/ or release/) into $dest; linked sdk/target -> $ctd"
  else
    fail "sdk/target is a real directory but CARGO_TARGET_DIR=$CARGO_TARGET_DIR: moon tasks would use a stale binary. Remove one of them."
  fi
  CARGO_TARGET_DIR=$ctd
  export CARGO_TARGET_DIR
fi

if [ ! -d node_modules ]; then
  echo "pr-gate: no node_modules: running pnpm install --frozen-lockfile"
  pnpm install --frozen-lockfile || fail "pnpm install failed"
  chmod 644 tools/design-data-mcp/src/cli.js 2>/dev/null || true
fi

if echo "$targets" | grep -qx 'sdk:test' && ! command -v cargo-nextest >/dev/null; then
  fail "sdk:test is affected and needs cargo-nextest (CI uses 0.9.114): cargo install cargo-nextest --locked"
fi

check=${CARGO_TARGET_DIR:-$root/sdk/target}; while [ ! -e "$check" ]; do check=$(dirname "$check"); done
free_gb=$(df -g "$check" | awk 'NR==2 {print $4}')
[ "${free_gb:-0}" -ge 15 ] || fail "only ${free_gb} GB free on $(df "$check" | awk 'NR==2 {print $1}') (volume of $check); need 15."

declare -a rows
declare -a failed_targets
status=0

rows+=("| design-data CLI | $cli_row |")
if [ -n "${missing:-}" ]; then
  printf '| Check | Result |\n|---|---|\n| design-data CLI | %s |\n' "$missing"
  exit 1
fi

if [ -n "$targets" ]; then
  start=$(date +%s)
  moon_log=$(mktemp)
  # shellcheck disable=SC2086
  # sdk-wasm-visual:test turns this into CI=1 for its own process only (CI's 4 ms scene budget).
  PR_GATE_CI_BUDGET=1 WASM_NO_OPT=1 moon ci $targets --base "$merge_base" --head "$head_sha" 2>&1 | tee "$moon_log"
  moon_rc=${PIPESTATUS[0]}
  mins=$(( ($(date +%s) - start) / 60 ))
  # One row per requested target, from moon's report (labels look like RunTask(a:b)).
  report=.moon/cache/ciReport.json
  flaked=0
  if [ -f "$report" ]; then
    while IFS=$'\t' read -r t st; do
      echo "$targets" | grep -qx "$t" || continue
      case "$st" in
        passed|cached|skipped|"")
          if [ "$t" = sdk-wasm-visual:test ]; then rows+=("| $t | $(wasm_visual_pass_row "$st") |"); else rows+=("| $t | $st |"); fi ;;
        *)
          if [ "$t" = sdk-wasm-visual:test ]; then
            plain=$(sed $'s/\x1b\\[[0-9;]*m//g' "$moon_log")
            block=$(awk -v t="$t" 'index($1,"▮") == 1 && $2 == t && $3 ~ /^\(/ {n++; next} n == 1 {print}' <<<"$plain")
            res=$(PR_GATE_CI_BUDGET=1 wasm_visual_latency_row "$block" moon run "$t")
            rows+=("| $t | $res |")
            case "$res" in FAIL*) ;; *) flaked=1; continue ;; esac
          else
            rows+=("| $t | $st |")
          fi
          failed_targets+=("$t") ;;
      esac
    done < <(jq -r '.actions[] | select(.label | startswith("RunTask(")) | [(.label | ltrimstr("RunTask(") | rtrimstr(")")), .status] | @tsv' "$report" 2>/dev/null)
  fi
  # A latency flake on sdk-wasm-visual:test is the only failure: moon's non-zero exit is not ours.
  moon_rc=$(moon_exit_code "$moon_rc" "$flaked" "${#failed_targets[@]}")
  if [ "$moon_rc" = 0 ]; then rows+=("| moon ci ($mins min) | PASS |"); else rows+=("| moon ci ($mins min) | FAIL (exit $moon_rc) |"); status=1; fi
fi

# CI's extra step: legacy-output must leave packages/tokens/src unchanged.
if echo "$targets" | grep -qx 'design-data:legacy-output'; then
  if [ -n "$(git status --porcelain -- packages/tokens/src)" ]; then
    git diff --stat -- packages/tokens/src
    rows+=("| legacy output unchanged | FAIL: packages/tokens/src changed (add \"excludeFromLegacy\": true, or fix). Review, then git checkout -- packages/tokens/src |")
    status=1
  else
    rows+=("| legacy output unchanged | PASS |")
  fi
else
  rows+=("| legacy output unchanged | skipped (design-data:legacy-output not affected; CI always runs it) |")
fi

# Lint Changesets workflow.
if node tools/changeset-linter/src/cli.js check --fail-on-warnings; then
  rows+=("| changeset linter | PASS |")
else
  rows+=("| changeset linter | FAIL |"); status=1
fi

# Lint Changesets workflow: check-data-bump.
if node tools/changeset-linter/src/cli.js check-data-bump --base "$base_ref"; then
  rows+=("| changeset check-data-bump | PASS |")
else
  rows+=("| changeset check-data-bump | FAIL |"); status=1
fi

# CLI Cargo version and requires.cli (rules: orchestrated-work.md, "Author: CLI version").
res=$(cli_gate_row "$merge_base")
rows+=("| CLI version / requires.cli | $res |")
case "$res" in FAIL*) status=1 ;; esac

# PR body checks; the PR is found by head ref, then by head sha. Its first output line is the PR head sha.
pr_info=$(pr_for_head "$(git rev-parse --abbrev-ref HEAD)" "$head_sha"); rc=$?
case $rc in
  0) pr_head=$(head -n1 <<<"$pr_info"); pr_body=$(tail -n +2 <<<"$pr_info")
     res=$(body_scan_result "$pr_body")
     # PR_GATE_ONLY narrows $targets, so the quoted count cannot be compared then.
     fresh=$(body_fresh_result "$pr_body" "$pr_head" "$([ -n "${PR_GATE_ONLY:-}" ] || echo "$all_count")" "$head_sha") ;;
  2) res="skipped: no PR yet"; fresh=$res ;;
  *) res="skipped: gh unavailable"; fresh=$res ;;
esac
rows+=("| PR body scan | $res |")
rows+=("| PR body freshness | $fresh |")
case "$res $fresh" in *FAIL*) status=1 ;; esac

# Render compare workflow (advisory in CI).
if [ "$render_compare" = 1 ]; then
  node tools/render-compare/render-compare.mjs --changed
  case $? in
    0) rows+=("| render-compare --changed (advisory) | PASS |") ;;
    2) rows+=("| render-compare --changed (advisory) | VACUOUS (expected for a new component; run neighbors) |") ;;
    *) rows+=("| render-compare --changed (advisory) | DIFF |") ;;
  esac
fi

echo
echo "### pr-gate $(git rev-parse --short HEAD) vs $(git rev-parse --short "$merge_base")"
echo
echo "| Check | Result |"
echo "|---|---|"
for r in "${rows[@]+"${rows[@]}"}"; do echo "$r"; done
echo
for t in "${failed_targets[@]+"${failed_targets[@]}"}"; do
  echo "#### $t: error lines (up to 20)"
  echo
  echo '```'
  plain=$(sed $'s/\x1b\\[[0-9;]*m//g' "$moon_log")
  # moon prints a "▮▮▮▮ <target> (hash)" header, the task output, then a closing header.
  block=$(awk -v t="$t" 'index($1,"▮") == 1 && $2 == t && $3 ~ /^\(/ {n++; next} n == 1 {print}' <<<"$plain")
  errs=$(grep -iE 'error|fail|×' <<<"$block" | head -20)
  [ -n "$errs" ] || errs=$(grep -vE '^[[:space:]]*$' <<<"$block" | tail -20)
  [ -n "$errs" ] || errs=$(grep -E "(^|[^[:alnum:]_:-])$t([^[:alnum:]_-]|\$)" <<<"$plain" | grep -i 'error' | head -20)
  [ -n "$errs" ] || errs=$(grep -i 'error' <<<"$plain" | head -20)
  echo "$errs"
  echo '```'
  job=Node; case "$t" in sdk:*) job=Rust ;; esac
  jq -e --arg t "$t" '.rustIntegration | index($t)' .github/ci-targets.json >/dev/null && job="Rust integration"
  jq -e --arg t "$t" '.rustStudio | index($t)' .github/ci-targets.json >/dev/null && job="Rust (Studio)"
  echo "CI job: $job (\`moon ci $t\`); reproduce with \`moon run $t\`, full log: \`gh run view <run> --log-failed\`."
  echo
done

echo "Not covered: CLI minimum gate, release-only checks, Figma comparison, load-sensitive timeouts, render-compare (advisory, opt-in via --render-compare)."
exit "$status"
