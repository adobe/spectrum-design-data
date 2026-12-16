# Copyright 2026 Adobe. All rights reserved.
#
# Pure check helpers for pr-gate.sh (sourced; tested by test.sh). Each prints
# one result line: "PASS", "WARN: ...", "FAIL: ...", or "skipped: ...".

# cli_version_result CHANGED VERSION TAGGED REQ_BASE REQ_HEAD VER_BASE LOCK_CHANGED BASE_TAGGED LAYOUT_BASE LAYOUT_HEAD [REQ_TAGGED DS_OTHER]
# CHANGED = non-test, non-markdown, non-moon.yml files changed under sdk/ (Cargo.lock aside).
# A lone generated sdk/core/src/registry_data.rs counts as no CLI change.
# Rules: .ai/rules/orchestrated-work.md, "Author: CLI version".
# Release-time raise (exempt from the layoutRevision rule, precedent d32928fd2): REQ_TAGGED=1 (the new
# requires.cli has a design-data-cli tag), DS_OTHER=0 (dataset.json differs from base only in requires.cli),
# no sdk/ source change, layoutRevision unchanged, and the new value is higher than the old one.
cli_version_result() {
  local changed="$1" version="$2" tagged="$3" req_base="$4" req_head="$5" ver_base="$6" lock_changed="$7" base_tagged="$8" lay_base="$9" lay_head="${10}" req_tagged="${11:-0}" ds_other="${12:-1}"
  if [ "$req_base" != "$req_head" ] && [ "$lay_base" = "$lay_head" ] && ! {
    [ "$req_tagged" = 1 ] && [ "$ds_other" = 0 ] && [ -z "$changed" ] \
      && [ "$(printf '%s\n%s\n' "$req_base" "$req_head" | sort -V | tail -n1)" = "$req_head" ]; }; then
    echo "FAIL: requires.cli changed ($req_base -> $req_head) without a layoutRevision bump; per 'Author: CLI version' in orchestrated-work.md it is a release-time step"; return
  fi
  if [ "$version" != "$ver_base" ]; then
    if [ "$base_tagged" = 0 ]; then
      echo "FAIL: main is untagged: do not bump again ($ver_base has no design-data-cli tag; $ver_base -> $version)"; return
    fi
    if [ "$lock_changed" = 0 ]; then
      echo "FAIL: sdk/cli version changed to $version but sdk/Cargo.lock did not"; return
    fi
    echo "PASS (bumped $ver_base -> $version)"; return
  fi
  if [ -z "$changed" ]; then echo "PASS (no sdk source change)"; return; fi
  # sdk/core/src/registry_data.rs is generated from packages/design-data/registry (moon run sdk:codegen):
  # on its own it is data, not CLI behavior. Any other sdk source change makes it count again.
  if [ "$changed" = "sdk/core/src/registry_data.rs" ]; then
    echo "PASS (only generated sdk/core/src/registry_data.rs changed: data-only, no bump needed)"; return
  fi
  if [ "$tagged" = 1 ]; then
    echo "FAIL: sdk/ source changed and $version is already tagged (design-data-cli@$version): if the change is CLI-visible, bump to the next patch in sdk/cli/Cargo.toml and sdk/Cargo.lock"; return
  fi
  echo "PASS ($version untagged)"
}

# cli_gate_row MERGE_BASE: gathers the inputs from git and prints the result line.
# cli_changed_files MB: sdk files changed since MB that can alter CLI behavior. sdk/wasm-visual/moon.yml
# only wires the latency-budget env for pr-gate; any other moon.yml may change a CLI-visible task.
cli_changed_files() {
  git diff --name-only "$1" HEAD -- sdk ':(exclude)sdk/Cargo.lock' ':(exclude)**/tests/**' ':(exclude)**/test/**' ':(exclude)*.md' ':(exclude)sdk/wasm/**' ':(exclude)sdk/wasm-behavior/**' ':(exclude)sdk/wasm-visual/**'
}

cli_gate_row() {
  local mb="$1" ver ver_base changed tagged=0 base_tagged=0 lock=0 rb rh lb lh req_tagged=0 ds_other=1
  git fetch -q origin 'refs/tags/design-data-cli@*:refs/tags/design-data-cli@*' 2>/dev/null \
    || { echo "skipped: git fetch of design-data-cli tags failed (no network?)"; return; }
  ver=$(sed -n 's/^version = "\(.*\)"/\1/p' sdk/cli/Cargo.toml | head -1)
  ver_base=$(git show "$mb:sdk/cli/Cargo.toml" 2>/dev/null | sed -n 's/^version = "\(.*\)"/\1/p' | head -1)
  [ -n "$ver" ] && [ -n "$ver_base" ] || { echo "skipped: cannot read sdk/cli/Cargo.toml version"; return; }
  changed=$(cli_changed_files "$mb")
  [ -n "$(git tag -l "design-data-cli@$ver")" ] && tagged=1
  [ -n "$(git tag -l "design-data-cli@$ver_base")" ] && base_tagged=1
  [ -n "$(git diff --name-only "$mb" HEAD -- sdk/Cargo.lock)" ] && lock=1
  rb=$(git show "$mb:packages/design-data/dataset.json" 2>/dev/null | jq -r '.requires.cli // ""')
  rh=$(jq -r '.requires.cli // ""' packages/design-data/dataset.json)
  lb=$(git show "$mb:packages/design-data/dataset.json" 2>/dev/null | jq -r '.layoutRevision // ""')
  lh=$(jq -r '.layoutRevision // ""' packages/design-data/dataset.json)
  [ -n "$rh" ] && [ -n "$(git tag -l "design-data-cli@$rh")" ] && req_tagged=1
  [ "$(git show "$mb:packages/design-data/dataset.json" 2>/dev/null | jq -S 'del(.requires.cli)')" = "$(jq -S 'del(.requires.cli)' packages/design-data/dataset.json)" ] && ds_other=0
  cli_version_result "$changed" "$ver" "$tagged" "$rb" "$rh" "$ver_base" "$lock" "$base_tagged" "$lb" "$lh" "$req_tagged" "$ds_other"
}

# body_scan_result BODY: internal ids fail, unticked boxes warn.
body_scan_result() {
  local body="$1" tok hit=""
  while IFS= read -r tok; do
    tok=${tok%%.}
    case "$tok" in
      spectrum-design-data-*)
        [[ "$tok" =~ ^spectrum-design-data-[a-z0-9]{3,6}(\.[0-9]+)*$ && "${tok#spectrum-design-data-}" =~ [0-9] ]] && hit="$tok" ;;
      *) if [[ "$tok" =~ ^(qkj5|hd0g|p6ga|5m92|hzje)(\.[0-9a-z]+)+$ ]]; then hit="$tok"
         elif [[ "$tok" =~ ^A[0-9]{3}$ && "$tok" != A100 ]]; then hit="$tok"; fi ;;
    esac
    [ -n "$hit" ] && break
  done < <(tr -c 'A-Za-z0-9._#/-' '\n' <<<"$body")
  if [ -n "$hit" ]; then echo "FAIL: internal id in PR body ($hit): remove it (public repo)"; return; fi
  local warn=""
  grep -qE '^- \[[xX]\].*CLA' <<<"$body" || warn="CLA box unticked"
  grep -qE '^- \[[xX]\].*All new and existing tests passed' <<<"$body" || warn="${warn:+$warn; }'All new and existing tests passed' unticked"
  if [ -n "$warn" ]; then echo "WARN: $warn"; else echo "PASS"; fi
}

# body_fresh_result BODY PR_HEAD_SHA COUNTS LOCAL_HEAD: stale PR-body claims.
# The newest '### pr-gate <sha> vs <base>' (or old '### pr-gate (head <sha>)') header must be the PR head,
# and a quoted 'N of M CI targets affected' must equal COUNTS ("N of M", as this gate prints it; empty
# skips the count). FAIL only when LOCAL_HEAD is the PR head; with unpushed commits it is WARN (a false
# FAIL is worse than a missed catch). No PR head or no table is a skip or WARN, never FAIL.
body_fresh_result() {
  local body="$1" head="$2" counts="$3" local_head="${4:-$2}" sha q
  [ -n "$head" ] || { echo "skipped: no PR head sha (no PR yet or gh unavailable)"; return; }
  sha=$(sed -nE 's/^### pr-gate (\(head )?([0-9a-f]{7,40}).*/\2/p' <<<"$body" | tail -n1)
  [ -n "$sha" ] || { echo "WARN: no '### pr-gate <sha> vs <base>' table in the PR body"; return; }
  if [ "$local_head" != "$head" ]; then echo "WARN: local HEAD is not the PR head (unpushed commits): push first, cannot verify the PR body against the PR"; return; fi
  case "$head" in "$sha"*) ;; *) echo "FAIL: PR body table is for $sha but the PR head is ${head:0:9}: paste a fresh summary"; return ;; esac
  awk '/^### pr-gate (\(head )?[0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f]/{r=0;sep=0;in_=1;next} /^#+[[:space:]]/{in_=0} in_&&/^\|[-|:[:space:]]*$/{sep=1;next} in_&&sep&&/^\|/{r=1} END{exit !r}' <<<"$body" ||
    { echo "FAIL: PR body '### pr-gate $sha' heading has no table rows beneath it: paste the summary table"; return; }
  q=$(sed -nE 's/(^|.*[^0-9])([0-9]+ of [0-9]+) CI targets affected.*/\2/p' <<<"$body" | tail -n1)
  if [ -n "$counts" ] && [ -n "$q" ] && [ "$q" != "$counts" ]; then echo "FAIL: PR body quotes '$q CI targets affected' but the gate computes '$counts'"; return; fi
  echo "PASS"
}

# pr_for_head BRANCH SHA: prints the open PR's head sha on line 1, then its body; found by head ref,
# then by commit sha. rc 1 = gh failed, rc 2 = no PR found.
pr_for_head() {
  local out q='.[0] | select(.) | .headRefOid, (.body // "")'
  out=$(gh pr list --head "$1" --state open --json headRefOid,body -q "$q") || return 1
  if [ -z "$out" ]; then
    out=$(gh pr list --search "$2 is:pr is:open" --json headRefOid,body -q "$q") || return 1
  fi
  [ -n "$out" ] || return 2
  printf '%s\n' "$out"
}

# pick_cli_dir TARGET_DIR REPO_VER: print the dir of the freshest built design-data whose version is
# exactly REPO_VER (L-32: 0.64.3 is not 0.64.30), if any. A stale build is not picked.
pick_cli_dir() {
  local d="$1" want="$2" best="" b ver
  for b in "$d/debug/design-data" "$d/release/design-data"; do
    [ -x "$b" ] || continue
    ver=$("$b" --version 2>&1 | head -1)
    [ "${ver##* }" = "$want" ] || continue
    if [ -z "$best" ] || [ "$b" -nt "$best" ]; then best="$b"; fi
  done
  [ -n "$best" ] && dirname "$best"
  return 0
}

# Targets whose script runs sdk/target/debug/design-data (or CARGO_TARGET_DIR/debug, or DESIGN_DATA_CLI
# when set): they need a DEBUG build of the repo version. A release build does not satisfy them.
# Verified per script: moon.yml command, then the .github/scripts or tools file it runs.
CLI_BUILT_TARGETS="design-data:validate design-data:legacy-output design-data:roundtrip-verify tokens:validateDesignData tokens:verifyDesignDataSnapshot tokens:verifyLegacyRoundtrip tokens:verifyLegacyOutput root:test-swc-manifest-tokens root:test-ios-manifest-tokens root:test-react-spectrum-manifest-tokens root:test-platform-recipes-e2e root:test-studio-guide-examples root:validate-platform-recipes figma-spec-plugin:test ios-override-importer:test platform-usage:include-names-check platform-usage:include-names-check-react-spectrum platform-usage:include-names-check-ios"
# Targets that run a bare `design-data` from PATH (tools/platform-capture/adapters/storybook/storybook.test.mjs):
# a PATH binary of the repo version is enough. platform-usage:test runs with no CLI at all (neither list).
CLI_PATH_TARGETS="platform-capture:test"

# cli_debug_ok TARGET_DIR REPO_VER: print 1 when TARGET_DIR/debug/design-data reports exactly REPO_VER, else 0.
cli_debug_ok() {
  local b="$1/debug/design-data" ver=""
  [ -x "$b" ] && ver=$("$b" --version 2>&1 | head -1)
  if [ -n "$ver" ] && [ "${ver##* }" = "$2" ]; then echo 1; else echo 0; fi
}

# cli_missing_result TARGETS PATH_CLI PATH_VER REPO_VER [DEBUG_OK]: print one FAIL line when an affected
# CLI target has no CLI it can use, else nothing. DEBUG_OK=1 when the debug build matches REPO_VER.
cli_missing_result() {
  local t bhit="" phit=""
  for t in $CLI_BUILT_TARGETS; do
    grep -qx "$t" <<<"$1" && { bhit=$t; break; }
  done
  if [ -n "$bhit" ] && [ "${5:-0}" != 1 ]; then
    echo "FAIL: $bhit needs the repo CLI $4 built at sdk/target/debug (release builds do not count; PATH has ${2:-none} ${3:-}): (cd sdk && cargo build -p design-data-cli)"; return
  fi
  [ -n "$2" ] && [ "${3##* }" = "$4" ] && return 0
  for t in $CLI_PATH_TARGETS; do
    grep -qx "$t" <<<"$1" && { phit=$t; break; }
  done
  [ -n "$phit" ] || return 0
  echo "FAIL: $phit needs the repo CLI $4 and no built CLI is in the target dir; PATH has ${2:-none} ${3:-}: (cd sdk && cargo build -p design-data-cli)"
}

# sdk-wasm-visual:test latency flake. The test is "a scene solves within its latency budget"
# (sdk/wasm-visual/test/budget.test.mjs); it fails under local load and passes in CI.
LATENCY_TEST='a scene solves within its latency budget'

# latency_only OUTPUT: 0 when the failing tests in node --test output (spec or TAP) are exactly the latency test.
latency_only() {
  local names
  names=$(sed $'s/\x1b\\[[0-9;]*m//g' <<<"$1" \
    | sed -nE 's/^[[:space:]]*(✖|not ok [0-9]+ -) (.*)$/\2/p' \
    | sed -E 's/ \([0-9.]+ms\)$//; s/ # .*$//' | grep -v '^failing tests:$' | sort -u)
  [ "$names" = "$LATENCY_TEST" ]
}

# load_avg: 1-minute load average; PR_GATE_LOAD overrides it (tests).
load_avg() {
  [ -n "${PR_GATE_LOAD:-}" ] && { echo "$PR_GATE_LOAD"; return; }
  uptime | sed -E 's/.*load averages?: *//' | awk '{gsub(",","",$1); print $1}'
}

# wasm_visual_latency_row FIRST_OUTPUT RERUN_CMD...: prints the table row result.
# A failure that is not only the latency test stays a failure. Otherwise re-run once, then
# a second failure above load 8 is a flake row (non-failing); under load 8 it is a failure.
wasm_visual_latency_row() {
  local first="$1" second load; shift
  latency_only "$first" || { echo "FAIL"; return; }
  if second=$("$@" 2>&1 </dev/null); then echo "passed on re-run (latency flake)"; return; fi
  latency_only "$second" || { echo "FAIL"; return; }
  load=$(load_avg)
  if awk -v l="$load" 'BEGIN{exit !(l > 8)}'; then
    echo "latency flake (load $load), CI authoritative"
  else
    echo "FAIL: latency budget missed twice at load $load"
  fi
}

# wasm_visual_pass_row STATUS: the table row for a non-failed sdk-wasm-visual:test. Only a real run used the CI budget.
wasm_visual_pass_row() {
  case "$1" in
    passed) echo "passed (CI latency budget, CI=1 for this task)" ;;
    *) echo "$1 (task did not run: inputs unchanged or cached)" ;;
  esac
}

# moon_exit_code RC FLAKED NFAILED: moon's exit code is overridden to 0 only when a latency flake
# is the sole failure (no other requested target failed).
moon_exit_code() {
  if [ "$1" != 0 ] && [ "$2" = 1 ] && [ "$3" = 0 ]; then echo 0; else echo "$1"; fi
}
