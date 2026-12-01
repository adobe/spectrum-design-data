# Copyright 2026 Adobe. All rights reserved.
#
# Pure check helpers for pr-gate.sh (sourced; tested by test.sh). Each prints
# one result line: "PASS", "WARN: ...", "FAIL: ...", or "skipped: ...".

# cli_version_result CHANGED VERSION TAGGED REQ_BASE REQ_HEAD VER_BASE LOCK_CHANGED BASE_TAGGED LAYOUT_BASE LAYOUT_HEAD
# CHANGED = non-test, non-markdown files changed under sdk/ (Cargo.lock aside).
# Rules: .ai/rules/orchestrated-work.md, "Author: CLI version".
cli_version_result() {
  local changed="$1" version="$2" tagged="$3" req_base="$4" req_head="$5" ver_base="$6" lock_changed="$7" base_tagged="$8" lay_base="$9" lay_head="${10}"
  if [ "$req_base" != "$req_head" ] && [ "$lay_base" = "$lay_head" ]; then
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
  if [ "$tagged" = 1 ]; then
    echo "FAIL: sdk/ source changed and $version is already tagged (design-data-cli@$version): if the change is CLI-visible, bump to the next patch in sdk/cli/Cargo.toml and sdk/Cargo.lock"; return
  fi
  echo "PASS ($version untagged)"
}

# cli_gate_row MERGE_BASE: gathers the inputs from git and prints the result line.
cli_gate_row() {
  local mb="$1" ver ver_base changed tagged=0 base_tagged=0 lock=0 rb rh lb lh
  git fetch -q origin 'refs/tags/design-data-cli@*:refs/tags/design-data-cli@*' 2>/dev/null \
    || { echo "skipped: git fetch of design-data-cli tags failed (no network?)"; return; }
  ver=$(sed -n 's/^version = "\(.*\)"/\1/p' sdk/cli/Cargo.toml | head -1)
  ver_base=$(git show "$mb:sdk/cli/Cargo.toml" 2>/dev/null | sed -n 's/^version = "\(.*\)"/\1/p' | head -1)
  [ -n "$ver" ] && [ -n "$ver_base" ] || { echo "skipped: cannot read sdk/cli/Cargo.toml version"; return; }
  changed=$(git diff --name-only "$mb" HEAD -- sdk ':(exclude)sdk/Cargo.lock' ':(exclude)**/tests/**' ':(exclude)**/test/**' ':(exclude)*.md')
  [ -n "$(git tag -l "design-data-cli@$ver")" ] && tagged=1
  [ -n "$(git tag -l "design-data-cli@$ver_base")" ] && base_tagged=1
  [ -n "$(git diff --name-only "$mb" HEAD -- sdk/Cargo.lock)" ] && lock=1
  rb=$(git show "$mb:packages/design-data/dataset.json" 2>/dev/null | jq -r '.requires.cli // ""')
  rh=$(jq -r '.requires.cli // ""' packages/design-data/dataset.json)
  lb=$(git show "$mb:packages/design-data/dataset.json" 2>/dev/null | jq -r '.layoutRevision // ""')
  lh=$(jq -r '.layoutRevision // ""' packages/design-data/dataset.json)
  cli_version_result "$changed" "$ver" "$tagged" "$rb" "$rh" "$ver_base" "$lock" "$base_tagged" "$lb" "$lh"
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

# pr_body_for_head BRANCH SHA: prints the PR body; rc 1 = gh failed, rc 2 = no PR found.
pr_body_for_head() {
  local out
  out=$(gh pr list --head "$1" --state open --json body -q '.[0].body // empty') || return 1
  if [ -z "$out" ]; then
    out=$(gh pr list --search "$2 is:pr is:open" --json body -q '.[0].body // empty') || return 1
  fi
  [ -n "$out" ] || return 2
  printf '%s\n' "$out"
}

# pick_cli_dir TARGET_DIR: print the dir holding the freshest design-data, if any.
pick_cli_dir() {
  local d="$1" best="" b
  for b in "$d/debug/design-data" "$d/release/design-data"; do
    [ -x "$b" ] || continue
    if [ -z "$best" ] || [ "$b" -nt "$best" ]; then best="$b"; fi
  done
  [ -n "$best" ] && dirname "$best"
  return 0
}
