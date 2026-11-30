#!/usr/bin/env bash
# Copyright 2026 Adobe. All rights reserved.
# Self-test for tools/pr-gate/checks.sh: one passing and one failing case per check.
set -u
here=$(cd "$(dirname "$0")" && pwd)
. "$here/checks.sh"
n=0; bad=0
expect() { # name want got
  n=$((n+1))
  case "$3" in "$2"*) ;; *) bad=$((bad+1)); echo "FAIL $1: want '$2…' got '$3'" ;; esac
}
expect cli-nochange PASS "$(cli_version_result "" 0.63.11 1 0.63.10 0.63.10 0.63.11 0)"
expect cli-tagged "FAIL: sdk/cli changed and" "$(cli_version_result sdk/cli/src/a.rs 0.63.11 1 0.63.10 0.63.10 0.63.11 0)"
expect cli-untagged PASS "$(cli_version_result sdk/cli/src/a.rs 0.63.12 0 0.63.10 0.63.10 0.63.11 1)"
expect cli-nolock "FAIL: sdk/cli version changed" "$(cli_version_result sdk/cli/src/a.rs 0.63.12 0 0.63.10 0.63.10 0.63.11 0)"
expect cli-requires "FAIL: requires.cli" "$(cli_version_result "" 0.63.11 1 0.63.10 0.63.11 0.63.11 0)"
ok=$'- [x] I have signed the CLA\n- [x] All new and existing tests passed.'
expect body-ok PASS "$(body_scan_result "$ok")"
expect body-bead "FAIL: internal id" "$(body_scan_result "$ok"$'\nsee spectrum-design-data-abc')"
expect body-qkj "FAIL: internal id" "$(body_scan_result "$ok"$'\nfixes qkj5.2 here')"
expect body-decision "FAIL: internal id" "$(body_scan_result "$ok"$'\ndecision A123.')"
expect body-nocla "WARN: CLA" "$(body_scan_result '- [ ] CLA'$'\n- [x] All new and existing tests passed')"
expect body-notests "WARN: 'All new" "$(body_scan_result '- [x] CLA'$'\n- [ ] All new and existing tests passed')"
t=$(mktemp -d); mkdir -p "$t/debug" "$t/release"
expect pick-none "" "$(pick_cli_dir "$t")"
printf '#!/bin/sh\n' >"$t/debug/design-data"; chmod +x "$t/debug/design-data"
expect pick-debug "$t/debug" "$(pick_cli_dir "$t")"
cp "$t/debug/design-data" "$t/release/design-data"; touch -t 203001010000 "$t/release/design-data"
expect pick-newer "$t/release" "$(pick_cli_dir "$t")"
rm -rf "$t"
echo "pr-gate selftest: $((n-bad))/$n passed"
[ "$bad" = 0 ]
