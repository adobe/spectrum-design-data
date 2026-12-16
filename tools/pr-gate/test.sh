#!/usr/bin/env bash
# Copyright 2026 Adobe. All rights reserved.
# Self-test for tools/pr-gate/checks.sh. Ids in fixtures are fake.
# Not hooked into moon/CI: that needs a moon project plus an entry in .github/ci-targets.json.
set -u
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
. "$here/checks.sh"
n=0; bad=0
expect() { # name want-prefix got (an empty want matches only empty output)
  n=$((n+1))
  if [ -z "$2" ]; then
    [ -z "$3" ] || { bad=$((bad+1)); echo "FAIL $1: want empty got '$3'"; }
    return
  fi
  case "$3" in "$2"*) ;; *) bad=$((bad+1)); echo "FAIL $1: want '$2…' got '$3'" ;; esac
}
# cli_version_result CHANGED VERSION TAGGED REQ_B REQ_H VER_B LOCK BASE_TAGGED LAY_B LAY_H
c() { cli_version_result "$@"; }
expect cli-nochange "PASS (no sdk source" "$(c "" 0.63.11 1 0.63.10 0.63.10 0.63.11 0 1 5 5)"
expect cli-tagged "FAIL: sdk/ source changed and" "$(c sdk/core/src/a.rs 0.63.11 1 0.63.10 0.63.10 0.63.11 0 1 5 5)"
expect cli-registry-only "PASS (only generated" "$(c sdk/core/src/registry_data.rs 0.63.11 1 0.63.10 0.63.10 0.63.11 0 1 5 5)"
expect cli-registry-plus-src "FAIL: sdk/ source changed and" "$(c $'sdk/core/src/registry_data.rs\nsdk/core/src/behavior.rs' 0.63.11 1 0.63.10 0.63.10 0.63.11 0 1 5 5)"
expect cli-untagged "PASS (0.63.12 untagged" "$(c sdk/core/src/a.rs 0.63.12 0 0.63.10 0.63.10 0.63.12 0 0 5 5)"
expect cli-bump-ok "PASS (bumped" "$(c sdk/core/src/a.rs 0.63.12 0 0.63.10 0.63.10 0.63.11 1 1 5 5)"
expect cli-nolock "FAIL: sdk/cli version changed" "$(c sdk/cli/src/a.rs 0.63.12 0 0.63.10 0.63.10 0.63.11 0 1 5 5)"
expect cli-double-bump "FAIL: main is untagged: do not bump again" "$(c sdk/cli/src/a.rs 0.63.12 0 0.63.10 0.63.10 0.63.11 1 0 5 5)"
expect cli-requires-fail "FAIL: requires.cli changed" "$(c "" 0.63.11 1 0.63.10 0.63.11 0.63.11 0 1 5 5)"
expect cli-requires-layout-ok "PASS" "$(c sdk/cli/src/a.rs 0.63.12 0 0.63.10 0.63.12 0.63.11 1 1 5 6)"
expect cli-requires-release "PASS (no sdk source" "$(c "" 0.63.11 1 0.63.10 0.63.11 0.63.11 0 1 5 5 1 0)"
expect cli-requires-release-untagged "FAIL: requires.cli changed" "$(c "" 0.63.11 1 0.63.10 0.63.11 0.63.11 0 1 5 5 0 0)"
expect cli-requires-release-other-data "FAIL: requires.cli changed" "$(c "" 0.63.11 1 0.63.10 0.63.11 0.63.11 0 1 5 5 1 1)"
expect cli-requires-release-sdk "FAIL: requires.cli changed" "$(c sdk/core/src/a.rs 0.63.11 1 0.63.10 0.63.11 0.63.11 0 1 5 5 1 0)"
expect cli-requires-lowered "FAIL: requires.cli changed" "$(c "" 0.63.11 1 0.63.11 0.63.10 0.63.11 0 1 5 5 1 0)"

ok=$'- [x] I have signed the CLA\n- [x] All new and existing tests passed.'
expect body-ok PASS "$(body_scan_result "$ok")"
expect body-bead "FAIL: internal id" "$(body_scan_result "$ok"$'\nsee spectrum-design-data-zz9x1.')"
expect body-bead-sub "FAIL: internal id" "$(body_scan_result "$ok"$'\nsee spectrum-design-data-zz9x1.4')"
expect body-qkj "FAIL: internal id" "$(body_scan_result "$ok"$'\nfixes qkj5.99 here')"
expect body-decision "FAIL: internal id" "$(body_scan_result "$ok"$'\ndecision A987.')"
expect body-fp-hash PASS "$(body_scan_result "$ok"$'\nsee #A123 and issue A100 GPUs')"
expect body-fp-pkgs PASS "$(body_scan_result "$ok"$'\nspectrum-design-data-explorer, spectrum-design-data-mcp, spectrum-design-data-studio-data')"
expect body-nocla "WARN: CLA" "$(body_scan_result '- [ ] CLA'$'\n- [x] All new and existing tests passed')"
expect body-notests "WARN: 'All new" "$(body_scan_result '- [x] CLA'$'\n- [ ] All new and existing tests passed')"

H=0123456789abcdef0123456789abcdef01234567
tb() { printf '%s\n### pr-gate %s vs 89abcde\n%s\n| c | r |\n|---|---|\n| row | PASS |\n' "$ok" "$1" "${2:-}"; }
expect fresh-match PASS "$(body_fresh_result "$(tb 0123456)" $H "3 of 40")"
expect fresh-stale "FAIL: PR body table is for 1111111" "$(body_fresh_result "$(tb 1111111)" $H "3 of 40")"
expect fresh-count-mismatch "FAIL: PR body quotes '2 of 40" "$(body_fresh_result "$(tb 0123456 'pr-gate: 2 of 40 CI targets affected:')" $H "3 of 40")"
expect fresh-count-match PASS "$(body_fresh_result "$(tb 0123456 'pr-gate: 3 of 40 CI targets affected:')" $H "3 of 40")"
expect fresh-count-col0 "FAIL: PR body quotes '2 of 40" "$(body_fresh_result "$(tb 0123456 '2 of 40 CI targets affected')" $H "3 of 40")"
expect fresh-count-skipped PASS "$(body_fresh_result "$(tb 0123456 '2 of 40 CI targets affected')" $H "")"
expect fresh-no-pr "skipped: no PR head" "$(body_fresh_result "$(tb 0123456)" "" "3 of 40")"
expect fresh-heading-only "FAIL: PR body '### pr-gate 0123456' heading has no table rows" "$(body_fresh_result "$ok"$'\n### pr-gate 0123456 vs 89abcde\n' $H "3 of 40")"
expect fresh-heading-only-old "FAIL: PR body '### pr-gate 0123456' heading has no table rows" "$(body_fresh_result "$ok"$'\n### pr-gate (head 0123456)' $H "3 of 40")"
expect fresh-row-in-later-section "FAIL: PR body '### pr-gate 0123456' heading has no table rows" "$(body_fresh_result "$ok"$'\n### pr-gate 0123456 vs 89abcde\n\n### Other\n| a | b |\n|---|---|\n| c | d |' $H "3 of 40")"
expect fresh-row-under-h2 "FAIL: PR body '### pr-gate 0123456' heading has no table rows" "$(body_fresh_result "$ok"$'\n### pr-gate 0123456 vs 89abcde\n\n## Checklist\n| a | b |\n|---|---|\n| c | d |' $H "3 of 40")"
expect fresh-two-headings "FAIL: PR body '### pr-gate 0123456' heading has no table rows" "$(body_fresh_result "$ok"$'\n### pr-gate 1111111 vs 89abcde\n| c | r |\n|---|---|\n| r | PASS |\n### pr-gate 0123456 vs 89abcde\n' $H "3 of 40")"
expect fresh-separator-only "FAIL: PR body '### pr-gate 0123456' heading has no table rows" "$(body_fresh_result "$ok"$'\n### pr-gate 0123456 vs 89abcde\n|---|:--:|\n' $H "3 of 40")"
expect fresh-header-sep-only "FAIL: PR body '### pr-gate 0123456' heading has no table rows" "$(body_fresh_result "$ok"$'\n### pr-gate 0123456 vs 89abcde\n| Check | Result |\n|---|---|\n' $H "3 of 40")"
expect fresh-unpushed-heading-only "WARN: local HEAD is not the PR head" "$(body_fresh_result "$ok"$'\n### pr-gate 0123456 vs 89abcde\n' $H "3 of 40" fedcba9)"
expect fresh-two-headings-header-only "FAIL: PR body '### pr-gate 0123456' heading has no table rows" "$(body_fresh_result "$ok"$'\n### pr-gate 1111111 vs 89abcde\n| c | r |\n|---|---|\n| r | PASS |\n### pr-gate 0123456 vs 89abcde\n| c | r |\n' $H "3 of 40")"
expect fresh-no-table "WARN: no '### pr-gate" "$(body_fresh_result "$ok" $H "3 of 40")"
expect fresh-unpushed "WARN: local HEAD is not the PR head" "$(body_fresh_result "$(tb 1111111)" $H "3 of 40" fedcba9)"
expect fresh-old-header PASS "$(body_fresh_result "$ok"$'\n### pr-gate (head 0123456)\n| c | r |\n|---|---|\n| r | PASS |' $H "3 of 40")"
expect fresh-old-header-stale "FAIL: PR body table is for 1111111" "$(body_fresh_result "$ok"$'\n### pr-gate (head 1111111)\n| c | r |\n|---|---|\n| r | PASS |' $H "3 of 40")"

# pr_for_head with a fake gh: found by branch, found only by sha, none, failing.
fb=$(mktemp -d)
cat >"$fb/gh" <<'G'
#!/usr/bin/env bash
case "$*" in
  *"--head other"*) [ "${FAKE_GH:-}" = fail ] && exit 1; exit 0 ;;
  *"--head main"*) printf '%s\n%s\n%b\n' 0123456789abcdef0123456789abcdef01234567 '### pr-gate 1111111 vs 89abcde' '| c | r |\n|---|---|\n| r | PASS |' ;;
  *"--search"*) if [ "${FAKE_GH:-}" = sha ]; then printf '%s\n%s\n' 0123456789abcdef0123456789abcdef01234567 'sha body'; fi ;;
esac
G
chmod +x "$fb/gh"
out=$(PATH="$fb:$PATH" pr_for_head main abc); expect prfor-branch "0123456789abcdef0123456789abcdef01234567"$'\n### pr-gate 1111111 vs 89abcde' "$out"
out=$(FAKE_GH=sha PATH="$fb:$PATH" pr_for_head other abc); expect prfor-sha-fallback "0123456789abcdef0123456789abcdef01234567"$'\nsha body' "$out"
PATH="$fb:$PATH" pr_for_head other abc >/dev/null; expect prfor-none 2 "$?"
FAKE_GH=fail PATH="$fb:$PATH" pr_for_head other abc >/dev/null; expect prfor-gh-fail 1 "$?"
info=$(PATH="$fb:$PATH" pr_for_head main abc)
expect prfor-e2e-fresh "FAIL: PR body table is for" "$(body_fresh_result "$(tail -n +2 <<<"$info")" "$(head -n1 <<<"$info")" "3 of 40" "$(head -n1 <<<"$info")")"
rm -rf "$fb"

t=$(mktemp -d); mkdir -p "$t/debug" "$t/release"
expect pick-none "" "$(pick_cli_dir "$t" 0.63.21)"
printf '#!/bin/sh\necho "design-data 0.63.21"\n' >"$t/debug/design-data"; chmod +x "$t/debug/design-data"
expect pick-debug "$t/debug" "$(pick_cli_dir "$t" 0.63.21)"
cp "$t/debug/design-data" "$t/release/design-data"; touch -t 203001010000 "$t/release/design-data"
expect pick-newer "$t/release" "$(pick_cli_dir "$t" 0.63.21)"
expect pick-stale-built "" "$(pick_cli_dir "$t" 0.63.22)"
printf '#!/bin/sh\necho "design-data 0.64.30"\n' >"$t/release/design-data"; touch -t 203001010000 "$t/release/design-data"
expect pick-prefix-pair "" "$(pick_cli_dir "$t" 0.64.3)"
printf '#!/bin/sh\necho "design-data 0.64.3"\n' >"$t/debug/design-data"; chmod +x "$t/debug/design-data"
expect pick-prefix-exact "$t/debug" "$(pick_cli_dir "$t" 0.64.3)"
expect pick-prefix-other "$t/release" "$(pick_cli_dir "$t" 0.64.30)"
rm -f "$t/debug/design-data" "$t/release/design-data"

expect miss-stops "FAIL: platform-capture:test needs the repo CLI 0.63.21" "$(cli_missing_result $'a:b\nplatform-capture:test' /x/design-data 'design-data 0.63.16' 0.63.21)"
expect miss-none "FAIL: platform-capture:test needs" "$(cli_missing_result platform-capture:test "" "" 0.63.21)"
expect miss-ok "" "$(cli_missing_result platform-capture:test /x/design-data 'design-data 0.63.21' 0.63.21)"
expect miss-unaffected "" "$(cli_missing_result a:b /x/design-data 'design-data 0.63.16' 0.63.21)"
expect miss-prefix "FAIL: platform-capture:test needs" "$(cli_missing_result platform-capture:test /x/design-data 'design-data 0.63.26' 0.63.2)"
expect miss-prerelease "FAIL: platform-capture:test needs" "$(cli_missing_result platform-capture:test /x/design-data 'design-data 0.63.26-beta.1' 0.63.26)"
expect miss-longer "FAIL: platform-capture:test needs" "$(cli_missing_result platform-capture:test /x/design-data 'design-data 0.63.260' 0.63.26)"
expect miss-prefix-pair "FAIL: platform-capture:test needs" "$(cli_missing_result platform-capture:test /x/design-data 'design-data 0.64.30' 0.64.3)"
expect miss-built-target-path-ok "FAIL: design-data:validate needs the repo CLI 0.63.21 built" "$(cli_missing_result design-data:validate /x/design-data 'design-data 0.63.21' 0.63.21)"
expect miss-built-target-none "FAIL: tokens:validateDesignData needs the repo CLI 0.63.21 built" "$(cli_missing_result $'a:b\ntokens:validateDesignData' '' '' 0.63.21)"
# Every built-path target fails on a stale PATH CLI of the repo version and on a release-only build (debug_ok=0).
for bt in design-data:validate design-data:legacy-output design-data:roundtrip-verify tokens:validateDesignData tokens:verifyDesignDataSnapshot tokens:verifyLegacyRoundtrip tokens:verifyLegacyOutput root:test-swc-manifest-tokens root:test-ios-manifest-tokens root:test-react-spectrum-manifest-tokens root:test-platform-recipes-e2e root:test-studio-guide-examples root:validate-platform-recipes figma-spec-plugin:test ios-override-importer:test platform-usage:include-names-check platform-usage:include-names-check-react-spectrum platform-usage:include-names-check-ios; do
  expect "built-stale-path-$bt" "FAIL: $bt needs the repo CLI 0.63.21 built at sdk/target/debug" "$(cli_missing_result "$bt" /x/design-data 'design-data 0.63.21' 0.63.21 0)"
  expect "built-debug-ok-$bt" "" "$(cli_missing_result "$bt" /x/design-data 'design-data 0.63.21' 0.63.21 1)"
done
expect built-stale-prefix-pair "FAIL: root:test-swc-manifest-tokens" "$(cli_missing_result root:test-swc-manifest-tokens /x/design-data 'design-data 0.64.30' 0.64.3 0)"
# platform-capture:test is the only PATH-based target: a matching PATH binary is enough, a stale one is not.
expect path-matching-ok "" "$(cli_missing_result platform-capture:test /x/design-data 'design-data 0.63.21' 0.63.21 0)"
expect path-stale-fails "FAIL: platform-capture:test needs" "$(cli_missing_result platform-capture:test /x/design-data 'design-data 0.63.16' 0.63.21 0)"
# platform-usage:test runs with no CLI (verified: ava passes with no design-data on PATH): never a stop.
expect platform-usage-unclassified "" "$(cli_missing_result platform-usage:test /x/design-data 'design-data 0.63.16' 0.63.21 0)"
expect platform-usage-unclassified-none "" "$(cli_missing_result platform-usage:test "" "" 0.63.21 0)"
expect debug-ok-matching 1 "$(mkdir -p "$t/dbg/debug" && printf '#!/bin/sh\necho "design-data 0.63.21"\n' >"$t/dbg/debug/design-data" && chmod +x "$t/dbg/debug/design-data" && cli_debug_ok "$t/dbg" 0.63.21)"
expect debug-ok-release-only 0 "$(mkdir -p "$t/rel/release" && printf '#!/bin/sh\necho "design-data 0.63.21"\n' >"$t/rel/release/design-data" && chmod +x "$t/rel/release/design-data" && cli_debug_ok "$t/rel" 0.63.21)"
expect debug-ok-stale 0 "$(mkdir -p "$t/stale/debug" && printf '#!/bin/sh\necho "design-data 0.64.30"\n' >"$t/stale/debug/design-data" && chmod +x "$t/stale/debug/design-data" && cli_debug_ok "$t/stale" 0.64.3)"
# Built CLI wins over an older one earlier on PATH once its dir is prepended (as pr-gate does).
mkdir -p "$t/old"; printf '#!/bin/sh\necho "design-data 0.63.21"\necho old\n' >"$t/old/design-data"; printf '#!/bin/sh\necho "design-data 0.63.21"\necho new\n' >"$t/release/design-data"; chmod +x "$t/old/design-data" "$t/release/design-data"; touch -t 203001010000 "$t/release/design-data"
expect built-wins "new" "$(PATH="$(pick_cli_dir "$t" 0.63.21):$t/old:$PATH" design-data | tail -1)"

# pr-gate.sh itself: throwaway repo, fake moon reporting platform-capture:test affected, fake design-data.
gate=$(mktemp -d); mkdir -p "$gate/repo/tools/pr-gate" "$gate/repo/.github" "$gate/repo/sdk/cli" "$gate/bin" "$gate/old" "$gate/repo/node_modules"
cp "$here/pr-gate.sh" "$here/checks.sh" "$gate/repo/tools/pr-gate/"
echo '{"node":["platform-capture:test","design-data:validate"],"rust":[],"rustIntegration":[]}' >"$gate/repo/.github/ci-targets.json"
printf '[package]\nversion = "0.63.26"\n' >"$gate/repo/sdk/cli/Cargo.toml"
printf '#!/bin/sh\nif [ "$1" = ci ]; then command -v design-data >"$GATE_DIR/which.txt"; exit 0; fi\ncat "$GATE_DIR/affected.json"\n' >"$gate/bin/moon"
printf '#!/bin/sh\necho "design-data 0.63.16"\n' >"$gate/old/design-data"; chmod +x "$gate/bin/moon" "$gate/old/design-data"
gg() { git -c user.email=t@t -c user.name=t -c commit.gpgsign=false "$@"; }
( cd "$gate/repo" && gg init -q -b main && gg add -A && gg commit -qm a && echo x >x && gg add x && gg commit -qm b ) >/dev/null
gate_run() { ( cd "$gate/repo" && GATE_DIR="$gate" PATH="$gate/old:$gate/bin:$PATH" CARGO_TARGET_DIR="$gate/ctd" tools/pr-gate/pr-gate.sh --base HEAD~1 2>&1; echo "rc=$?" ); }
affected() { printf '{"options":{"affected":{"tasks":{"%s":1}}}}\n' "$1" >"$gate/affected.json"; rm -f "$gate/which.txt"; }
has() { case "$2" in *$1*) echo ok ;; *) echo "missing: $1 in: $2" ;; esac; }
ran_with() { [ "$(cat "$gate/which.txt" 2>/dev/null)" = "$1" ] && echo ok || echo "want $1 got $(cat "$gate/which.txt" 2>/dev/null)"; }
lacks() { case "$2" in *"$1"*) echo "unexpected: $1" ;; *) echo ok ;; esac; }
affected platform-capture:test
out=$(gate_run)
expect gate-cli-line ok "$(has "pr-gate: design-data CLI $gate/old/design-data (design-data 0.63.16)" "$out")"
expect gate-table-header ok "$(has "| Check | Result |" "$out")"
expect gate-missing-fail ok "$(has "FAIL: platform-capture:test needs the repo CLI 0.63.26" "$out")"
expect gate-exit ok "$(has "rc=1" "$out")"
expect gate-stops-before-moon ok "$([ -e "$gate/which.txt" ] && echo ran || echo ok)"
# A built CLI of the repo version is first on PATH for the targets that run it.
mkdir -p "$gate/ctd/debug"; printf '#!/bin/sh\necho "design-data 0.63.26"\n' >"$gate/ctd/debug/design-data"; chmod +x "$gate/ctd/debug/design-data"
affected platform-capture:test
out=$(gate_run)
expect gate-built-first ok "$(ran_with "$gate/ctd/debug/design-data")"
expect gate-built-no-miss ok "$(lacks "needs the repo CLI" "$out")"
# A stale build in the target dir is not used: the gate stops for a CLI target.
printf '#!/bin/sh\necho "design-data 0.63.16"\n' >"$gate/ctd/debug/design-data"
affected platform-capture:test
out=$(gate_run)
expect gate-stale-built-stops ok "$(has "FAIL: platform-capture:test needs the repo CLI 0.63.26" "$out")"
rm -f "$gate/ctd/debug/design-data"
# A target that runs the built binary by path stops even with a matching PATH binary.
printf '#!/bin/sh\necho "design-data 0.63.26"\n' >"$gate/old/design-data"
affected design-data:validate
out=$(gate_run)
expect gate-built-target-stops ok "$(has "FAIL: design-data:validate needs the repo CLI 0.63.26 built" "$out")"
affected platform-capture:test
out=$(gate_run)
expect gate-path-ok-no-miss ok "$(lacks "needs the repo CLI" "$out")"
expect gate-path-ok-runs ok "$(ran_with "$gate/old/design-data")"
# Built-path targets need the debug binary: a release build does not satisfy them.
rm -rf "$gate/ctd"; mkdir -p "$gate/ctd/release"; printf '#!/bin/sh\necho "design-data 0.63.26"\n' >"$gate/ctd/release/design-data"; chmod +x "$gate/ctd/release/design-data"
affected design-data:validate
out=$(gate_run)
expect gate-release-only-built-target-stops ok "$(has "FAIL: design-data:validate needs the repo CLI 0.63.26 built at sdk/target/debug" "$out")"
rm -rf "$gate/ctd"; mkdir -p "$gate/ctd/debug"; printf '#!/bin/sh\necho "design-data 0.63.26"\n' >"$gate/ctd/debug/design-data"; chmod +x "$gate/ctd/debug/design-data"
affected design-data:validate
out=$(gate_run)
expect gate-debug-built-target-ok ok "$(lacks "needs the repo CLI" "$out")"
# A release build of the repo version is first on PATH for a PATH-based target.
rm -rf "$gate/ctd"; mkdir -p "$gate/ctd/release"; printf '#!/bin/sh\necho "design-data 0.63.26"\n' >"$gate/ctd/release/design-data"; chmod +x "$gate/ctd/release/design-data"
affected platform-capture:test
out=$(gate_run)
expect gate-release-path-target-ok ok "$(ran_with "$gate/ctd/release/design-data")"
rm -rf "$gate"

# Glue: cli_gate_row and check-data-bump against a throwaway repo with a local origin.
g() { git -c user.email=t@t -c user.name=t -c commit.gpgsign=false "$@"; }
git init -q --bare "$t/origin.git"
git init -q -b main "$t/w"; cd "$t/w" || exit 1
mkdir -p sdk/cli sdk/core/src packages/design-data/components .changeset
printf '[package]\nname = "design-data-cli"\nversion = "1.0.0"\n' >sdk/cli/Cargo.toml
echo lock1 >sdk/Cargo.lock; echo a >sdk/core/src/a.rs; echo '{}' >packages/design-data/components/x.json
echo '{"requires":{"cli":"1.0.0"},"layoutRevision":5}' >packages/design-data/dataset.json
g add -A; g commit -qm base; g remote add origin "$t/origin.git"
g tag design-data-cli@1.0.0; g push -q origin main 'refs/tags/design-data-cli@1.0.0'
mb=$(git rev-parse HEAD)
echo b >sdk/core/src/a.rs; g commit -qam core
expect glue-tagged "FAIL: sdk/ source changed" "$(cli_gate_row "$mb")"
git reset -q --hard "$mb"; echo notes >sdk/cli/AGENTS.md; mkdir -p sdk/core/tests; echo t >sdk/core/tests/t.rs; g add -A; g commit -qm docs
expect glue-md-test-only "PASS (no sdk source" "$(cli_gate_row "$mb")"
git reset -q --hard "$mb"; sed -i.bak 's/1.0.0/1.0.1/' sdk/cli/Cargo.toml; rm -f sdk/cli/Cargo.toml.bak; g commit -qam bump
expect glue-bump-nolock "FAIL: sdk/cli version changed" "$(cli_gate_row "$mb")"
echo lock2 >sdk/Cargo.lock; g commit -qam lock
expect glue-bump-lock "PASS (bumped" "$(cli_gate_row "$mb")"
git reset -q --hard "$mb"; echo '{"requires":{"cli":"1.0.1"},"layoutRevision":5}' >packages/design-data/dataset.json; g commit -qam req
expect glue-requires "FAIL: requires.cli" "$(cli_gate_row "$mb")"
git remote set-url origin "$t/missing.git"
expect glue-fetch-fail "skipped: git fetch" "$(cli_gate_row "$mb")"

# check-data-bump: dataset change needs a wasm changeset.
git reset -q --hard "$mb"; echo '{"a":1}' >packages/design-data/components/x.json; g commit -qam data
node "$root/tools/changeset-linter/src/cli.js" check-data-bump --base "$mb" >/dev/null 2>&1; rc=$?
expect bump-missing-fails 1 "$rc"
printf -- '---\n"@adobe/design-data-wasm": patch\n---\n\ndata\n' >.changeset/x.md; g add -A; g commit -qm cs
node "$root/tools/changeset-linter/src/cli.js" check-data-bump --base "$mb" >/dev/null 2>&1; rc=$?
expect bump-present-passes 0 "$rc"
cd "$root" || exit 1; rm -rf "$t"

# sdk-wasm-visual latency flake: the re-run command and the load are injected.
lat=$'✖ a scene solves within its latency budget (95.2ms)\nℹ fail 1\n✖ failing tests:\n✖ a scene solves within its latency budget (95.2ms)'
oth=$'✖ the wasm is within its size budget (1.1ms)\n✖ a scene solves within its latency budget (95.2ms)'
tap=$'not ok 3 - a scene solves within its latency budget\n  ---'
pass() { echo ok; }; failrun() { echo "$lat"; return 1; }
expect lat-pass-on-rerun "passed on re-run" "$(wasm_visual_latency_row "$lat" pass)"
expect lat-tap "passed on re-run" "$(wasm_visual_latency_row "$tap" pass)"
expect lat-flake-high-load "latency flake (load 9.5), CI authoritative" "$(PR_GATE_LOAD=9.5 wasm_visual_latency_row "$lat" failrun)"
expect lat-fail-low-load "FAIL: latency budget missed twice at load 2.1" "$(PR_GATE_LOAD=2.1 wasm_visual_latency_row "$lat" failrun)"
expect lat-other-first "FAIL" "$(PR_GATE_LOAD=20 wasm_visual_latency_row "$oth" pass)"
expect lat-load-8-fails "FAIL" "$(PR_GATE_LOAD=8 wasm_visual_latency_row "$lat" failrun)"
expect lat-load-8.01-flake "latency flake (load 8.01)" "$(PR_GATE_LOAD=8.01 wasm_visual_latency_row "$lat" failrun)"
expect exit-flake-only 0 "$(moon_exit_code 1 1 0)"
expect exit-flake-plus-real 1 "$(moon_exit_code 1 1 1)"
expect exit-no-flake 1 "$(moon_exit_code 1 0 0)"
expect exit-ok 0 "$(moon_exit_code 0 0 0)"
otherrun() { echo "$oth"; return 1; }
expect lat-other-second "FAIL" "$(PR_GATE_LOAD=20 wasm_visual_latency_row "$lat" otherrun)"
expect lat-no-test-line "FAIL" "$(PR_GATE_LOAD=20 wasm_visual_latency_row 'error: cargo build failed' pass)"
# CI latency budget: pr-gate sets PR_GATE_CI_BUDGET only for moon, and the wasm-visual test task maps it to CI=1.
expect lat-row-passed "passed (CI latency budget" "$(wasm_visual_pass_row passed)"
expect lat-row-cached "cached (task did not run" "$(wasm_visual_pass_row cached)"
expect lat-ci-env-in-gate 2 "$(grep -c 'PR_GATE_CI_BUDGET=1' "$root/tools/pr-gate/pr-gate.sh")"
# The moon task's own shell: PR_GATE_CI_BUDGET sets CI for that process only.
tcmd=$(sed -n "s/^      - '\(export PATH=.*\)'\$/\1/p" "$root/sdk/wasm-visual/moon.yml" | grep 'node --test' | head -1)
tcmd="${tcmd%% && cargo build*}; echo CI=\${CI:-unset}"
expect lat-ci-task-with "CI=1" "$(env -u CI PR_GATE_CI_BUDGET=1 bash -c "$tcmd" | tail -1)"
expect lat-ci-task-without "CI=unset" "$(env -u CI -u PR_GATE_CI_BUDGET bash -c "$tcmd" | tail -1)"
# CLI-version exclusion: exactly sdk/wasm-visual/moon.yml, nothing wider.
t=$(mktemp -d); cd "$t" || exit 1; g() { git -c user.email=a@b -c user.name=t "$@"; }
g init -q . ; mkdir -p sdk/wasm-visual sdk/cli sdk/other/wasm-visual; : >sdk/a; g add -A; g commit -qm base; mb=$(g rev-parse HEAD)
echo 1 >sdk/wasm-visual/moon.yml; g add -A; g commit -qm c1
expect cli-excl-wasm-visual-moon "empty" "$(x=$(cli_changed_files "$mb"); [ -z "$x" ] && echo empty || echo "$x")"
echo 1 >sdk/cli/moon.yml; g add -A; g commit -qm c2
expect cli-excl-other-moon "sdk/cli/moon.yml" "$(cli_changed_files "$mb")"
echo 1 >sdk/other/wasm-visual/moon.yml; g add -A; g commit -qm c3
expect cli-excl-nested-moon "sdk/cli/moon.yml
sdk/other/wasm-visual/moon.yml" "$(cli_changed_files "$mb")"
cd "$root" || exit 1; rm -rf "$t"
# wasm crates are not linked by the CLI: wasm-only diffs are not CLI-visible, mixed ones are.
t=$(mktemp -d); cd "$t" || exit 1
g init -q . ; mkdir -p sdk/wasm/src sdk/wasm-behavior sdk/wasm-visual sdk/core/src; : >sdk/a; g add -A; g commit -qm base; mb=$(g rev-parse HEAD)
echo 1 >sdk/wasm/src/lib.rs; echo 1 >sdk/wasm-behavior/x.rs; echo 1 >sdk/wasm-visual/y.js; g add -A; g commit -qm w
expect cli-excl-wasm-only "empty" "$(x=$(cli_changed_files "$mb"); [ -z "$x" ] && echo empty || echo "$x")"
expect cli-wasm-only-no-fail "PASS (no sdk source" "$(c "$(cli_changed_files "$mb")" 0.63.11 1 0.63.10 0.63.10 0.63.11 0 1 5 5)"
echo 1 >sdk/core/src/lib.rs; g add -A; g commit -qm k
expect cli-core-fails "FAIL: sdk/ source changed and" "$(c "$(cli_changed_files "$mb")" 0.63.11 1 0.63.10 0.63.10 0.63.11 0 1 5 5)"
# look-alikes must still count: an over-wide exclude (sdk/wasm*/**) must fail here.
mkdir -p sdk/wasm-extra sdk/wasmfoo sdk/cli/src/wasm; echo 1 >sdk/wasm-extra/x; echo 1 >sdk/wasmfoo/x; echo 1 >sdk/cli/src/wasm/x; echo 1 >sdk/core/src/wasm.rs; g add -A; g commit -qm l
expect cli-wasm-lookalikes-counted "sdk/cli/src/wasm/x
sdk/core/src/lib.rs
sdk/core/src/wasm.rs
sdk/wasm-extra/x
sdk/wasmfoo/x" "$(cli_changed_files "$mb")"
cd "$root" || exit 1; rm -rf "$t"
echo "pr-gate selftest: $((n-bad))/$n passed"
[ "$bad" = 0 ]
