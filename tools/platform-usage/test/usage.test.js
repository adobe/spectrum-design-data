// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import test from "ava";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { UsageError, stripComments } from "../lib/usage/common.mjs";
import {
  compareTags,
  latestTag,
  listTags,
  materialize,
} from "../lib/usage/git.mjs";
import { RSP, extractRsp } from "../lib/usage/rsp.mjs";
import {
  PLATFORMS,
  diffReport,
  loadTokens,
  packArgs,
  run,
} from "../lib/usage/run.mjs";
import { checkRef, checkUrl } from "../lib/usage/git.mjs";
import { SWC, extractSwc } from "../lib/usage/swc.mjs";

const made = [];
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), "usage-test-"));
  made.push(d);
  return d;
};
test.after.always(() => {
  for (const d of made) rmSync(d, { recursive: true, force: true });
});
const put = (root, rel, text) => {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), text);
};
const code = (fn) => {
  try {
    fn();
  } catch (e) {
    return e instanceof UsageError ? e.code : `other: ${e.message}`;
  }
  return "no error";
};

// ---- fixtures -------------------------------------------------------------

const PKG = "gen2/packages/swc";
const tokensCss = (names) =>
  `/* dynamically generated via swc-tokens */\n:root {\n${names.map((n, i) => `  --swc-${n}: ${i};`).join("\n")}\n}\n`;
const swcTree = (
  root,
  { names = ["a-100", "b-200", "c-300"], button } = {},
) => {
  put(root, `${PKG}/stylesheets/tokens.css`, tokensCss(names));
  put(
    root,
    `${PKG}/components/button/button.css`,
    button ??
      `/* token("in-comment") is ignored */\n.x { gap: var(--swc-button-gap, token("a-100")); color: token('b-200'); }\n`,
  );
  put(root, `${PKG}/node_modules/dep/x.css`, `.x { a: token("ignored") }`);
  put(root, `${PKG}/.storybook/y.css`, `.x { a: token("ignored") }`);
};

const STYLE = "packages/@react-spectrum/s2/style";
const tokensTs = (extra = "") => `
export interface ColorRef {}\nexport function getToken(name) { return 1; }
export function colorToken(name) { return colorToken(name); }
export function rawColorToken(name) { return 1; }
export function weirdColorToken(name) { return 1; }
export function fontSizeToken(name) { return 1; }
export function shadowToken(name, x) { return 1; }
export function colorScale(scale) { for (let t of s) res[t] = colorToken(t); }
export function simpleColorScale(scale) { return {}; }
export function autoStaticColor() {}
export function generateOverlayColorScale() { return getToken('overlay-literal'); }
${extra}
`;
const IMPORT = `import {getToken, colorToken, weirdColorToken, fontSizeToken, shadowToken, rawColorToken, colorScale, simpleColorScale, type ColorRef} from './tokens' with {type: 'macro'};\n`;
const themeTs = `${IMPORT}
// getToken('in-line-comment')
const theme = {
  a: getToken('lit-get'),
  b: colorToken("lit-color"),
  c: weirdColorToken('lit-weird'),
  d: fontSizeToken('lit-font'),
  e: shadowToken('lit-shadow', 'x'),
  f: rawColorToken('lit-raw'),
  ...colorScale('blue'),
  ...simpleColorScale('clear'),
  g: other.getToken('not-a-token'),
};
`;
const VARS = {
  "lit-get": { value: "1" },
  "lit-color": {
    sets: { light: { value: "{alias-1}" }, dark: { value: "x" } },
  },
  "lit-weird": { value: "1" },
  "lit-font": { value: "1" },
  "lit-shadow": { value: "1" },
  "lit-raw": { value: "1" },
  "overlay-literal": { value: "1" },
  "blue-100": { ref: "{blue-200}" },
  "blue-200": { value: "1" },
  "blue-color-9": { value: "1" },
  "clear-50": { value: "1" },
  "alias-1": { ref: "{alias-2}" },
  "alias-2": { value: "1" },
  "unused-one": { value: "1" },
};
const rspTree = (
  root,
  { tokens = tokensTs(), theme = themeTs, pin = "14.15.0" } = {},
) => {
  put(root, `${STYLE}/tokens.ts`, tokens);
  put(root, `${STYLE}/spectrum-theme.ts`, theme);
  put(root, `${STYLE}/__tests__/t.test.ts`, `getToken('from-test')`);
  put(
    root,
    "packages/@react-spectrum/s2/package.json",
    JSON.stringify({ dependencies: { "@adobe/spectrum-tokens": pin } }),
  );
};

// ---- compareTags / listTags -----------------------------------------------

test("compareTags orders semver with prereleases", (t) => {
  const order = [
    "gen2-2.0.0-alpha.9",
    "gen2-2.0.0-beta.2",
    "gen2-2.0.0-beta.10",
    "gen2-2.0.0",
    "gen2-2.1.0",
  ];
  t.deepEqual([...order].reverse().sort(compareTags), order);
  t.is(
    compareTags("@react-spectrum/s2@1.9.0", "@react-spectrum/s2@1.10.0") < 0,
    true,
  );
  t.is(
    code(() => compareTags("gen2-latest", "gen2-1.0.0")),
    4,
  );
});

// ---- SWC ------------------------------------------------------------------

test("swc: defined names, token() and var() references; comments, node_modules and dot dirs skipped", (t) => {
  const root = tmp();
  swcTree(root);
  const r = extractSwc(root);
  t.deepEqual(r.names, ["a-100", "b-200", "c-300"]);
  t.deepEqual(r.extra.referenced, {
    tokenCalls: ["a-100", "b-200"],
    cssVars: ["button-gap"],
  });
  t.is(r.structureHash, extractSwc(root).structureHash);
  rmSync(root, { recursive: true });
});

test("swc: names changing does not change the structure fingerprint", (t) => {
  const [a, b] = [tmp(), tmp()];
  swcTree(a);
  swcTree(b, { names: ["z-1", "y-2", "a-100"] });
  t.is(extractSwc(a).structureHash, extractSwc(b).structureHash);
  rmSync(a, { recursive: true });
  rmSync(b, { recursive: true });
});

test("swc: `:root, :host` is read, and changes the structure fingerprint", (t) => {
  const [a, b] = [tmp(), tmp()];
  swcTree(a);
  swcTree(b);
  put(
    b,
    `${PKG}/stylesheets/tokens.css`,
    tokensCss(["a-100"]).replace(":root {", ":root,\n:host {"),
  );
  const r = extractSwc(b);
  t.deepEqual(r.names, ["a-100"]);
  t.not(r.structureHash, extractSwc(a).structureHash);
  rmSync(a, { recursive: true });
  rmSync(b, { recursive: true });
});

test("swc: fails loudly on an unrecognized layout", (t) => {
  const root = tmp();
  t.is(
    code(() => extractSwc(root)),
    4,
    "no tokens.css",
  );
  swcTree(root);
  put(root, `${PKG}/stylesheets/tokens.css`, "html { color: red }\n");
  t.is(
    code(() => extractSwc(root)),
    4,
    "no :root block",
  );
  put(root, `${PKG}/stylesheets/tokens.css`, ":root { --other-x: 1; }\n");
  t.is(
    code(() => extractSwc(root)),
    4,
    "no --swc- names",
  );
  swcTree(root, { button: ".x { a: token(var(--n)); }" });
  t.is(
    code(() => extractSwc(root)),
    4,
    "non-literal token() argument",
  );
  rmSync(root, { recursive: true });
});

test("swc: a count jump above the limit fails unless forced", (t) => {
  const root = tmp();
  swcTree(root);
  const prev = { names: Array.from({ length: 10 }, (_, i) => `n${i}`) };
  t.is(
    code(() => extractSwc(root, { prev })),
    4,
  );
  t.is(extractSwc(root, { prev, forceJump: true }).names.length, 3);
  const ok = { names: ["a", "b", "c"] };
  t.is(extractSwc(root, { prev: ok }).names.length, 3);
  rmSync(root, { recursive: true });
});

// ---- RSP ------------------------------------------------------------------

test("rsp: every helper pattern, scale prefixes and alias closure", (t) => {
  const root = tmp();
  rspTree(root);
  const r = extractRsp(root, VARS);
  t.deepEqual(r.extra.literals, [
    "lit-color",
    "lit-font",
    "lit-get",
    "lit-raw",
    "lit-shadow",
    "lit-weird",
    "overlay-literal",
  ]);
  t.deepEqual(r.extra.scalePrefixes, ["blue", "clear"]);
  t.deepEqual(
    r.names,
    [
      "alias-1",
      "alias-2",
      "blue-100",
      "blue-200",
      "clear-50",
      ...r.extra.literals,
    ].sort(),
  );
  t.false(
    r.names.includes("blue-color-9"),
    "prefix needs -<number> directly after it",
  );
  t.false(r.names.includes("unused-one"));
  t.false(r.names.includes("from-test"), "__tests__ is not scanned");
  t.false(r.names.includes("in-line-comment"));
  t.false(r.names.includes("not-a-token"), "method calls are not helpers");
  t.deepEqual(r.extra.tokensPackage, {
    name: "@adobe/spectrum-tokens",
    version: "14.15.0",
  });
  rmSync(root, { recursive: true });
});

test("rsp: the structure fingerprint tracks helpers and call sites, not names", (t) => {
  const [a, b, c] = [tmp(), tmp(), tmp()];
  rspTree(a);
  rspTree(b, { theme: themeTs.replace("lit-get", "lit-weird") });
  rspTree(c, {
    theme: `${themeTs}\nconst more = { z: getToken('lit-get') };\n`,
  });
  const h = (r, v = VARS) => extractRsp(r, v).structureHash;
  t.is(h(a), h(b));
  t.is(h(a), h(c));
  put(c, `${STYLE}/extra.ts`, `export const q = getToken('lit-get');`);
  t.not(h(a), h(c), "a new file with calls changes the fingerprint");
  [a, b, c].forEach((d) => rmSync(d, { recursive: true }));
});

test("rsp: fails loudly on unrecognized structure", (t) => {
  const root = tmp();
  t.is(
    code(() => extractRsp(root, VARS)),
    4,
    "no tokens.ts",
  );
  rspTree(root, { tokens: tokensTs("export function newThingToken(n) {}") });
  t.is(
    code(() => extractRsp(root, VARS)),
    4,
    "unknown helper exported",
  );
  rspTree(root, {
    tokens: tokensTs().replace(
      "export function shadowToken",
      "function shadowToken",
    ),
  });
  t.is(
    code(() => extractRsp(root, VARS)),
    4,
    "helper no longer exported",
  );
  rspTree(root, { theme: `${themeTs}\nconst n = 'x'; getToken(n);` });
  t.is(
    code(() => extractRsp(root, VARS)),
    4,
    "non-literal argument outside tokens.ts",
  );
  rspTree(root, { theme: `getToken('missing-name'); colorScale('blue');` });
  t.is(
    code(() => extractRsp(root, VARS)),
    4,
    "literal absent from variables.json",
  );
  rspTree(root, { theme: `getToken('lit-get');` });
  t.is(
    code(() => extractRsp(root, VARS)),
    4,
    "no scale prefixes",
  );
  rspTree(root, { pin: "^14.0.0" });
  t.is(
    code(() => extractRsp(root, VARS)),
    4,
    "unpinned tokens package",
  );
  rspTree(root);
  t.is(
    code(() => extractRsp(root, { ...VARS, "alias-1": { ref: "{nowhere}" } })),
    4,
    "alias target missing",
  );
  rmSync(root, { recursive: true });
});

// ---- git + run ------------------------------------------------------------

const git = (cwd, ...args) =>
  execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "t",
      GIT_AUTHOR_EMAIL: "t@example.com",
      GIT_COMMITTER_NAME: "t",
      GIT_COMMITTER_EMAIL: "t@example.com",
      GIT_AUTHOR_DATE: "2026-01-02T03:04:05Z",
      GIT_COMMITTER_DATE: "2026-01-02T03:04:05Z",
    },
  });

// A SWC-shaped repo with two release tags (one annotated) and a later main commit.
function swcRepo() {
  const repo = tmp();
  git(repo, "init", "-q", "-b", "main");
  swcTree(repo);
  git(repo, "add", "-A");
  git(repo, "commit", "-qm", "one");
  git(repo, "tag", "gen2-1.0.0");
  swcTree(repo, { names: ["a-100", "b-200", "c-300", "d-400"] });
  git(repo, "commit", "-qam", "two");
  git(repo, "tag", "-a", "gen2-1.1.0-beta.1", "-m", "beta");
  git(repo, "tag", "unrelated-9.9.9");
  put(
    repo,
    `${PKG}/stylesheets/tokens.css`,
    tokensCss(["a-100", "b-200", "c-300", "d-400", "e-500"]),
  );
  git(repo, "commit", "-qam", "three (main)");
  return repo;
}
const opts = (repo, platformsDir, extra = {}) => ({
  ids: ["web-components"],
  platformsDir,
  repoFor: () => repo,
  urlFor: () => null,
  log: () => {},
  ...extra,
});
const readOut = (dir, f = "usage.json") =>
  JSON.parse(readFileSync(join(dir, "web-components", f), "utf8"));

test("git: listTags peels annotated tags and latestTag picks the highest release", (t) => {
  const repo = swcRepo();
  const tags = listTags({ repo }, SWC.tagPattern);
  t.deepEqual([...tags.keys()].sort(), ["gen2-1.0.0", "gen2-1.1.0-beta.1"]);
  t.is(
    tags.get("gen2-1.1.0-beta.1"),
    git(repo, "rev-parse", "gen2-1.1.0-beta.1^{commit}").trim(),
  );
  t.is(latestTag(tags), "gen2-1.1.0-beta.1");
  t.is(
    code(() => latestTag(new Map())),
    1,
  );
  rmSync(repo, { recursive: true, force: true });
});

test("run: writes the latest release, is byte-identical on rerun, never touches the checkout", async (t) => {
  const repo = swcRepo();
  const out = tmp();
  const before =
    git(repo, "status", "--porcelain=v1") + git(repo, "rev-parse", "HEAD");
  t.is(await run(opts(repo, out)), 0);
  const first = readFileSync(join(out, "web-components/usage.json"), "utf8");
  const doc = readOut(out);
  t.deepEqual(doc.names, ["a-100", "b-200", "c-300", "d-400"]);
  t.deepEqual(doc.source, {
    repo: "adobe/spectrum-web-components",
    ref: "gen2-1.1.0-beta.1",
    sha: git(repo, "rev-parse", "gen2-1.1.0-beta.1^{commit}").trim(),
    kind: "release",
    date: "2026-01-02",
  });
  t.is(doc.schemaVersion, 1);
  t.is(await run(opts(repo, out, { force: true })), 0);
  t.is(readFileSync(join(out, "web-components/usage.json"), "utf8"), first);
  t.is(first.endsWith("}\n"), true);
  t.is(
    git(repo, "status", "--porcelain=v1") + git(repo, "rev-parse", "HEAD"),
    before,
  );
  t.false(existsSync(join(out, "web-components/usage.json.tmp")));
  rmSync(repo, { recursive: true, force: true });
  rmSync(out, { recursive: true });
});

test("run --check: 2 when missing or the tag moved, 0 when unchanged, reads no file contents", async (t) => {
  const repo = swcRepo();
  const out = tmp();
  t.is(await run(opts(repo, out, { check: true })), 2, "no usage.json yet");
  await run(opts(repo, out));
  t.is(await run(opts(repo, out, { check: true })), 0);
  git(repo, "tag", "gen2-1.1.0");
  t.is(await run(opts(repo, out, { check: true })), 2, "newer release tag");
  t.is(readOut(out).source.ref, "gen2-1.1.0-beta.1", "--check writes nothing");
  t.is(await run(opts(repo, out, { forceJump: true })), 0);
  t.is(readOut(out).source.ref, "gen2-1.1.0");
  rmSync(repo, { recursive: true, force: true });
  rmSync(out, { recursive: true });
});

test("run --ref main labels the snapshot next and writes usage.next.json", async (t) => {
  const repo = swcRepo();
  const out = tmp();
  await run(opts(repo, out));
  t.is(await run(opts(repo, out, { ref: "main" })), 0);
  const next = readOut(out, "usage.next.json");
  t.is(next.source.kind, "next");
  t.is(next.source.ref, "main");
  t.is(next.names.length, 5);
  t.is(readOut(out).names.length, 4, "the release file is untouched");
  t.is(await run(opts(repo, out, { ref: "main", check: true })), 0);
  t.is(
    await run(opts(repo, out, { ref: "main", kind: "release" })).catch(
      (e) => e.code,
    ),
    1,
  );
  rmSync(repo, { recursive: true, force: true });
  rmSync(out, { recursive: true });
});

test("run: a layout the extractor cannot read exits 4 and leaves the committed file alone", async (t) => {
  const repo = swcRepo();
  const out = tmp();
  await run(opts(repo, out));
  const before = readFileSync(join(out, "web-components/usage.json"), "utf8");
  git(repo, "rm", "-q", `${PKG}/stylesheets/tokens.css`);
  git(repo, "commit", "-qm", "move tokens");
  const err = await run(
    opts(repo, out, { ref: "main", kind: "release" }),
  ).catch((e) => e);
  t.is(err.code, 1);
  const e2 = await run(opts(repo, out, { ref: "main", kind: "next" })).catch(
    (e) => e,
  );
  t.is(e2.code, 4);
  t.false(existsSync(join(out, "web-components/usage.next.json")));
  t.is(readFileSync(join(out, "web-components/usage.json"), "utf8"), before);
  rmSync(repo, { recursive: true, force: true });
  rmSync(out, { recursive: true });
});

test("run --diff: reports added and removed names, writes nothing, exits 2 on a difference", async (t) => {
  const repo = swcRepo();
  const out = tmp();
  await run(opts(repo, out));
  const lines = [];
  const log = (l) => lines.push(l);
  t.is(await run(opts(repo, out, { diff: true, log })), 0);
  t.is(
    await run(
      opts(repo, out, { diff: true, ref: "main", kind: "release", log }),
    ).catch((e) => e.code),
    1,
  );
  const nextOut = join(out, "web-components/usage.next.json");
  const first = await run(
    opts(repo, out, {
      diff: true,
      forceJump: true,
      ref: "main",
      log,
      outFile: join(out, "web-components/usage.json"),
    }),
  );
  t.is(first, 2);
  t.true(lines.includes("  + e-500"));
  t.false(existsSync(nextOut));
  t.is(readOut(out).names.length, 4);
  rmSync(repo, { recursive: true, force: true });
  rmSync(out, { recursive: true });
});

test("diffReport separates platform-owned extension names from names missing in the manifest", (t) => {
  const doc = {
    names: ["a", "b", "c"],
    structureHash: "h",
    source: { ref: "r" },
  };
  const prev = {
    names: ["a", "x"],
    structureHash: "old",
    source: { ref: "r0" },
  };
  const applied = { names: ["a", "dep", "zz"], deprecatedOnly: ["dep"] };
  const { lines, changed } = diffReport(doc, prev, applied, ["b"]);
  t.true(changed);
  t.true(lines.includes("  + b"));
  t.true(lines.includes("  - x"));
  t.true(
    lines.some((l) => l.includes("1 used but not applied, 1 platform-owned")),
  );
  t.true(lines.includes("  + c"));
  t.true(lines.includes("  - zz"));
  t.true(lines.some((l) => l.includes("structure fingerprint CHANGED")));
  t.false(diffReport(doc, { ...doc }, null, []).changed);
  t.true(
    diffReport(doc, { ...doc, structureHash: "old" }, null, []).changed,
    "a structure change alone is a change",
  );
});

test("remote url: tags and the clone come from the url, not the checkout", async (t) => {
  const repo = swcRepo();
  git(repo, "config", "uploadpack.allowFilter", "true");
  git(repo, "config", "uploadpack.allowAnySHA1InWant", "true");
  const out = tmp();
  const url = `file://${repo}`;
  t.deepEqual([...listTags({ url }, SWC.tagPattern).keys()].sort(), [
    "gen2-1.0.0",
    "gen2-1.1.0-beta.1",
  ]);
  t.is(await run(opts("/nonexistent", out, { urlFor: () => url })), 0);
  t.is(readOut(out).source.ref, "gen2-1.1.0-beta.1");
  t.is(readOut(out).names.length, 4);
  t.is(
    await run(opts("/nonexistent", out, { urlFor: () => url, check: true })),
    0,
  );
  t.is(
    await run(
      opts("/nonexistent", out, { urlFor: () => "file:///no/such/repo" }),
    ).catch((e) => e.code),
    3,
  );
  rmSync(repo, { recursive: true, force: true });
  rmSync(out, { recursive: true });
});

test("materialize exports only the named paths", (t) => {
  const repo = swcRepo();
  const dir = tmp();
  materialize(repo, git(repo, "rev-parse", "HEAD").trim(), [PKG], dir);
  t.true(existsSync(join(dir, PKG, "stylesheets/tokens.css")));
  t.is(
    code(() => materialize(repo, "0".repeat(40), [PKG], dir)),
    4,
  );
  rmSync(repo, { recursive: true, force: true });
  rmSync(dir, { recursive: true });
});

test("platform registry", (t) => {
  t.deepEqual(Object.keys(PLATFORMS).sort(), [
    "android",
    "ios",
    "react-spectrum",
    "web-components",
  ]);
  t.is(PLATFORMS["react-spectrum"], RSP);
});

// ---- real checkouts (skipped when ~/Spectrum is absent) ---------------------

const SPECTRUM = join(homedir(), "Spectrum");
const real = (dir, ref) =>
  existsSync(join(SPECTRUM, dir, ".git")) &&
  (() => {
    try {
      git(join(SPECTRUM, dir), "rev-parse", "--verify", `${ref}^{commit}`);
      return true;
    } catch {
      return false;
    }
  })();

const swcTag = "gen2-2.0.0-beta.7";
(real("spectrum-web-components", swcTag) ? test : test.skip)(
  "real SWC checkout: 1,771 defined names at gen2-2.0.0-beta.7",
  (t) => {
    const dir = tmp();
    const repo = join(SPECTRUM, "spectrum-web-components");
    materialize(
      repo,
      git(repo, "rev-parse", `${swcTag}^{commit}`).trim(),
      SWC.paths,
      dir,
    );
    const r = extractSwc(dir);
    t.is(r.names.length, 1771);
    t.true(r.extra.referenced.tokenCalls.length > 100);
    rmSync(dir, { recursive: true });
  },
);

const rspTag = "@react-spectrum/s2@1.9.0";
(real("react-spectrum", rspTag) ? test : test.skip)(
  "real RSP checkout: 173 literals, 26 prefixes, 587 names at s2@1.9.0",
  (t) => {
    const dir = tmp();
    const repo = join(SPECTRUM, "react-spectrum");
    materialize(
      repo,
      git(repo, "rev-parse", `${rspTag}^{commit}`).trim(),
      RSP.paths,
      dir,
    );
    let vars;
    try {
      vars = loadTokens("14.15.0");
    } catch (e) {
      if (e.code !== 3) throw e;
      t.log("offline: skipped the alias closure");
    }
    if (!vars) return t.pass();
    const r = extractRsp(dir, vars);
    t.is(r.extra.literals.length, 173);
    t.is(r.extra.scalePrefixes.length, 26);
    t.is(r.names.length, 587);
    rmSync(dir, { recursive: true });
  },
);

// ---- review round: guards against silent under-extraction ------------------

const swcCode = (opts, ext) => {
  const root = tmp();
  swcTree(root, opts);
  ext?.(root);
  return code(() => extractSwc(root, opts?.run));
};

test("swc: renaming token() on the SWC side fails loudly instead of emptying referenced.tokenCalls", (t) => {
  t.is(swcCode({ button: `.x { gap: tk("a-100"); }` }), 4);
});

test("swc: a drop in referenced counts above the limit fails unless forced", (t) => {
  const root = tmp();
  swcTree(root);
  const ten = (p) => Array.from({ length: 10 }, (_, i) => `${p}${i}`);
  const names = ["a-100", "b-200", "c-300"];
  for (const k of ["tokenCalls", "cssVars"]) {
    const prev = {
      names,
      referenced: {
        tokenCalls: ["a-100", "b-200"],
        cssVars: ["button-gap"],
        [k]: ten("x"),
      },
    };
    t.is(
      code(() => extractSwc(root, { prev })),
      4,
      k,
    );
    t.is(extractSwc(root, { prev, forceJump: true }).names.length, 3);
  }
});

test("swc: TOKEN() is a token call, camelCase var names are kept whole, repeated definitions count once", (t) => {
  const root = tmp();
  swcTree(root, {
    button: `.x { a: TOKEN("a-100"); b: Token('b-200'); c: var(--swc-theme--sizeM, 1); }`,
  });
  put(
    root,
    `${PKG}/stylesheets/tokens.css`,
    `:root {\n  --swc-a-100: 1;\n  --swc-a-100: 2;\n  --swc-b-200: 3;\n  --swc-theme--sizeM: 4;\n}\n`,
  );
  const r = extractSwc(root);
  t.deepEqual(r.names, ["a-100", "b-200", "theme--sizeM"]);
  t.deepEqual(r.extra.referenced, {
    tokenCalls: ["a-100", "b-200"],
    cssVars: ["theme--sizeM"],
  });
});

test("swc: icons stylesheets are scanned, and an uppercase TOKEN() with a variable still fails", (t) => {
  const root = tmp();
  swcTree(root);
  put(
    root,
    "gen2/packages/icons/src/stylesheets/icon-base.css",
    `.i { a: token("icon-only"); }`,
  );
  t.true(extractSwc(root).extra.referenced.tokenCalls.includes("icon-only"));
  put(
    root,
    "gen2/packages/icons/src/stylesheets/icon-base.css",
    `.i { a: TOKEN(var(--x)); }`,
  );
  t.is(
    code(() => extractSwc(root)),
    4,
  );
});

test("fingerprints are pinned: a changed pattern or scan root shows as a new hash", (t) => {
  const a = tmp();
  swcTree(a);
  const b = tmp();
  rspTree(b);
  t.is(
    extractSwc(a).structureHash,
    "3c2355ae7dc425ae1966222cb05ade14be8341f4032724ba5d1257f6526720b8",
  );
  t.is(
    extractRsp(b, VARS).structureHash,
    "03bdc18c6cecc2b9d61258a70167866537d14b00c09512addd456db9861ea264",
  );
});

const rspWith = (theme, extra) => {
  const root = tmp();
  rspTree(root, { theme: `${IMPORT}${theme}` });
  extra?.(root);
  return code(() => extractRsp(root, VARS));
};
const SCALE = "...colorScale('blue');";

test("rsp: whitespace before the paren is accepted", (t) => {
  const root = tmp();
  rspTree(root, {
    theme: `${IMPORT}x: getToken ('lit-get'), y: colorToken\n('lit-color'), ${SCALE}`,
  });
  t.true(extractRsp(root, VARS).extra.literals.includes("lit-get"));
  t.true(extractRsp(root, VARS).extra.literals.includes("lit-color"));
});

test("rsp: aliased, unknown, namespace and default imports from tokens fail loudly", (t) => {
  const tok = (clause) => `import ${clause} from './tokens';\n${SCALE}`;
  const run = (clause) => {
    const root = tmp();
    rspTree(root, { theme: tok(clause) });
    return code(() => extractRsp(root, VARS));
  };
  t.is(run("{getToken as gt}"), 4, "alias");
  const root = tmp();
  rspTree(root, { theme: tok("{getToken as gt}") });
  t.throws(() => extractRsp(root, VARS), { message: /aliased import/ });
  t.is(run("{getTok}"), 4, "helper renamed on the s2 side");
  t.is(run("* as T"), 4, "namespace");
  t.is(run("T"), 4, "default");
});

test("rsp: indirect or computed helper uses fail loudly", (t) => {
  t.is(rspWith(`const f = getToken; f('lit-get'); ${SCALE}`), 4, "assigned");
  t.is(rspWith(`[getToken][0]('lit-get'); ${SCALE}`), 4, "indexed");
  t.is(
    rspWith(`getToken('lit-' + 'get'); ${SCALE}`),
    4,
    "concatenated argument",
  );
  t.is(rspWith("getToken(`lit-get`); " + SCALE), 4, "template literal");
  t.is(rspWith(`getToken(); ${SCALE}`), 4, "no argument");
});

test("rsp: s2/src is scanned and held to the same rules", (t) => {
  const SRC = "packages/@react-spectrum/s2/src";
  const root = tmp();
  rspTree(root);
  put(
    root,
    `${SRC}/Thing.tsx`,
    `import {getToken} from '../style/tokens';\nconst z = getToken('lit-weird');`,
  );
  t.true(extractRsp(root, VARS).extra.literals.includes("lit-weird"));
  put(
    root,
    `${SRC}/Thing.tsx`,
    `import {getToken as gt} from '../style/tokens';\ngt('lit-weird');`,
  );
  t.is(
    code(() => extractRsp(root, VARS)),
    4,
    "alias in src",
  );
  put(root, `${SRC}/Thing.tsx`, `const q = getToken(name);`);
  t.is(
    code(() => extractRsp(root, VARS)),
    4,
    "non-literal in src",
  );
  put(root, `${SRC}/__tests__/x.test.tsx`, `getToken(name)`);
  put(root, `${SRC}/Thing.tsx`, `export const q = 1;`);
  t.is(extractRsp(root, VARS).names.length, 12);
});

test("git: urls and refs that git could read as options or commands are rejected", (t) => {
  for (const u of [
    "--upload-pack=touch x",
    "-x",
    "ext::sh -c id",
    "ssh://h/r",
    "rel/path",
    "https://h/a b",
    "/a\nb",
    "",
  ])
    t.is(
      code(() => checkUrl(u)),
      1,
      JSON.stringify(u),
    );
  for (const u of [
    "https://github.com/adobe/react-spectrum",
    "file:///tmp/r",
    "/tmp/r",
  ])
    t.is(checkUrl(u), u);
  for (const r of [
    "-x",
    "--upload-pack=x",
    "a b",
    "a\nb",
    "a..b",
    "",
    "a:b",
    "a~1",
    "a\\b",
  ])
    t.is(
      code(() => checkRef(r)),
      1,
      JSON.stringify(r),
    );
  for (const r of [
    "main",
    "gen2-2.0.0-beta.7",
    "@react-spectrum/s2@1.9.0",
    "release/1.x",
  ])
    t.is(checkRef(r), r);
});

test("run: --kind next on a release tag is rejected", async (t) => {
  const repo = swcRepo();
  const out = tmp();
  const e = await run(
    opts(repo, out, { ref: "gen2-1.0.0", kind: "next" }),
  ).catch((x) => x);
  t.is(e.code, 1);
  t.regex(e.message, /release tag/);
  rmSync(repo, { recursive: true, force: true });
});

test("cli: an unknown flag prints a usage error and exits 1", (t) => {
  const bin = join(
    dirname(fileURLToPath(import.meta.url)),
    "../usage-extract.mjs",
  );
  const r = spawnSync("node", [bin, "--bogus"], { encoding: "utf8" });
  t.is(r.status, 1);
  t.regex(r.stderr, /^usage: Unknown option '--bogus'/);
  t.notRegex(r.stderr, /ERR_PARSE_ARGS/);
});

// ---- review round 3 ---------------------------------------------------------

test("stripComments is string-aware", (t) => {
  t.is(
    stripComments("a /* x */ b", { line: false }).replace(/\s+/g, " "),
    "a b",
  );
  t.is(
    stripComments("a // x\nb", { line: false }),
    "a // x\nb",
    "css keeps //",
  );
  t.is(stripComments("a // x\nb", { line: true }), "a \nb");
  t.is(stripComments(`u('http://x') // c`, { line: true }), `u('http://x') `);
  t.is(
    stripComments(`'/* no */' "// no"`, { line: true }),
    `'/* no */' "// no"`,
  );
  t.is(stripComments("x /* never closed", { line: true }), "x  ");
});

test("rsp: an `export const *Token` helper is a helper too", (t) => {
  const root = tmp();
  rspTree(root, {
    tokens: tokensTs("export const newToken = (x: string) => x;"),
    theme: `${IMPORT}import {newToken} from './tokens';\nnewToken('lit-get'); ${SCALE}`,
  });
  t.is(
    code(() => extractRsp(root, VARS)),
    4,
    "unknown helper declared with const",
  );
  rspTree(root, {
    tokens: tokensTs().replace(
      "export function shadowToken(name, x) { return 1; }",
      "export const shadowToken = (name, x) => 1;",
    ),
  });
  t.is(
    code(() => extractRsp(root, VARS)),
    "no error",
    "a known helper declared with const is still found",
  );
});

test("rsp: trailing comments neither add nor hide names", (t) => {
  const root = tmp();
  rspTree(root, {
    theme: `${IMPORT}export const x = [getToken('lit-get'), colorScale('blue')]; // getToken('lit-weird')\nconst y = getToken('lit-font'); // getToken(bar)\nconst z = getToken('lit-raw'); /* getToken(baz) */\nconst u = 'http://a/b'; const w = getToken('lit-shadow');`,
  });
  const r = extractRsp(root, VARS);
  t.false(r.extra.literals.includes("lit-weird"));
  t.true(
    ["lit-get", "lit-font", "lit-raw", "lit-shadow"].every((n) =>
      r.extra.literals.includes(n),
    ),
  );
});

test("swc: commented-out definitions and VAR( are handled", (t) => {
  const root = tmp();
  swcTree(root, {
    button: `.x { z: token("a-100"); a: VAR(--swc-b-200); b: Var( --swc-a-100 ); c: var(--SWC-x); }`,
  });
  put(
    root,
    `${PKG}/stylesheets/tokens.css`,
    `/* dynamically generated via swc-tokens */\n:root {\n  --swc-a-100: 1;\n  /* old\n  --swc-ghost: 2px;\n  */\n  --swc-b-200: 3; /* --swc-ghost2: 1; */\n}\n`,
  );
  const r = extractSwc(root);
  t.deepEqual(r.names, ["a-100", "b-200"]);
  t.deepEqual(r.extra.referenced.cssVars, ["a-100", "b-200"]);
});

test("git: a repository without tags works with an explicit ref and says so without one", async (t) => {
  const repo = tmp();
  git(repo, "init", "-q", "-b", "main");
  swcTree(repo);
  git(repo, "add", "-A");
  git(repo, "commit", "-qm", "one");
  t.is(listTags({ repo }, SWC.tagPattern).size, 0);
  const out = tmp();
  t.is(await run(opts(repo, out, { ref: "main" })), 0);
  t.is(readOut(out, "usage.next.json").source.ref, "main");
  const e = await run(opts(repo, out)).catch((x) => x);
  t.is(e.code, 1);
  t.regex(e.message, /no release tag/);
  const nongit = tmp();
  t.is(
    code(() => listTags({ repo: nongit }, SWC.tagPattern)),
    1,
  );
});

test("run --diff and --check agree: a missing committed file is exit 2", async (t) => {
  const repo = swcRepo();
  const out = tmp();
  const lines = [];
  t.is(
    await run(opts(repo, out, { diff: true, log: (l) => lines.push(l) })),
    2,
  );
  t.true(
    lines.some((l) =>
      /no committed usage.json: all 4 names would be added/.test(l),
    ),
  );
  t.is(await run(opts(repo, out, { check: true })), 2);
});

test("npm pack never runs package scripts", (t) => {
  t.true(packArgs("14.15.0").includes("--ignore-scripts"));
  t.true(packArgs("14.15.0").includes("@adobe/spectrum-tokens@14.15.0"));
});

for (const [sig, exit] of [
  ["SIGINT", 130],
  ["SIGTERM", 143],
]) {
  test(`${sig} removes scratch directories and exits ${exit}`, async (t) => {
    const lib = new URL("../lib/usage/common.mjs", import.meta.url).href;
    const script = `import { scratch } from ${JSON.stringify(lib)};
      const d = scratch("usage-test-sig-"); console.log(d); setInterval(() => {}, 1000);`;
    const child = spawn("node", ["--input-type=module", "-e", script]);
    let dir = "";
    await new Promise((res) =>
      child.stdout.on("data", (b) => {
        dir += b;
        if (dir.includes("\n")) res();
      }),
    );
    dir = dir.trim();
    t.true(existsSync(dir));
    child.kill(sig);
    const status = await new Promise((res) => child.on("exit", (c) => res(c)));
    t.is(status, exit);
    t.false(existsSync(dir));
  });
}
