# Copyright 2026 Adobe. All rights reserved.
#
# Pure check helpers for pr-gate.sh (sourced; tested by test.sh). Each prints
# one result line: "PASS", "WARN: ...", "FAIL: ...", or "skipped: ...".

# cli_version_result CHANGED_FILES VERSION TAGGED(0|1) REQ_BASE REQ_HEAD VERSION_BASE LOCK_CHANGED(0|1)
cli_version_result() {
  local changed="$1" version="$2" tagged="$3" req_base="$4" req_head="$5" ver_base="$6" lock_changed="$7"
  if [ "$req_base" != "$req_head" ]; then
    echo "FAIL: requires.cli changed ($req_base -> $req_head); it is a release-time step (only a layout-revision bump may raise it)"; return
  fi
  if [ -z "$changed" ]; then echo "PASS (no sdk/cli change)"; return; fi
  if [ "$version" != "$ver_base" ] && [ "$lock_changed" = 0 ]; then
    echo "FAIL: sdk/cli version changed to $version but sdk/Cargo.lock did not"; return
  fi
  if [ "$tagged" = 1 ]; then
    echo "FAIL: sdk/cli changed and $version is already tagged (design-data-cli@$version): bump to the next patch in sdk/cli/Cargo.toml and sdk/Cargo.lock"; return
  fi
  echo "PASS ($version untagged)"
}

# body_scan_result BODY: internal ids fail, unticked boxes warn.
body_scan_result() {
  local body="$1" hit
  hit=$(grep -oE 'spectrum-design-data-[a-z0-9.]+|(^|[^A-Za-z0-9])(qkj5|hd0g|p6ga|5m92|hzje)\.[0-9a-z.]+|(^|[^A-Za-z0-9-])A[0-9]{3}([^A-Za-z0-9]|$)' <<<"$body" | head -3 | tr -d '\n' )
  if [ -n "$hit" ]; then echo "FAIL: internal id in PR body ($hit): remove it (public repo)"; return; fi
  local warn=""
  grep -qE '^- \[[xX]\].*CLA' <<<"$body" || warn="CLA box unticked"
  grep -qE '^- \[[xX]\].*All new and existing tests passed' <<<"$body" || warn="${warn:+$warn; }'All new and existing tests passed' unticked"
  if [ -n "$warn" ]; then echo "WARN: $warn"; else echo "PASS"; fi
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
