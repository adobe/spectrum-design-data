// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import {
  UsageError,
  checkJump,
  read,
  sha256,
  sortedUnique,
  stripComments,
  walk,
  existsDir,
} from "./common.mjs";

const PKG_ROOT = "gen2/packages/swc";
const ICON_CSS = "gen2/packages/icons/src/stylesheets";

export const SWC = {
  id: "web-components",
  repo: "adobe/spectrum-web-components",
  url: "https://github.com/adobe/spectrum-web-components",
  tagPattern: /^gen2-/,
  localDir: "spectrum-web-components",
  paths: [PKG_ROOT, ICON_CSS],
  extractor: { name: "usage-extract/swc", version: "1" },
  jumpLimit: 0.1,
};

const PKG = PKG_ROOT;
// CSS roots scanned for references. The icons package carries icon-base.css, which uses token().
const SCAN_ROOTS = [PKG, ICON_CSS];
const TOKENS_CSS = `${PKG}/stylesheets/tokens.css`;
// Custom property names are case-sensitive in CSS, and some are camelCase (`--swc-theme--sizeM`).
const DEF = /^\s*--swc-([A-Za-z0-9-]+)\s*:/gm;
const TOKEN_CALL = /(?<![\w-])token\(\s*["']([a-z0-9-]+)["']\s*\)/gi;
// `var(` is case-insensitive like `token(`, the custom property name after it is not.
const VAR_REF = /(?<![\w-])[Vv][Aa][Rr]\(\s*--swc-([A-Za-z0-9-]+)/g;
// Any other token( call (a variable, a template) is a form this extractor cannot read.
// Function names are case-insensitive in CSS, so TOKEN(...) is a token call too.
const ANY_TOKEN_CALL = /(?<![\w-])token\(/gi;

// `root` holds the SWC checkout (or its gen2/packages/swc subtree). Returns the shipped names and what component CSS references.
export function extractSwc(root, { prev, forceJump } = {}) {
  const raw = read(root, TOKENS_CSS);
  // A commented-out definition is not a shipped name.
  const css = stripComments(raw, { line: false });
  const rootBlock = css.match(/^:root\b[^{;]*\{/m);
  if (!rootBlock)
    throw new UsageError(
      4,
      `unrecognized layout: ${TOKENS_CSS} has no :root block`,
    );
  const names = sortedUnique([...css.matchAll(DEF)].map((m) => m[1]));
  if (names.length === 0)
    throw new UsageError(
      4,
      `unrecognized layout: ${TOKENS_CSS} defines no --swc-* names`,
    );
  checkJump(
    "defined names",
    prev?.names?.length,
    names.length,
    SWC.jumpLimit,
    forceJump,
  );

  const tokenCalls = new Set();
  const cssVars = new Set();
  const files = SCAN_ROOTS.flatMap((r) =>
    r === PKG || existsDir(root, r) ? walk(root, r, ".css") : [],
  ).filter((f) => f !== TOKENS_CSS);
  if (files.length === 0)
    throw new UsageError(
      4,
      `unrecognized layout: no component CSS under ${PKG}`,
    );
  for (const f of files) {
    const t = stripComments(read(root, f), { line: false });
    const plain = [...t.matchAll(TOKEN_CALL)];
    if ([...t.matchAll(ANY_TOKEN_CALL)].length !== plain.length)
      throw new UsageError(4, `unrecognized token() argument in ${f}`);
    for (const m of plain) tokenCalls.add(m[1]);
    for (const m of t.matchAll(VAR_REF)) cssVars.add(m[1]);
  }
  const refs = {
    tokenCalls: sortedUnique(tokenCalls),
    cssVars: sortedUnique(cssVars),
  };
  // A rename of token() or var() on the SWC side leaves the defined names alone but empties these.
  if (refs.tokenCalls.length === 0)
    throw new UsageError(
      4,
      "unrecognized layout: component CSS has no token() references",
    );
  for (const k of ["tokenCalls", "cssVars"])
    checkJump(
      `referenced ${k}`,
      prev?.referenced?.[k]?.length,
      refs[k].length,
      SWC.jumpLimit,
      forceJump,
    );
  const structure = {
    tokensCss: TOKENS_CSS,
    scanRoots: SCAN_ROOTS,
    patterns: [DEF, TOKEN_CALL, VAR_REF, ANY_TOKEN_CALL].map(String),
    generatedMarker: /dynamically generated via swc-tokens/.test(raw),
    // The selector list that carries the definitions (`:root` or `:root, :host`): a new one is a layout change.
    rootSelector: rootBlock[0].replace(/\s+/g, " "),
  };
  return {
    names,
    extra: {
      referenced: refs,
    },
    structureHash: sha256(structure),
  };
}
