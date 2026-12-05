#!/usr/bin/env bash
# Copyright 2026 Adobe. All rights reserved.
# Builds the harness twice (legacy tokens, design-data tokens) inside a scratch copy of the SWC repo.
# Usage: SWC_COPY=<scratch copy with gen2/ and node_modules> GEN_CSS=<generated tokens.css> run.sh
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
: "${SWC_COPY:?scratch copy of the SWC repo}" "${GEN_CSS:?generated tokens.css}"
dest="$SWC_COPY/harness"
mkdir -p "$dest"
cp -f "$here"/vite.config.mjs "$here"/index.html "$here"/entry.ts "$here"/measure.mjs "$dest"/
for v in legacy dd; do
  rm -rf "$dest/work-$v" && mkdir -p "$dest/work-$v"
  cp -R "$SWC_COPY/gen2/packages/swc/stylesheets" "$dest/work-$v/stylesheets"
  [ "$v" = dd ] && cp -f "$GEN_CSS" "$dest/work-$v/stylesheets/tokens.css"
  (cd "$dest" && VARIANT=$v GEN_CSS="$GEN_CSS" "$SWC_COPY/node_modules/.bin/vite" build --config vite.config.mjs)
done
(cd "$dest" && node measure.mjs "${REPORT_DIR:-$HOME/orch-kit/reports/swcpoc}")
