#!/usr/bin/env bash
# Copyright 2026 Adobe. All rights reserved.
# This file is licensed to you under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License. You may obtain a copy
# of the License at http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing, software distributed under
# the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
# OF ANY KIND, either express or implied. See the License for the specific language
# governing permissions and limitations under the License.

# Self-test: the matrix keeps option values and covers every option pair; the harness passes on
# identical data, fails when a recipe color changes or an option-conditional fill changes (disabled
# + outline, default settings), fails loudly from the wrong directory, exits 2 on a vacuous run; a new recipe with no BASE recipe is neutral (exit 0) while its neighbors are still compared, and a deleted recipe is not;
# a stale lock is taken over. Needs a CLI: CLI=<path> (default: the cached BASE CLI of
# origin/main, built once by base-cli.sh). A few minutes.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CLI="${CLI:-$("$HERE/base-cli.sh" ensure)/bin/design-data}"
[ -x "$CLI" ] || { echo "selftest: no CLI at $CLI" >&2; exit 1; }

w="$(mktemp -d)"; trap 'rm -rf "$w"' EXIT
mkdir -p "$w/a/packages" "$w/b/packages"
# a repo-root layout is <root>/packages/design-data; node_modules is not data
# the schema dir makes the CLI treat the tree as a repo; without it it silently uses its embedded dataset
tar -C "$(git rev-parse --show-toplevel)/packages" --exclude node_modules -cf - design-data design-data-spec/schemas | tar -C "$w/a/packages" -xf -
cp -R "$w/a/packages/design-data" "$w/a/packages/design-data-spec" "$w/b/packages/"

rc() { node "$HERE/render-compare.mjs" --base-root "$w/a" --pr-root "$w/b" --base-cli "$CLI" --pr-cli "$CLI" \
  --components button,badge --sample 4 --png-sample 3 "$@"; }
expect() { # expect <exit> <label> <command...>
  local want="$1" label="$2"; shift 2
  local code=0; "$@" >"$w/out.txt" 2>&1 || code=$?
  [ "$code" = "$want" ] || { cat "$w/out.txt" >&2; echo "FAIL: $label (exit $code, wanted $want)" >&2; exit 1; }
  echo "ok: $label"
}

# spec-sheet sections: only the usage and decision-log sections are neutral (authored docs; accessibility is not: its
# sheet must stay identical while its source moves from the block to the contract); every other sections change, any other key outside rows, a row, a stderr or exit-code diff still fails.
# The PR CLI is a shim: it runs the real CLI, then edits the badge sheet (spec-sheet) or adds stderr/exit code (render).
sections_cases() {
shim() { # shim <jq filter for the badge sheet> [shell run after a render]
  printf '#!/usr/bin/env bash\n"%s" "$@"; rc=$?; [ $rc = 0 ] || exit $rc\ncase "$1" in render) %s;; spec-sheet) while [ $# -gt 0 ]; do [ "$1" = -o ] && o="$2"; shift; done\n  f="$o/badge.json"; jq %q "$f" >"$f.t" && mv "$f.t" "$f";; esac\n' "$CLI" "${2:-:}" "$1" >"$w/shim.sh"; chmod +x "$w/shim.sh"; }
sc() { node "$HERE/render-compare.mjs" --base-root "$w/a" --pr-root "$w/a" --base-cli "$CLI" --pr-cli "$w/shim.sh" --components badge --sample 2 --png-sample 0 "$@"; }
addblock() { echo "(.sections[] | select(.key==\"$1\")).blocks += [{\"id\":\"$2\",\"kind\":\"table\",\"rows\":[[\"probe\"]]}]"; }
shim "$(addblock usage usage--probe)"
expect 0 "a usage sections-only change is neutral" sc
grep -q "^spec-sheet sections changed (neutral): 1 component(s): badge" "$w/out.txt" && grep -q "^    +.*probe" "$w/out.txt" && grep -q "render-compare: PASS" "$w/out.txt" || { cat "$w/out.txt" >&2; echo "FAIL: neutral line or section diff missing" >&2; exit 1; }
shim "$(addblock accessibility accessibility--keyboard)"
expect 1 "an accessibility sections change fails" sc
grep -q "outside-rows diff: badge (sections\[accessibility\])" "$w/out.txt" || { cat "$w/out.txt" >&2; echo "FAIL: accessibility sections not reported" >&2; exit 1; }
shim "$(addblock anatomy anatomy--tokens)"
expect 1 "a tokens-table sections change fails" sc
grep -q "outside-rows diff: badge (sections\[anatomy\])" "$w/out.txt" || { cat "$w/out.txt" >&2; echo "FAIL: anatomy sections not reported" >&2; exit 1; }
shim "$(addblock states states--table)"
expect 1 "a states sections change fails" sc
shim '.sections += [{"key":"unknown-kind","blocks":[]}]'
expect 1 "an unknown added section fails (allowlist)" sc
shim '.pages[0].probe = "x"'
expect 1 "a non-row pages change fails" sc
grep -q "outside-rows diff: badge (pages)" "$w/out.txt" || { echo "FAIL: pages key not reported" >&2; exit 1; }
shim '.pages[0].blocks[0].rows += [["row-probe"]]'
expect 1 "a spec-sheet row change still fails" sc
grep -q "rows lost 0, gained 1" "$w/out.txt" || { cat "$w/out.txt" >&2; echo "FAIL: row diff not reported" >&2; exit 1; }
shim '.size = "probe"'
expect 1 "a non-sections spec-sheet change still fails" sc
grep -q "outside-rows diff: badge (size)" "$w/out.txt" || { echo "FAIL: outside-rows not reported" >&2; exit 1; }
shim . 'echo probe >&2'
expect 1 "a stderr-only difference fails" sc --no-spec-sheet
shim . 'exit 3'
expect 1 "an exit-code-only difference fails" sc --no-spec-sheet
}
[ "${ONLY:-}" = sections ] && { w="$w" sections_cases; echo "render-compare selftest (sections only): OK"; exit 0; }

# hash-first compare: byte-identical files skip the normalizers, byte-different ones still go through them.
# The PR CLI is a shim that edits one case's output after a render.
hashfirst_cases() {
hshim() { # hshim <shell run in the out dir after render --batch>
  printf '#!/usr/bin/env bash\n"%s" "$@"; rc=$?; [ $rc = 0 ] || exit $rc\nif [ "$1" = render ] && [ "$2" = --batch ]; then while [ $# -gt 0 ]; do [ "$1" = --out ] && o="$2"; shift; done\n  cd "$o" && { %s; }; fi\n' "$CLI" "$1" >"$w/hshim.sh"; chmod +x "$w/hshim.sh"; }
hc() { node "$HERE/render-compare.mjs" --base-root "$w/a" --pr-root "$w/a" --base-cli "$CLI" --pr-cli "$w/hshim.sh" --components badge --sample 4 --png-sample 0 --no-spec-sheet "$@"; }
hshim ':'
expect 0 "hash-first: identical outputs pass" hc
hshim 'f="$(ls *.scene.json | head -1)"; printf "%s" "$(jq -c ".probe = 1" "$f")" >"$f"'
expect 1 "hash-first: one differing scene fails" hc
grep -q "scene" "$w/out.txt" || { cat "$w/out.txt" >&2; echo "FAIL: scene diff not reported" >&2; exit 1; }
hshim 'f="$(ls *.svg | head -1)"; printf "%s\n<!-- probe -->" "$(cat "$f")" >"$f"'
expect 1 "hash-first: one differing svg fails" hc
hshim 'f="$(ls *.svg | head -1)"; sed -E "s/gradient-([0-9a-f]{15})([0-9a-f])/gradient-\\1x/" "$f" >"$f.t" && mv "$f.t" "$f"; :'
expect 0 "hash-first: a byte difference that normalizes away still passes" hc
}
[ "${ONLY:-}" = hashfirst ] && { w="$w" hashfirst_cases; echo "render-compare selftest (hash-first only): OK"; exit 0; }

# the matrix must keep option values (a dedupe bug once dropped every option case) and cover all pairs
data="$w/a/packages/design-data"
node --input-type=module -e "
import { matrixFor, readComponent, pairCoverage } from '$HERE/matrix.mjs';
for (const n of ['button', 'accordion']) {
  const { cases, params } = matrixFor(n, [readComponent('$data', n)]);
  const vals = new Set(cases.flatMap((c) => Object.entries(c.options).map(([k, v]) => k + '=' + JSON.stringify(v))));
  const pairs = pairCoverage(params, cases);
  if (vals.size < 10 || pairs.covered !== pairs.total || !pairs.total) { console.error(n, vals.size, pairs); process.exit(1); }
  if (n === 'button' && !cases.some((c) => c.options.isDisabled === true && c.options.style === 'outline')) { console.error('no disabled+outline case'); process.exit(1); }
  if (n === 'accordion' && !cases.some((c) => Array.isArray(c.options.items) && c.options.items.length === 7)) { console.error('no array case'); process.exit(1); }
  if (!cases.some((c) => c.colorScheme === 'wireframe')) { console.error('no wireframe case'); process.exit(1); }
}" || { echo "FAIL: the matrix lost option values or pairs" >&2; exit 1; }
echo "ok: the matrix keeps option values, arrays, wireframe and covers every option pair"

expect 0 "identical data passes" rc

# a dead builder's lock is taken over, not waited on
sha="$(git rev-parse --short=12 HEAD)"
mkdir -p "$w/cache/$sha.lock"; echo 999999 >"$w/cache/$sha.lock/pid"
expect 0 "a stale lock is taken over" env RC_CACHE="$w/cache" "$HERE/base-cli.sh" src HEAD

# a PR CLI that renders nothing is a vacuous run: exit 2
expect 2 "a vacuous run exits 2" rc --pr-cli /usr/bin/false --no-spec-sheet --png-sample 0

# a new recipe (no BASE recipe) is neutral: exit 0 and the NEUTRAL line; the neighbors are still compared
cp -R "$w/b" "$w/n"
for d in visuals components relationships; do
  sed 's/"badge"/"badge2"/g' "$w/n/packages/design-data/$d/badge.json" >"$w/n/packages/design-data/$d/badge2.json"
done
nc() { node "$HERE/render-compare.mjs" --base-root "$w/a" --pr-root "$w/n" --base-cli "$CLI" --pr-cli "$CLI" --png-sample 0 "$@"; }
expect 0 "a new recipe only is neutral" nc --components badge2
grep -q "^render-compare: NEUTRAL: new recipe(s) badge2 have no BASE recipe" "$w/out.txt" || { cat "$w/out.txt" >&2; echo "FAIL: no NEUTRAL line" >&2; exit 1; }
expect 0 "a new recipe plus an unchanged neighbor passes, neutral noted" nc --components badge,badge2 --sample 4
grep -q "NEUTRAL: new recipe(s) badge2 have no BASE recipe" "$w/out.txt" || { echo "FAIL: no NEUTRAL note" >&2; exit 1; }
# a new recipe plus a changed neighbor still compares the neighbor and fails on its diff
jq '.parts.container.props.fill = [{"value":"#ff0000"}]' "$w/n/packages/design-data/visuals/badge.json" >"$w/badge.json"
mv "$w/badge.json" "$w/n/packages/design-data/visuals/badge.json"
expect 1 "a new recipe plus a changed neighbor fails on the neighbor" nc --components badge,badge2 --sample 4
# a changed existing recipe that renders nothing on the PR is still vacuous, new recipe or not
expect 2 "a changed existing recipe rendering nothing is vacuous" nc --components badge,badge2 --pr-cli /usr/bin/false --no-spec-sheet
# a deleted (or renamed) recipe is not neutral
cp -R "$w/a" "$w/d"; rm "$w/d/packages/design-data/visuals/badge.json"
expect 2 "a deleted recipe is not neutral" node "$HERE/render-compare.mjs" --base-root "$w/a" --pr-root "$w/d" --base-cli "$CLI" --pr-cli "$CLI" --components badge --png-sample 0 --no-spec-sheet
rm -rf "$w/n" "$w/d"

# a recipe color change: the badge background becomes a literal red in the PR tree
jq '.parts.container.props.fill = [{"value":"#ff0000"}]' "$w/b/packages/design-data/visuals/badge.json" >"$w/badge.json"
mv "$w/badge.json" "$w/b/packages/design-data/visuals/badge.json"
expect 1 "a changed recipe color fails" rc
grep -q "render-compare: FAIL" "$w/out.txt" || { echo "FAIL: no FAIL line" >&2; exit 1; }

# an option-conditional change: the button outline fill when disabled turns red (needs enum x boolean)
cp -R "$w/b" "$w/c"
jq '.parts.container.props.fill[2].value = "#ff0000"' "$w/a/packages/design-data/visuals/button.json" >"$w/button.json"
mv "$w/button.json" "$w/c/packages/design-data/visuals/button.json"
expect 1 "an option-conditional recipe change fails with default settings" node "$HERE/render-compare.mjs" \
  --base-root "$w/a" --pr-root "$w/c" --base-cli "$CLI" --pr-cli "$CLI" --components button --png-sample 0 --no-spec-sheet
grep -q "render-compare: FAIL" "$w/out.txt" || { echo "FAIL: no FAIL line" >&2; exit 1; }
rm -rf "$w/c"

# the menu selected-item regression (bead 5m92.6.3): pinning the 8 single-selection start-edge ->
# label records to isSelected=false moves a selected item's label x 40 -> 20 and the menu width
# 276.9 -> 236.9 (that scene shift no longer occurs; the sheet rows still move: lost/gained). Render --batch does not show it,
# so the harness must fail by default and report the menu sheet rows; a control with the data
# unchanged passes. --collections-only keeps the run short (the sheet comparison always runs).
cp -R "$w/a" "$w/m"
jq '(.[71:79][] | .scope.options.isSelected) = false' "$w/a/packages/design-data/relationships/menu.json" >"$w/menu-rel.json"
mv "$w/menu-rel.json" "$w/m/packages/design-data/relationships/menu.json"
mc() { node "$HERE/render-compare.mjs" --base-root "$w/a" --pr-root "$1" --base-cli "$CLI" --pr-cli "$CLI" --components menu --png-sample 0 --collections-only "${@:2}"; }
expect 1 "the menu isSelected pin regression fails by default" mc "$w/m"
# On current data the pin moves the sheet rows (4 lost, 4 gained: the isSelected condition) but not the sheet scene, so assert the row diff.
grep -Eq "^spec-sheet --all: .*rows lost [1-9][0-9]*, gained [1-9][0-9]*" "$w/out.txt" && grep -q "lost row in menu: .*start-edge" "$w/out.txt" || { echo "FAIL: the menu sheet row diff is not reported" >&2; exit 1; }
echo "ok: the failure reports the lost and gained menu sheet rows"
expect 0 "a control (same data) passes" mc "$w/a"
rm -rf "$w/m"

# --changed ignores version-only package.json / Cargo.toml / Cargo.lock changes: a git repo of the
# PR tree with a version bump selects no component; a dependency line in the same file selects all.
git -C "$w/b" init -q && git -C "$w/b" add -A && git -C "$w/b" -c user.name=t -c user.email=t@t commit -q -m base
mkdir -p "$w/b/sdk" && printf '{\n  "name": "x",\n  "version": "1.0.0"\n}\n' >"$w/b/sdk/package.json" && printf '[package]\nname = "x"\nversion = "1.0.0"\n' >"$w/b/sdk/Cargo.toml"
git -C "$w/b" add -A && git -C "$w/b" -c user.name=t -c user.email=t@t commit -q -m files
sed -i.bak 's/1\.0\.0/1.0.1/' "$w/b/sdk/package.json" "$w/b/sdk/Cargo.toml"; rm -f "$w/b/sdk"/*.bak
gc() { node "$HERE/render-compare.mjs" --base-root "$w/a" --pr-root "$w/b" --base-cli "$CLI" --pr-cli "$CLI" --base-ref HEAD --changed --png-sample 0 "$@"; }
expect 0 "a version-only bump selects no component" gc
grep -q "found no changed component" "$w/out.txt" || { cat "$w/out.txt" >&2; echo "FAIL: a version-only bump selected a component" >&2; exit 1; }
printf 'serde = "1"\n' >>"$w/b/sdk/Cargo.toml"
expect 2 "a dependency line next to a version bump selects every component" gc --deadline 0
grep -q "so every component runs; 1 version-only file(s) ignored" "$w/out.txt" || { cat "$w/out.txt" >&2; echo "FAIL: a dependency change was treated as version-only" >&2; exit 1; }
rm -rf "$w/b/.git" "$w/b/sdk"

# --expect: the red badge fill (still in $w/b) fails; declared it is EXPECTED (exit 0), undeclared it is
# UNEXPECTED (exit 1). The same block comes from a PR body through --expect-from-env.
node "$HERE/render-compare.mjs" --base-root "$w/a" --pr-root "$w/b" --base-cli "$CLI" --pr-cli "$CLI" \
  --components badge --sample 20 --png-sample 3 --report "$w/r.json" >/dev/null 2>&1 || true
decl="$(jq -c '{components: {badge: (.changedComponents.badge | map_values(true))}}' "$w/r.json")"
[ "$decl" != '{"components":{"badge":null}}' ] || { echo "FAIL: the red badge fill produced no changedComponents" >&2; exit 1; }
printf '%s\n' "$decl" >"$w/expect.json"
expect 0 "a declared difference is EXPECTED" rc --components badge --sample 20 --expect "$w/expect.json"
grep -q "^render-compare: EXPECTED" "$w/out.txt" || { cat "$w/out.txt" >&2; echo "FAIL: no EXPECTED line" >&2; exit 1; }
printf '{"components":{"button":{"svg":true}}}\n' >"$w/expect-other.json"
expect 1 "an undeclared difference is UNEXPECTED" rc --components badge --sample 20 --expect "$w/expect-other.json"
grep -q "^render-compare: UNEXPECTED" "$w/out.txt" || { cat "$w/out.txt" >&2; echo "FAIL: no UNEXPECTED line" >&2; exit 1; }
printf '{"components":{"badge":{"svg":0}}}\n' >"$w/expect-low.json"
expect 1 "a bound below the actual count is UNEXPECTED" rc --components badge --sample 20 --expect "$w/expect-low.json"
body="$(printf 'Intro text\n\n```render-compare-expect\n%s\n```\n\nmore text\n' "$decl")"
expect 0 "the block in a PR body (env var) is EXPECTED" env PR_BODY="$body" node "$HERE/render-compare.mjs" --base-root "$w/a" --pr-root "$w/b" \
  --base-cli "$CLI" --pr-cli "$CLI" --components badge --sample 20 --png-sample 3 --expect-from-env PR_BODY
expect 1 "no block in the PR body leaves the plain FAIL" env PR_BODY="no block here" node "$HERE/render-compare.mjs" --base-root "$w/a" --pr-root "$w/b" \
  --base-cli "$CLI" --pr-cli "$CLI" --components badge --sample 20 --png-sample 3 --expect-from-env PR_BODY
expect 2 "a malformed block is a setup error" env PR_BODY=$'```render-compare-expect\n{not json\n```' node "$HERE/render-compare.mjs" --base-root "$w/a" --pr-root "$w/b" \
  --base-cli "$CLI" --pr-cli "$CLI" --components badge --sample 20 --expect-from-env PR_BODY
expect 2 "an unknown top-level key is a setup error" env PR_BODY=$'```render-compare-expect\n{"components":{},"others":"x"}\n```' node "$HERE/render-compare.mjs" --base-root "$w/a" --pr-root "$w/b" \
  --base-cli "$CLI" --pr-cli "$CLI" --components badge --sample 20 --expect-from-env PR_BODY

# --deadline: a CLI that sleeps on the button batch passes the deadline; badge is compared if it finished in time, button is
# not rendered, the report says complete:false and the run exits 2 with INCOMPLETE as its last line.
printf '#!/usr/bin/env bash\ncase "$*" in *button.json*) sleep 15;; esac\nexec "%s" "$@"\n' "$CLI" >"$w/slow.sh"; chmod +x "$w/slow.sh"
expect 2 "a deadline yields INCOMPLETE" node "$HERE/render-compare.mjs" --base-root "$w/a" --pr-root "$w/a" --base-cli "$w/slow.sh" --pr-cli "$w/slow.sh" \
  --components badge,button --sample 100 --png-sample 0 --jobs 1 --deadline 12 --report "$w/inc.json"
[ "$(tail -n 1 "$w/out.txt" | cut -c1-30)" = "render-compare: INCOMPLETE (--" ] && jq -e '.complete == false and .result == "INCOMPLETE" and (.skipped | index("button"))' "$w/inc.json" >/dev/null || { cat "$w/out.txt" >&2; echo "FAIL: INCOMPLETE last line or report wrong" >&2; exit 1; }

# wrong directory: the package dir is not a repo root, so the harness refuses (exit 2)
expect 2 "the wrong directory fails loudly" node "$HERE/render-compare.mjs" --base-root "$w/a/packages/design-data" \
  --pr-root "$w/b/packages/design-data" --base-cli "$CLI" --pr-cli "$CLI" --components button
grep -q "not a repo-root layout" "$w/out.txt" || { echo "FAIL: wrong-directory message missing" >&2; exit 1; }

# a layout with no relationships: refused, not rendered vacuously
rm -rf "$w/b/packages/design-data/relationships"
expect 2 "missing relationships fail loudly" rc
sections_cases
hashfirst_cases
echo "render-compare selftest: OK"
