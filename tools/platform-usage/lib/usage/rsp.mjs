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
  walk,
} from "./common.mjs";

export const RSP = {
  id: "react-spectrum",
  repo: "adobe/react-spectrum",
  url: "https://github.com/adobe/react-spectrum",
  tagPattern: /^@react-spectrum\/s2@/,
  localDir: "react-spectrum",
  paths: [
    "packages/@react-spectrum/s2/style",
    "packages/@react-spectrum/s2/package.json",
  ],
  extractor: { name: "usage-extract/rsp", version: "1" },
  jumpLimit: 0.1,
};

const STYLE = "packages/@react-spectrum/s2/style";
const PKG_JSON = "packages/@react-spectrum/s2/package.json";
const TOKENS_TS = `${STYLE}/tokens.ts`;
export const TOKENS_PACKAGE = "@adobe/spectrum-tokens";

export const LITERAL_HELPERS = [
  "colorToken",
  "fontSizeToken",
  "getToken",
  "rawColorToken",
  "shadowToken",
  "weirdColorToken",
];
export const SCALE_HELPERS = ["colorScale", "simpleColorScale"];
// Helpers that exist in tokens.ts but take no token name from a literal.
const OTHER_EXPORTS = ["autoStaticColor", "generateOverlayColorScale"];
const ALL = [...LITERAL_HELPERS, ...SCALE_HELPERS];

const callRe = (names, tail) =>
  new RegExp(`(?<![\\w$])(?<![^.]\\.)(${names.join("|")})\\(${tail}`, "g");
const LITERAL_CALL = callRe(ALL, `\\s*(['"])([^'"\\n]+)\\2`);
const ANY_CALL = callRe(ALL, "");
const EXPORTED = /^export function (\w+)/gm;

const withoutComments = (t) =>
  t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

// Reads the pinned @adobe/spectrum-tokens version from the s2 package.json.
export function tokensPin(root) {
  let pkg;
  try {
    pkg = JSON.parse(read(root, PKG_JSON));
  } catch (e) {
    if (e instanceof UsageError) throw e;
    throw new UsageError(4, `${PKG_JSON} is not valid JSON`);
  }
  const v =
    pkg.dependencies?.[TOKENS_PACKAGE] ?? pkg.devDependencies?.[TOKENS_PACKAGE];
  if (typeof v !== "string" || !/^\d+\.\d+\.\d+/.test(v))
    throw new UsageError(
      4,
      `${PKG_JSON} does not pin ${TOKENS_PACKAGE} to an exact version`,
    );
  return v;
}

const aliasRefs = (v, out = []) => {
  if (typeof v === "string")
    for (const m of v.matchAll(/\{([^}]+)\}/g)) out.push(m[1]);
  else if (v && typeof v === "object")
    for (const x of Object.values(v)) aliasRefs(x, out);
  return out;
};

// `root` holds the s2 style dir and package.json; `vars` is the pinned variables.json.
export function extractRsp(root, vars, { prev, forceJump } = {}) {
  const tokensTs = read(root, TOKENS_TS);
  const defined = [...withoutComments(tokensTs).matchAll(EXPORTED)].map(
    (m) => m[1],
  );
  const helpers = defined.filter(
    (n) => /Token$|ColorScale$/.test(n) || SCALE_HELPERS.includes(n),
  );
  const unknown = helpers.filter(
    (n) => !ALL.includes(n) && !OTHER_EXPORTS.includes(n),
  );
  if (unknown.length)
    throw new UsageError(
      4,
      `unrecognized token helper(s) exported from tokens.ts: ${unknown.join(", ")}`,
    );
  const missing = ALL.filter((n) => !defined.includes(n));
  if (missing.length)
    throw new UsageError(
      4,
      `expected helper(s) missing from tokens.ts: ${missing.join(", ")}`,
    );

  const literals = new Set();
  const prefixes = new Set();
  const callers = new Set();
  const called = new Set();
  const files = walk(root, STYLE, ".ts").filter(
    (f) => !f.includes("/__tests__/"),
  );
  for (const f of files) {
    const t = withoutComments(read(root, f));
    const lits = [...t.matchAll(LITERAL_CALL)];
    // tokens.ts calls colorToken(token) inside colorScale; everywhere else a non-literal argument hides a name.
    if (f !== TOKENS_TS && [...t.matchAll(ANY_CALL)].length !== lits.length)
      throw new UsageError(4, `non-literal token helper argument in ${f}`);
    for (const m of lits) {
      (SCALE_HELPERS.includes(m[1]) ? prefixes : literals).add(m[3]);
      called.add(m[1]);
      callers.add(f);
    }
  }
  if (literals.size === 0 || prefixes.size === 0)
    throw new UsageError(
      4,
      `unrecognized layout: found ${literals.size} literal names and ${prefixes.size} scale prefixes`,
    );
  const stale = [...literals].filter((n) => !(n in vars)).sort();
  if (stale.length)
    throw new UsageError(
      4,
      `names not in ${TOKENS_PACKAGE} ${tokensPin(root)} variables.json: ${stale.join(", ")}`,
    );

  const names = new Set(literals);
  for (const p of prefixes) {
    const re = new RegExp(`^${p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-\\d+$`);
    for (const k of Object.keys(vars)) if (re.test(k)) names.add(k);
  }
  const queue = [...names];
  while (queue.length) {
    for (const r of aliasRefs(vars[queue.pop()])) {
      if (names.has(r)) continue;
      if (!(r in vars))
        throw new UsageError(4, `alias target ${r} is not in variables.json`);
      names.add(r);
      queue.push(r);
    }
  }
  const sorted = sortedUnique(names);
  checkJump(
    "closed names",
    prev?.names?.length,
    sorted.length,
    RSP.jumpLimit,
    forceJump,
  );
  const structure = {
    tokensTs: TOKENS_TS,
    packageJson: PKG_JSON,
    tokensPackage: TOKENS_PACKAGE,
    helpersDefined: helpers.sort(),
    helpersCalled: [...called].sort(),
    filesWithCalls: [...callers].sort(),
    patterns: [LITERAL_CALL, EXPORTED].map((r) => r.source),
  };
  return {
    names: sorted,
    extra: {
      tokensPackage: { name: TOKENS_PACKAGE, version: tokensPin(root) },
      literals: sortedUnique(literals),
      scalePrefixes: sortedUnique(prefixes),
    },
    structureHash: sha256(structure),
  };
}
