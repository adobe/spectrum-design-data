#!/usr/bin/env node
// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

// BASE vs PR render comparison. See README.md.

import { spawn, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { cpus, tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  applyAllowlist,
  batchCase,
  entryKey,
  firstDiff,
  parseAllowlist,
  splitBlocks,
} from "./sheet-vs-batch.mjs";
import {
  matrixFor,
  pairCoverage,
  readComponent,
  renderArgs,
  sample,
  spread,
} from "./matrix.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const NORMALIZE = join(HERE, "../cli-minimum-gate/normalize.jq");
const T_START = Date.now();
const BINDING_WARNING = /no relationship|does not resolve|not resolve/i;

const { values: opt } = parseArgs({
  options: {
    "base-ref": { type: "string" },
    "no-fetch": { type: "boolean", default: false },
    "base-root": { type: "string" },
    "base-cli": { type: "string" },
    "pr-root": { type: "string" },
    "pr-cli": { type: "string" },
    "same-cli": { type: "boolean", default: false },
    data: { type: "string", default: "packages/design-data" },
    components: { type: "string" },
    changed: { type: "boolean", default: false },
    sample: { type: "string", default: "1" },
    seed: { type: "string", default: "0" },
    "png-sample": { type: "string", default: "20" },
    "no-spec-sheet": { type: "boolean", default: false },
    "no-sheet-vs-batch": { type: "boolean", default: false },
    "sheet-allowlist": { type: "string" },
    "sheet-sample": { type: "string" },
    "no-collections": { type: "boolean", default: false },
    "collections-only": { type: "boolean", default: false },
    jobs: { type: "string", default: String(cpus().length) },
    deadline: { type: "string" },
    expect: { type: "string" },
    "expect-from-env": { type: "string" },
    examples: { type: "string", default: "5" },
    out: { type: "string" },
    report: { type: "string" },
    keep: { type: "boolean", default: false },
    help: { type: "boolean", short: "h", default: false },
  },
});

if (opt.help) {
  console.log(readFileSync(join(HERE, "README.md"), "utf8").split("\n## ")[0]);
  process.exit(0);
}

const setup = (msg) => {
  console.error(`render-compare: ${msg}`);
  process.exit(2);
};
const num = (name) => {
  const n = Number(opt[name]);
  if (!Number.isInteger(n) || n < 0) setup(`--${name} must be a whole number`);
  return n;
};
const STEP = Math.max(1, num("sample"));
const SEED = num("seed");
const SHEET_STEP = Math.max(
  1,
  opt["sheet-sample"] === undefined ? STEP : num("sheet-sample"),
);
const PNG_N = num("png-sample");
const JOBS = Math.max(1, num("jobs"));
const EXAMPLES = num("examples");
const DEADLINE = opt.deadline === undefined ? null : num("deadline");
const pastDeadline = () =>
  DEADLINE !== null && Date.now() - T_START >= DEADLINE * 1000;

// ---- expectations (--expect FILE, --expect-from-env VAR) ------------------------------------
// The text is untrusted (a PR body): size-capped, one fenced block, JSON.parse only, strict shape.

const EXPECT_MAX_BYTES = 128 * 1024;
const EXPECT_CATEGORIES = new Set([
  "svg",
  "scene",
  "error",
  "diag",
  "stderr",
  "exit",
  "rowsLost",
  "rowsGained",
  "regrouped",
  "outsideRows",
  "sheetLost",
  "sheetGained",
]);
const own = (o, k) => (Object.hasOwn(o, k) ? o[k] : undefined);
const FENCE = /^```render-compare-expect[ \t]*\r?\n([\s\S]*?)\r?\n```[ \t]*$/gm;

/** The expectations in `text`, or null when there is no block (a plain JSON file is accepted for --expect). */
function parseExpect(text, label, plainJson) {
  if (Buffer.byteLength(text) > EXPECT_MAX_BYTES)
    setup(`${label} is larger than ${EXPECT_MAX_BYTES} bytes.`);
  const blocks = [...text.matchAll(FENCE)].map((m) => m[1]);
  if (blocks.length > 1)
    setup(
      `${label} has ${blocks.length} render-compare-expect blocks; keep one.`,
    );
  if (!blocks.length && !plainJson) return null;
  let v;
  try {
    v = JSON.parse(blocks.length ? blocks[0] : text);
  } catch (e) {
    setup(
      `${label}: the render-compare-expect JSON does not parse: ${e.message}`,
    );
  }
  const bad = (m) => setup(`${label}: ${m}`);
  const isObj = (x) => x && typeof x === "object" && !Array.isArray(x);
  if (!isObj(v) || Object.keys(v).some((k) => k !== "components"))
    bad('expected {"components": {...}} and nothing else.');
  if (!isObj(v.components)) bad('"components" must be an object.');
  for (const [name, spec] of Object.entries(v.components)) {
    if (!isObj(spec)) bad(`"${name}" must be an object.`);
    for (const [k, b] of Object.entries(spec))
      if (
        !EXPECT_CATEGORIES.has(k) ||
        !(
          typeof b === "boolean" ||
          b === "*" ||
          (Number.isInteger(b) && b >= 0)
        )
      )
        bad(
          `"${name}.${k}": categories are ${[...EXPECT_CATEGORIES].join(", ")}; a bound is true, "*", false or a whole number (the most allowed).`,
        );
  }
  return v.components;
}
let expected = null;
if (opt.expect && opt["expect-from-env"])
  setup("use --expect or --expect-from-env, not both.");
if (opt.expect) {
  if (!existsSync(opt.expect)) setup(`no --expect file at ${opt.expect}`);
  expected = parseExpect(
    readFileSync(opt.expect, "utf8"),
    `--expect ${opt.expect}`,
    true,
  );
} else if (opt["expect-from-env"]) {
  const name = opt["expect-from-env"];
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name))
    setup(`--expect-from-env: bad variable name ${name}`);
  expected = parseExpect(process.env[name] ?? "", `$${name}`, false);
}

const run = (cmd, args, o = {}) =>
  new Promise((res) => {
    const p = spawn(cmd, args, {
      cwd: o.cwd,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const out = [];
    const err = [];
    p.stdout.on("data", (d) => out.push(d));
    p.stderr.on("data", (d) => err.push(d));
    p.on("error", (e) =>
      res({ code: 127, stdout: Buffer.alloc(0), stderr: String(e) }),
    );
    p.on("close", (code) =>
      res({
        code,
        stdout: Buffer.concat(out),
        stderr: Buffer.concat(err).toString(),
      }),
    );
  });

// shortcut: a task that has started is not killed at the deadline, so the run can overshoot by one
// batch (the largest component, about 2 minutes on a debug build); set --deadline with that margin.
const pool = async (items, n, fn) => {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length && !pastDeadline()) {
        const k = i++;
        out[k] = await fn(items[k], k);
      }
    }),
  );
  return out;
};

const sha = (s) => createHash("sha1").update(s).digest("hex");

/** Gradient ids hash the label text: number them by first use so a changed label does not show as a diff. */
function numberGradients(text) {
  const seen = new Map();
  return text.replace(/gradient-[0-9a-f]{16}/g, (m) => {
    if (!seen.has(m)) seen.set(m, `gradient-${seen.size}`);
    return seen.get(m);
  });
}
const normSvg = (s) =>
  numberGradients(s).replace(/data-tokens="[^"]*"/g, 'data-tokens=""');

// ---- setup: roots, CLIs, layout ---------------------------------------------------------

const prRoot = resolve(
  opt["pr-root"] ??
    execFileSync("git", ["rev-parse", "--show-toplevel"]).toString().trim(),
);
const DATA = opt.data;
const PROFILE = process.env.RC_PROFILE || "render-compare";
const prCli = resolve(
  opt["pr-cli"] ??
    join(
      prRoot,
      "sdk/target",
      PROFILE === "dev" ? "debug" : PROFILE,
      "design-data",
    ),
);
if (!existsSync(prCli))
  setup(
    `no PR CLI at ${prCli}; build it (cd sdk && cargo build -p design-data-cli${PROFILE === "dev" ? "" : ` --profile ${PROFILE}`}) or pass --pr-cli.`,
  );

// BASE is origin/main, or its merge base with the PR when the PR is behind: main's own newer
// changes are not the PR's. An explicit --base-ref wins.
let baseRef = opt["base-ref"];
const notes = [];
if (!baseRef) {
  baseRef = "origin/main";
  const git = (...a) =>
    execFileSync("git", a, { cwd: prRoot, stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim();
  try {
    if (!opt["no-fetch"]) git("fetch", "-q", "origin", "main");
    const tip = git("rev-parse", "origin/main");
    const mb = git("merge-base", "origin/main", "HEAD");
    if (mb !== tip) {
      baseRef = mb;
      notes.push(
        `PR is ${git("rev-list", "--count", "HEAD..origin/main")} commit(s) behind origin/main: BASE is the merge base ${mb.slice(0, 12)}, not the main tip, so main's own changes do not show as PR diffs.`,
      );
    }
  } catch {
    notes.push(
      "could not fetch or resolve origin/main in the PR root; using the local origin/main ref as is.",
    );
  }
}
let baseRoot = opt["base-root"] && resolve(opt["base-root"]);
let baseCli = opt["base-cli"] && resolve(opt["base-cli"]);
let baseSha = null;
if (!baseRoot || (!baseCli && !opt["same-cli"])) {
  const sub = opt["same-cli"] ? "src" : "ensure";
  console.error(`render-compare: base-cli.sh ${sub} ${baseRef}`);
  const r = await run(join(HERE, "base-cli.sh"), [sub, baseRef], {
    cwd: prRoot,
  });
  process.stderr.write(r.stderr);
  if (r.code !== 0)
    setup("could not get the BASE CLI (see base-cli output above).");
  const dir = r.stdout.toString().trim().split("\n").pop();
  baseRoot ??= join(dir, "src");
  baseCli ??= join(dir, "bin/design-data");
  baseSha = readFileSync(join(dir, "COMMIT"), "utf8").trim();
}
if (opt["same-cli"]) baseCli = prCli;
if (!existsSync(baseCli)) setup(`no BASE CLI at ${baseCli}`);

/** Both trees must be a full repo root: the CLI run from a package directory loads no relationships and every binding fails silently. */
function checkLayout(label, root) {
  const d = join(root, DATA);
  const problems = [];
  if (!existsSync(join(d, "dataset.json")))
    problems.push(`${d}/dataset.json is missing`);
  if (!existsSync(join(root, "packages/design-data-spec/schemas/token-types")))
    problems.push(
      `${root}/packages/design-data-spec/schemas/token-types is missing: without it the CLI does not see a repo and silently uses its embedded dataset instead of this tree`,
    );
  for (const sub of ["visuals", "components", "relationships"]) {
    const p = join(d, sub);
    if (!existsSync(p) || readdirSync(p).length === 0)
      problems.push(`${p} is missing or empty`);
  }
  if (problems.length)
    setup(
      `${label} root ${root} is not a repo-root layout (<root>/${DATA}):\n  ${problems.join("\n  ")}\n` +
        "  Run from the repository root; from inside packages/design-data the CLI loads no relationships and every binding fails.",
    );
}
checkLayout("BASE", baseRoot);
checkLayout("PR", prRoot);

const warnings = [];
if (baseSha) {
  try {
    execFileSync("git", ["merge-base", "--is-ancestor", baseSha, "HEAD"], {
      cwd: prRoot,
      stdio: "ignore",
    });
  } catch {
    warnings.push(
      `PR HEAD does not contain BASE commit ${baseSha}: diffs may come from main, not from the PR. Merge origin/main first.`,
    );
  }
}

// ---- components ------------------------------------------------------------------------

const names = (root, sub) =>
  new Set(
    readdirSync(join(root, DATA, sub))
      .filter((f) => f.endsWith(".json"))
      .map((f) => f.slice(0, -5)),
  );
const available = new Set([
  ...names(baseRoot, "visuals"),
  ...names(prRoot, "visuals"),
]);
let comps;
let selection = "all";
if (opt.components) {
  comps = opt.components
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const bad = comps.filter((c) => !available.has(c));
  if (bad.length) setup(`no visual recipe for: ${bad.join(", ")}`);
  selection = "--components";
} else if (opt.changed) {
  const ref = baseSha ?? baseRef;
  const base = execFileSync("git", ["merge-base", ref, "HEAD"], { cwd: prRoot })
    .toString()
    .trim();
  const files = execFileSync("git", ["diff", "--name-only", base], {
    cwd: prRoot,
  })
    .toString()
    .split("\n")
    .filter(Boolean);
  const untracked = new Set(
    execFileSync("git", ["ls-files", "--others", "--exclude-standard"], {
      cwd: prRoot,
    })
      .toString()
      .split("\n")
      .filter(Boolean),
  );
  files.push(...untracked);
  // A release bump touches only `version` lines of package.json, Cargo.toml and Cargo.lock: no render
  // can move. Any other changed line in such a file (a dependency, a profile, a checksum) still counts.
  const VERSION_LINE =
    /^[+-]\s*("version":\s*"[^"]*",?|version\s*=\s*"[^"]*")\s*$/;
  const versionOnly = (f) => {
    if (
      !/(^|\/)(package\.json|Cargo\.toml|Cargo\.lock)$/.test(f) ||
      untracked.has(f)
    )
      return false;
    const changed = execFileSync("git", ["diff", "-U0", base, "--", f], {
      cwd: prRoot,
      maxBuffer: 256 * 1024 * 1024,
    })
      .toString()
      .split("\n")
      .filter((l) => /^[+-]/.test(l) && !/^(\+\+\+|---) /.test(l));
    return changed.length > 0 && changed.every((l) => VERSION_LINE.test(l));
  };
  const picked = new Set();
  let unmapped = 0;
  let versionOnlyFiles = 0;
  for (const f of files) {
    const m = f.match(
      new RegExp(`^${DATA}/(components|visuals|relationships)/([^/]+)\\.json$`),
    );
    if (m) picked.add(m[2]);
    else if (
      (f.startsWith(`${DATA}/`) || f.startsWith("sdk/")) &&
      !/(^|\/)tests?\/|\.md$|\/(behaviors|guidelines|changelog)\//.test(f)
    ) {
      if (versionOnly(f)) versionOnlyFiles++;
      else unmapped++;
    }
  }
  const vo = versionOnlyFiles
    ? `; ${versionOnlyFiles} version-only file(s) ignored`
    : "";
  if (unmapped) {
    comps = [...available];
    selection = `--changed: ${unmapped} changed file(s) under ${DATA}/ or sdk/ are not per-component (tokens, registry, engine), so every component runs${vo}`;
  } else {
    comps = [...picked].filter((c) => available.has(c));
    selection = `--changed: ${files.length} changed file(s), ${comps.length} component(s)${vo}`;
  }
} else comps = [...available];
comps.sort();

// A component whose recipe exists only in the PR has nothing on BASE to compare against: neutral,
// not vacuous. A recipe BASE has and the PR lacks (deleted, renamed) stays in the run and fails.
const baseVisuals = names(baseRoot, "visuals");
const newRecipes = comps.filter((c) => !baseVisuals.has(c));
comps = comps.filter((c) => baseVisuals.has(c));
const neutralLine = newRecipes.length
  ? `NEUTRAL: new recipe(s) ${newRecipes.join(", ")} have no BASE recipe`
  : "";

// ---- matrix ----------------------------------------------------------------------------

const out = resolve(opt.out ?? mkdtempSync(join(tmpdir(), "render-compare-")));
mkdirSync(out, { recursive: true });
let plans = comps.map((name) => {
  const {
    cases: all,
    params,
    collection,
  } = matrixFor(
    name,
    [
      readComponent(join(baseRoot, DATA), name),
      readComponent(join(prRoot, DATA), name),
    ],
    !opt["no-collections"],
  );
  const cases = sample(
    opt["collections-only"] ? all.filter((c) => collection.has(c.id)) : all,
    STEP,
    SEED,
  );
  return {
    name,
    total: all.length,
    collection: collection.size,
    cases,
    params,
    pairsAll: pairCoverage(params, all),
    pairs: pairCoverage(params, cases),
  };
});
const pairTotal = plans.reduce((n, p) => n + p.pairs.total, 0);
const pairCovered = plans.reduce((n, p) => n + p.pairs.covered, 0);
const totalCases = plans.reduce((n, p) => n + p.total, 0);
const sampled = plans.reduce((n, p) => n + p.cases.length, 0);
console.log(
  `render-compare: BASE ${baseCli}\n                 root ${baseRoot}${baseSha ? ` (${baseSha})` : ""}`,
);
console.log(
  `                PR   ${prCli}\n                 root ${prRoot}${opt["same-cli"] ? " (same CLI for both)" : ""}`,
);
console.log(`components: ${comps.length} (${selection})`);
const collectionTotal = plans.reduce((n, p) => n + p.collection, 0);
console.log(
  `collections: ${collectionTotal} cases (items selected, unselected, disabled, mixed x selection options) in ${
    plans
      .filter((p) => p.collection)
      .map((p) => `${p.name} ${p.collection}`)
      .join(", ") || "no component"
  }`,
);
console.log(
  `matrix: ${totalCases} cases total, ${sampled} run${STEP > 1 ? ` (--sample ${STEP}, seed ${SEED})` : ""}; option-pair cover: ${pairCovered} of ${pairTotal} value pairs covered by the cases run`,
);
const prSha = (() => {
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: prRoot,
      stdio: ["ignore", "pipe", "ignore"],
    })
      .toString()
      .trim();
  } catch {
    return null;
  }
})();
// Fields every report carries; `version` is the report schema version.
const meta = {
  version: 1,
  baseSha,
  prSha,
  selection,
  sample: STEP,
  seed: SEED,
};
const writeReport = (o) =>
  opt.report &&
  writeFileSync(
    resolve(opt.report),
    JSON.stringify({ ...meta, ...o }, null, 2),
  );
for (const n of notes) console.log(`NOTE: ${n}`);
for (const w of warnings) console.log(`WARNING: ${w}`);
if (sampled === 0) {
  if (newRecipes.length) {
    console.log(`\n${neutralLine}`);
    console.log(`\nrender-compare: ${neutralLine}`);
    writeReport({
      result: "NEUTRAL",
      newRecipes,
      changedComponents: {},
      complete: true,
    });
    process.exit(0);
  }
  if (opt.changed && !opt.components) {
    console.log(
      "render-compare: --changed found no changed component, nothing to compare.",
    );
    writeReport({
      result: "NONE",
      newRecipes,
      changedComponents: {},
      complete: true,
    });
    process.exit(0);
  }
  setup("the matrix is empty: nothing to compare.");
}

// ---- render both sides -----------------------------------------------------------------

const sides = [
  { key: "base", root: baseRoot, cli: baseCli },
  { key: "pr", root: prRoot, cli: prCli },
];
const timings = {};
const t0 = Date.now();
const renders = {};
// Written once, before any task: BASE and PR render the same file in parallel, and a rewrite by the
// second task truncates it under the first one's reader ("EOF while parsing" at high --jobs).
mkdirSync(join(out, "cases"), { recursive: true });
for (const p of plans)
  writeFileSync(
    join(out, "cases", `${p.name}.json`),
    JSON.stringify({ states: p.cases }),
  );
await pool(
  plans.flatMap((p) => sides.map((s) => ({ p, s }))),
  JOBS,
  async ({ p, s }) => {
    const dir = join(out, s.key, p.name);
    const cases = join(out, "cases", `${p.name}.json`);
    const r = await run(
      s.cli,
      ["render", "--batch", cases, "--out", dir, "--path", DATA],
      { cwd: s.root },
    );
    let index = null;
    try {
      index = JSON.parse(readFileSync(join(dir, "index.json"), "utf8")).states;
    } catch {
      /* no index: reported as a failed run below */
    }
    renders[`${s.key}/${p.name}`] = {
      code: r.code,
      stderr: r.stderr.split(join(out, s.key)).join("<out>/side"),
      index,
      dir,
    };
  },
);
timings.render = (Date.now() - t0) / 1000;
// A component is compared only when both sides rendered; the rest are reported as skipped.
const skipped = plans
  .filter((p) => !renders[`base/${p.name}`] || !renders[`pr/${p.name}`])
  .map((p) => p.name);
plans = plans.filter((p) => !skipped.includes(p.name));
if (skipped.length)
  console.log(
    `INCOMPLETE: --deadline ${DEADLINE}s reached; ${skipped.length} component(s) not rendered: ${skipped.join(", ")}`,
  );

// ---- jq-normalized scenes and spec sheets ----------------------------------------------

const jqBody = readFileSync(NORMALIZE, "utf8");
async function jqHashes(program, files, onLine) {
  for (let i = 0; i < files.length; i += 400) {
    const r = await run("jq", [
      "-c",
      "-S",
      program,
      ...files.slice(i, i + 400),
    ]);
    if (r.code !== 0) setup(`jq failed: ${r.stderr.slice(0, 300)}`);
    for (const line of r.stdout.toString().split("\n")) if (line) onLine(line);
  }
}
const sceneProgram = `input_filename as $p | ($p | split("/") | last) as $f | [$f, (${jqBody}\n)]`;
async function sceneHashes(dir, ids) {
  const m = new Map();
  await jqHashes(
    sceneProgram,
    ids.map((id) => join(dir, `${id}.scene.json`)),
    (line) => {
      const cut = line.indexOf('",');
      m.set(
        line.slice(2, cut).replace(/\.scene\.json$/, ""),
        sha(numberGradients(line.slice(cut + 2))),
      );
    },
  );
  return m;
}

// ---- compare ---------------------------------------------------------------------------

const t1 = Date.now();
const rep = { components: {}, examples: [], vacuous: [], totals: {} };
const distinct = { base: new Set(), pr: new Set() };
const okCount = { base: 0, pr: 0 };
const bindWarn = { base: 0, pr: 0 };
const T = {
  cases: 0,
  identical: 0,
  labelOnly: 0,
  svgDiff: 0,
  sceneDiff: 0,
  errorDiff: 0,
  diagDiff: 0,
  stderrDiff: 0,
  exitDiff: 0,
  failedBoth: 0,
};
const example = (kind, comp, c, detail) => {
  if (rep.examples.length < EXAMPLES)
    rep.examples.push({ kind, component: comp, id: c.id, case: c, detail });
};
const sceneDiffText = (a, b) => {
  try {
    return execFileSync(
      "bash",
      [
        "-c",
        'diff <(jq -S -f "$3" "$1") <(jq -S -f "$3" "$2") | head -n 12',
        "_",
        a,
        b,
        NORMALIZE,
      ],
      { encoding: "utf8" },
    );
  } catch (e) {
    return String(e.stdout ?? e.message);
  }
};

for (const p of plans) {
  const b = renders[`base/${p.name}`];
  const r = renders[`pr/${p.name}`];
  const c = {
    cases: p.cases.length,
    svgDiff: 0,
    sceneDiff: 0,
    labelOnly: 0,
    errorDiff: 0,
    diagDiff: 0,
    stderrDiff: 0,
    exitDiff: false,
    notes: [],
  };
  rep.components[p.name] = c;
  T.cases += c.cases;
  if (!b.index || !r.index) {
    c.notes.push(
      `no index.json from ${!b.index ? "BASE" : "PR"}: the batch did not run (exit ${b.index ? r.code : b.code}): ${(b.index ? r : b).stderr.trim().slice(0, 300)}`,
    );
    rep.vacuous.push(`${p.name}: ${c.notes[0]}`);
    T.errorDiff += c.cases;
    c.errorDiff = c.cases;
    continue;
  }
  if (b.code !== r.code) {
    c.exitDiff = true;
    T.exitDiff++;
    example(
      "exit code",
      p.name,
      { id: p.name },
      `BASE exit ${b.code}, PR exit ${r.code}`,
    );
  }
  if (b.stderr !== r.stderr) {
    c.stderrDiff = 1;
    T.stderrDiff++;
    const bl = new Set(b.stderr.split("\n"));
    const only = r.stderr
      .split("\n")
      .filter((l) => !bl.has(l))
      .slice(0, 3)
      .join(" | ");
    example(
      "stderr",
      p.name,
      { id: p.name },
      `stderr differs; first PR-only lines: ${only || "(BASE-only lines)"}`,
    );
  }
  const bi = new Map(b.index.map((e) => [e.id, e]));
  const ri = new Map(r.index.map((e) => [e.id, e]));
  const both = [];
  for (const cs of p.cases) {
    const x = bi.get(cs.id);
    const y = ri.get(cs.id);
    const side = (k, e) => {
      if (e && !e.error) {
        okCount[k]++;
        if (
          (e.diagnostics ?? []).some((d) =>
            BINDING_WARNING.test(JSON.stringify(d)),
          )
        )
          bindWarn[k]++;
      }
    };
    side("base", x);
    side("pr", y);
    if (!x || !y) {
      c.errorDiff++;
      continue;
    }
    if (x.error || y.error) {
      if (x.error && y.error && x.error === y.error) T.failedBoth++;
      else {
        c.errorDiff++;
        example(
          "render outcome",
          p.name,
          cs,
          `BASE: ${x.error ?? "ok"} | PR: ${y.error ?? "ok"}`,
        );
      }
      continue;
    }
    if (
      JSON.stringify(x.diagnostics ?? []) !==
      JSON.stringify(y.diagnostics ?? [])
    ) {
      c.diagDiff++;
      example(
        "diagnostics",
        p.name,
        cs,
        `BASE ${JSON.stringify(x.diagnostics).slice(0, 200)} | PR ${JSON.stringify(y.diagnostics).slice(0, 200)}`,
      );
    }
    both.push(cs);
  }
  // Hash-first: byte-identical files normalize identically, so jq and the normalizers
  // run only on the pairs whose bytes differ.
  const sceneSame = new Set();
  for (const cs of both) {
    const f = `${cs.id}.scene.json`;
    const fb = join(b.dir, f);
    const fr = join(r.dir, f);
    if (
      existsSync(fb) &&
      existsSync(fr) &&
      readFileSync(fb).equals(readFileSync(fr))
    )
      sceneSame.add(cs.id);
  }
  const ids = both.map((cs) => cs.id).filter((id) => !sceneSame.has(id));
  const [bs, rs] = await Promise.all([
    sceneHashes(b.dir, ids),
    sceneHashes(r.dir, ids),
  ]);
  for (const cs of both) {
    const sb = readFileSync(join(b.dir, `${cs.id}.svg`), "utf8");
    const sr = readFileSync(join(r.dir, `${cs.id}.svg`), "utf8");
    const nb = normSvg(sb);
    const nr = sb === sr ? nb : normSvg(sr);
    distinct.base.add(sha(nb));
    distinct.pr.add(sb === sr ? sha(nb) : sha(nr));
    let kind = null;
    if (nb !== nr) {
      c.svgDiff++;
      kind = "svg";
      let i = 0;
      while (nb[i] === nr[i]) i++;
      example(
        "svg",
        p.name,
        cs,
        `first difference at char ${i}: BASE …${nb.slice(Math.max(0, i - 40), i + 60)}… | PR …${nr.slice(Math.max(0, i - 40), i + 60)}…`,
      );
    } else if (sb !== sr) c.labelOnly++;
    if (!sceneSame.has(cs.id) && bs.get(cs.id) !== rs.get(cs.id)) {
      c.sceneDiff++;
      kind ??= "scene";
      example(
        "scene",
        p.name,
        cs,
        sceneDiffText(
          join(b.dir, `${cs.id}.scene.json`),
          join(r.dir, `${cs.id}.scene.json`),
        ).trim(),
      );
    }
    if (!kind && sb === sr) T.identical++;
  }
  T.svgDiff += c.svgDiff;
  T.sceneDiff += c.sceneDiff;
  T.labelOnly += c.labelOnly;
  T.errorDiff += c.errorDiff;
  T.diagDiff += c.diagDiff;
}

// vacuous-run detection
// A deadline that skipped every component leaves nothing to judge: INCOMPLETE says it.
for (const k of skipped.length && !T.cases ? [] : ["base", "pr"]) {
  const label = k.toUpperCase();
  if (okCount[k] === 0)
    rep.vacuous.push(`${label} rendered nothing: no case succeeded.`);
  else {
    if (T.cases > 1 && distinct[k].size <= 1)
      rep.vacuous.push(
        `${label}: all ${okCount[k]} rendered cases give one identical SVG.`,
      );
    if (bindWarn[k] / okCount[k] >= 0.5)
      rep.vacuous.push(
        `${label}: ${bindWarn[k]} of ${okCount[k]} cases carry a binding-does-not-resolve warning (wrong layout or missing relationships?).`,
      );
  }
}
timings.compare = (Date.now() - t1) / 1000;

// ---- PNG sample ------------------------------------------------------------------------

const png = { n: 0, diff: 0, examples: [] };
let deadlineHit = skipped.length > 0;
if (PNG_N > 0 && pastDeadline()) deadlineHit = true;
if (PNG_N > 0 && !pastDeadline()) {
  const pool_ = plans.flatMap((p) => {
    const ok = new Set(
      (renders[`base/${p.name}`].index ?? [])
        .filter((e) => !e.error)
        .map((e) => e.id),
    );
    return p.cases.filter((cs) => ok.has(cs.id));
  });
  const picked = spread(pool_, PNG_N);
  const t2 = Date.now();
  await pool(picked, JOBS, async (cs) => {
    const fs = {};
    for (const s of sides) {
      const f = join(out, s.key, `${cs.id}.png`);
      const r = await run(
        s.cli,
        [
          "render",
          ...renderArgs(cs),
          "--path",
          DATA,
          "--format",
          "png",
          "--output",
          f,
        ],
        { cwd: s.root },
      );
      fs[s.key] = {
        code: r.code,
        bytes: existsSync(f) ? readFileSync(f) : null,
      };
    }
    png.n++;
    const same =
      fs.base.code === fs.pr.code &&
      fs.base.bytes &&
      fs.pr.bytes &&
      fs.base.bytes.equals(fs.pr.bytes);
    if (!same) {
      png.diff++;
      if (png.examples.length < EXAMPLES)
        png.examples.push({ id: cs.id, base: fs.base.code, pr: fs.pr.code });
    }
  });
  timings.png = (Date.now() - t2) / 1000;
  if (png.n < picked.length) deadlineHit = true;
}

// ---- spec sheets -----------------------------------------------------------------------

const blockText = (v) => numberGradients(JSON.stringify(v));
/** Leaf paths that differ between two block JSON strings; nodes are keyed by part name. Geometry first. */
function leafDiff(a, b) {
  const flat = (v, path, out) => {
    if (Array.isArray(v))
      v.forEach((e, i) => {
        const part =
          e && typeof e === "object" && typeof e.part === "string" ? e.part : i;
        flat(e, `${path}[${part}]`, out);
      });
    else if (v && typeof v === "object")
      for (const [k, e] of Object.entries(v))
        flat(e, path ? `${path}.${k}` : k, out);
    else out.set(path, JSON.stringify(v));
    return out;
  };
  const x = flat(JSON.parse(a), "", new Map());
  const y = flat(JSON.parse(b), "", new Map());
  const d = [];
  for (const k of new Set([...x.keys(), ...y.keys()]))
    if (x.get(k) !== y.get(k))
      d.push(`${k}: ${x.get(k) ?? "(absent)"} -> ${y.get(k) ?? "(absent)"}`);
  const geo = (l) =>
    /(^|\.)(x|y|w|h|width|height)(:|$)/.test(l.split(": ")[0]) ? 0 : 1;
  d.sort((p, q) => geo(p) - geo(q));
  return d.length > 4
    ? [...d.slice(0, 4), `... ${d.length - 4} more leaf differences`]
    : d;
}

const NEUTRAL_SECTIONS = new Set(["accessibility", "usage", "decision-log"]);
/** Keys of the sections that differ between two `sections` lists (added or removed ones included). */
function sectionKeysChanged(a, b) {
  const by = (l) =>
    new Map((l ?? []).map((sec) => [sec.key, JSON.stringify(sec)]));
  const x = by(a);
  const y = by(b);
  return [...new Set([...x.keys(), ...y.keys()])].filter(
    (k) => x.get(k) !== y.get(k),
  );
}

/** Unified diff of the changed sections, capped at 40 lines. */
function sectionsDiff(a, b, keys) {
  const pick = (l) => (l ?? []).filter((sec) => keys.includes(sec.key));
  const d = mkdtempSync(join(tmpdir(), "rc-sections-"));
  try {
    writeFileSync(join(d, "base"), JSON.stringify(pick(a), null, 2) + "\n");
    writeFileSync(join(d, "pr"), JSON.stringify(pick(b), null, 2) + "\n");
    let text = "";
    try {
      execFileSync("diff", ["-u", join(d, "base"), join(d, "pr")]);
    } catch (e) {
      if (e.code === "ENOENT")
        return ["(diff is not installed: no sections diff)"];
      text = String(e.stdout ?? "");
    }
    const lines = text.split("\n").filter(Boolean).slice(2);
    return lines.length > 40
      ? [...lines.slice(0, 40), `... ${lines.length - 40} more diff lines`]
      : lines;
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
}

let sheetFiles = [];
let prSheetDir = null;
const sheets = {
  run: false,
  components: 0,
  restDiff: [],
  sectionsNeutral: [],
  sceneBlocks: [],
  lost: 0,
  gained: 0,
  regrouped: 0,
  lostComponents: [],
  gainedComponents: [],
  examples: [],
  failed: [],
  byComponent: {},
};
if (!opt["no-spec-sheet"] && pastDeadline()) deadlineHit = true;
if (!opt["no-spec-sheet"] && !pastDeadline()) {
  const t3 = Date.now();
  sheets.run = true;
  const dirs = {};
  const res = await Promise.all(
    sides.map(async (s) => {
      dirs[s.key] = join(out, s.key, "_spec-sheet");
      return run(
        s.cli,
        ["spec-sheet", "--all", "--path", DATA, "-o", dirs[s.key]],
        { cwd: s.root },
      );
    }),
  );
  res.forEach(
    (r, i) =>
      r.code !== 0 &&
      sheets.failed.push(
        `${sides[i].key.toUpperCase()} spec-sheet --all exited ${r.code}: ${r.stderr.slice(0, 200)}`,
      ),
  );
  const list = (d) =>
    existsSync(d)
      ? readdirSync(d).filter((f) => f.endsWith(".json") && f !== "index.json")
      : [];
  const bl = new Set(list(dirs.base));
  const rl = new Set(list(dirs.pr));
  sheets.lostComponents = [...bl]
    .filter((f) => !rl.has(f))
    .map((f) => f.slice(0, -5));
  sheets.gainedComponents = [...rl]
    .filter((f) => !bl.has(f) && !newRecipes.includes(f.slice(0, -5)))
    .map((f) => f.slice(0, -5));
  const common = [...bl].filter((f) => rl.has(f)).sort();
  const wanted =
    opt.components || opt.changed
      ? new Set(comps.map((c) => `${c}.json`))
      : null;
  const files = wanted ? common.filter((f) => wanted.has(f)) : common;
  sheets.components = files.length;
  sheetFiles = files;
  prSheetDir = dirs.pr;
  const program = `input_filename as $p | ($p | split("/") | last) as $f | (${jqBody}\n) | [$f, {rest: del(.pages[]?.blocks[]?.rows), blocks: [.pages[]?.blocks[]? | {b: .id, v: del(.rows)}], rows: [.pages[]?.blocks[]? | {b: .id, r: (.rows // [])}]}]`;
  const load = async (dir) => {
    const m = new Map();
    await jqHashes(
      program,
      files.map((f) => join(dir, f)),
      (line) => {
        const cut = line.indexOf('",');
        m.set(line.slice(2, cut), JSON.parse(line.slice(cut + 2, -1)));
      },
    );
    return m;
  };
  const [bm, rm] = await Promise.all([load(dirs.base), load(dirs.pr)]);
  for (const f of files) {
    const x = bm.get(f);
    const y = rm.get(f);
    const restChanged =
      sha(numberGradients(JSON.stringify(x.rest))) !==
      sha(numberGradients(JSON.stringify(y.rest)));
    const restKeys = restChanged
      ? [...new Set([...Object.keys(x.rest), ...Object.keys(y.rest)])].filter(
          (k) => JSON.stringify(x.rest[k]) !== JSON.stringify(y.rest[k]),
        )
      : [];
    // Allowlist by section key: these sections come from behavior contracts and authored docs, not from
    // relationships, tokens or options (anatomy--api, anatomy--tokens, states and the anatomy gallery live
    // only in `sections` and must keep failing). An unknown or added/removed section fails.
    const secChanged = restKeys.includes("sections")
      ? sectionKeysChanged(x.rest.sections, y.rest.sections)
      : [];
    const sectionsOnly =
      restKeys.length > 0 &&
      restKeys.every((k) => k === "sections") &&
      secChanged.every((k) => NEUTRAL_SECTIONS.has(k));
    const sb = (sheets.byComponent[f.slice(0, -5)] = {
      rowsLost: 0,
      rowsGained: 0,
      regrouped: 0,
      outsideRows: restChanged && !sectionsOnly ? 1 : 0,
    });
    if (restChanged && sectionsOnly)
      sheets.sectionsNeutral.push({
        component: f.slice(0, -5),
        sections: secChanged,
        diff: sectionsDiff(x.rest.sections, y.rest.sections, secChanged),
      });
    else if (restChanged)
      sheets.restDiff.push(
        `${f.slice(0, -5)} (${restKeys.map((k) => (k === "sections" ? `sections[${secChanged.join(",")}]` : k)).join("/")})`,
      );
    if (restChanged) {
      const yb = new Map(y.blocks.map((blk) => [blk.b, blk.v]));
      const xb = new Map(x.blocks.map((blk) => [blk.b, blk.v]));
      for (const [id, v] of xb) {
        const w = yb.get(id);
        const diffs = w ? leafDiff(blockText(v), blockText(w)) : ["block lost"];
        if (diffs.length)
          sheets.sceneBlocks.push({
            component: f.slice(0, -5),
            block: id,
            diffs,
          });
      }
      for (const id of yb.keys())
        if (!xb.has(id))
          sheets.sceneBlocks.push({
            component: f.slice(0, -5),
            block: id,
            diffs: ["block gained"],
          });
    }
    const occ = (m) => {
      const o = new Map();
      for (const blk of m.rows)
        for (const row of blk.r) {
          const k = JSON.stringify(row);
          if (!o.has(k)) o.set(k, []);
          o.get(k).push(blk.b);
        }
      return o;
    };
    const ox = occ(x);
    const oy = occ(y);
    for (const k of new Set([...ox.keys(), ...oy.keys()])) {
      const a = ox.get(k) ?? [];
      const bb = oy.get(k) ?? [];
      const lost = Math.max(0, a.length - bb.length);
      const gained = Math.max(0, bb.length - a.length);
      sheets.lost += lost;
      sheets.gained += gained;
      sb.rowsLost += lost;
      sb.rowsGained += gained;
      if (lost && sheets.examples.length < EXAMPLES)
        sheets.examples.push({
          component: f.slice(0, -5),
          kind: "lost",
          row: k.slice(0, 160),
        });
      if (gained && sheets.examples.length < EXAMPLES)
        sheets.examples.push({
          component: f.slice(0, -5),
          kind: "gained",
          row: k.slice(0, 160),
        });
      if (
        a.length &&
        bb.length &&
        JSON.stringify([...a].sort()) !== JSON.stringify([...bb].sort())
      ) {
        sheets.regrouped += Math.min(a.length, bb.length);
        sb.regrouped += Math.min(a.length, bb.length);
      }
    }
  }
  timings.specSheet = (Date.now() - t3) / 1000;
}

// ---- sheet vs batch --------------------------------------------------------------------
// Every spec-sheet block draws a request; the batch render of that request on the PR CLI must resolve to
// the same values (fill, stroke, sizes, text). Scene metadata (relationship, uuid, tokens) is not compared.

const svb = {
  run: false,
  blocks: 0,
  requests: 0,
  noRequest: 0,
  checked: 0,
  fresh: [],
  allowed: [],
  stale: [],
  failed: [],
};
if (sheets.run && !opt["no-sheet-vs-batch"] && !pastDeadline()) {
  const t4 = Date.now();
  svb.run = true;
  const allowFile = resolve(opt["sheet-allowlist"] ?? join(HERE, "sheet-vs-batch-allowlist.json"));
  let allowlist = [];
  try {
    allowlist = parseAllowlist(readFileSync(allowFile, "utf8"));
  } catch (e) {
    setup(`sheet allowlist ${allowFile}: ${e.message}`);
  }
  const divergences = [];
  const checked = new Set();
  await pool(sheetFiles, JOBS, async (f) => {
    const comp = f.slice(0, -5);
    const sheet = JSON.parse(readFileSync(join(prSheetDir, f), "utf8"));
    const { checkable: blocks, skipped } = splitBlocks(
      (sheet.pages ?? []).flatMap((pg) => pg.blocks ?? []),
    );
    svb.noRequest += skipped;
    const picked = blocks.filter((_, i) => i % SHEET_STEP === 0);
    svb.blocks += picked.length;
    // hash-first: identical requests render once
    const uniq = new Map();
    for (const b of picked) {
      const k = JSON.stringify(b.render.request);
      if (!uniq.has(k)) uniq.set(k, uniq.size);
    }
    svb.requests += uniq.size;
    if (!uniq.size) return;
    const dir = join(out, "sheet-vs-batch", comp);
    mkdirSync(dir, { recursive: true });
    const cases = join(dir, "cases.json");
    writeFileSync(
      cases,
      JSON.stringify({
        states: [...uniq].map(([k, i]) => batchCase(JSON.parse(k), `r${i}`)),
      }),
    );
    const r = await run(
      prCli,
      ["render", "--batch", cases, "--out", join(dir, "out"), "--path", DATA],
      { cwd: prRoot },
    );
    if (r.code !== 0 && !existsSync(join(dir, "out", "index.json"))) {
      svb.failed.push(`${comp}: batch render exited ${r.code}: ${r.stderr.slice(0, 200)}`);
      return;
    }
    for (const b of picked) {
      const id = `r${uniq.get(JSON.stringify(b.render.request))}`;
      const sf = join(dir, "out", `${id}.scene.json`);
      if (!existsSync(sf)) {
        svb.failed.push(`${comp} / ${b.id}: batch produced no scene for the block's request`);
        continue;
      }
      checked.add(entryKey(comp, b.id));
      const diff = firstDiff(b.render.scene, JSON.parse(readFileSync(sf, "utf8")));
      if (diff) divergences.push({ component: comp, block: b.id, diff });
    }
  });
  svb.checked = checked.size;
  Object.assign(svb, applyAllowlist(divergences, checked, allowlist));
  svb.allowlistKeys = allowlist.map((e) => entryKey(e.component, e.block));
  timings.sheetVsBatch = (Date.now() - t4) / 1000;
}
const svbFail =
  svb.run && (svb.fresh.length || svb.stale.length || svb.failed.length);

// ---- report ----------------------------------------------------------------------------

const sheetFail =
  sheets.run &&
  (sheets.failed.length ||
    sheets.restDiff.length ||
    sheets.lost ||
    sheets.gained ||
    sheets.regrouped ||
    sheets.lostComponents.length ||
    sheets.gainedComponents.length);
const diffs =
  T.svgDiff +
  T.sceneDiff +
  T.errorDiff +
  T.diagDiff +
  T.stderrDiff +
  T.exitDiff +
  png.diff;
const fail = rep.vacuous.length > 0 || diffs > 0 || sheetFail || svbFail;
const incomplete = deadlineHit;

// Per component, the categories that differ and by how much (only non-zero ones).
const changedComponents = {};
const bump = (name, k, n) => {
  if (n) (changedComponents[name] ??= {})[k] = n;
};
for (const [name, c] of Object.entries(rep.components)) {
  bump(name, "svg", c.svgDiff);
  bump(name, "scene", c.sceneDiff);
  bump(name, "error", c.errorDiff);
  bump(name, "diag", c.diagDiff);
  bump(name, "stderr", c.stderrDiff);
  bump(name, "exit", c.exitDiff ? 1 : 0);
}
for (const [name, b] of Object.entries(sheets.byComponent))
  for (const [k, n] of Object.entries(b)) bump(name, k, n);
for (const name of sheets.lostComponents) bump(name, "sheetLost", 1);
for (const name of sheets.gainedComponents) bump(name, "sheetGained", 1);

// EXPECTED/UNEXPECTED applies to a run that found diffs and is complete and not vacuous. Every
// differing component must be declared, each category within its bound. PNG differences are the
// same pixels as SVG differences, so they are allowed only when an SVG difference was declared.
const verdict = { declared: expected ? Object.keys(expected) : null };
if (expected && fail && !rep.vacuous.length && !incomplete) {
  const bad = [];
  for (const [name, cats] of Object.entries(changedComponents)) {
    const spec = own(expected, name);
    if (!spec) {
      bad.push(
        `${name}: not declared (${Object.entries(cats)
          .map(([k, n]) => `${k} ${n}`)
          .join(", ")})`,
      );
      continue;
    }
    for (const [k, n] of Object.entries(cats)) {
      const b = own(spec, k);
      if (!(b === true || b === "*" || (Number.isInteger(b) && n <= b)))
        bad.push(
          `${name}: ${k} ${n} (declared ${b === undefined ? "nothing" : JSON.stringify(b)})`,
        );
    }
  }
  if (png.diff && !T.svgDiff)
    bad.push(`png: ${png.diff} differ with no SVG difference`);
  for (const f of sheets.failed) bad.push(f);
  verdict.unexpected = bad;
  verdict.result = bad.length ? "UNEXPECTED" : "EXPECTED";
  verdict.declaredButIdentical = Object.keys(expected).filter(
    (n) => !changedComponents[n],
  );
}

const pad = (s, n) => String(s).padEnd(n);
console.log(
  "\ncomponent".padEnd(32) + "cases  svg  scene  label-only  error  diag",
);
for (const [name, c] of Object.entries(rep.components))
  console.log(
    `${pad(name, 31)} ${pad(c.cases, 6)} ${pad(c.svgDiff, 4)} ${pad(c.sceneDiff, 6)} ${pad(c.labelOnly, 11)} ${pad(c.errorDiff, 6)} ${c.diagDiff}`,
  );
console.log(
  `\ncases run: ${T.cases}; identical (byte): ${T.identical}; label/gradient-id only: ${T.labelOnly}; failed identically on both: ${T.failedBoth}`,
);
console.log(
  `distinct SVG outputs: BASE ${distinct.base.size}, PR ${distinct.pr.size}; rendered ok: BASE ${okCount.base}, PR ${okCount.pr}; binding warnings: BASE ${bindWarn.base}, PR ${bindWarn.pr}`,
);
console.log(
  `diffs: svg ${T.svgDiff}, scene ${T.sceneDiff}, outcome ${T.errorDiff}, diagnostics ${T.diagDiff}, stderr ${T.stderrDiff} component(s), exit code ${T.exitDiff} component(s)`,
);
if (PNG_N > 0) console.log(`png sample: ${png.n} compared, ${png.diff} differ`);
if (sheets.run) {
  console.log(
    `spec-sheet --all: ${sheets.components} components compared; rows lost ${sheets.lost}, gained ${sheets.gained}, regrouped ${sheets.regrouped}; sheets differing outside rows ${sheets.restDiff.length}`,
  );
  if (sheets.restDiff.length)
    console.log(
      `  outside-rows diff: ${sheets.restDiff.slice(0, 10).join(", ")}`,
    );
  if (sheets.sectionsNeutral.length) {
    console.log(
      `spec-sheet sections changed (neutral): ${sheets.sectionsNeutral.length} component(s): ${sheets.sectionsNeutral.map((e) => e.component).join(", ")}`,
    );
    for (const e of sheets.sectionsNeutral.slice(0, 5))
      console.log(
        `  sections diff ${e.component} [${e.sections.join(",")}]:\n    ${e.diff.join("\n    ")}`,
      );
    if (sheets.sectionsNeutral.length > 5)
      console.log(
        `  ... ${sheets.sectionsNeutral.length - 5} more component(s) with a sections diff (not printed)`,
      );
  }
  if (sheets.lostComponents.length)
    console.log(`  sheets lost: ${sheets.lostComponents.join(", ")}`);
  if (sheets.gainedComponents.length)
    console.log(`  sheets gained: ${sheets.gainedComponents.join(", ")}`);
  for (const f of sheets.failed) console.log(`  ${f}`);
  if (sheets.sceneBlocks.length)
    console.log(
      `  spec-sheet scenes differ in ${sheets.sceneBlocks.length} block(s):`,
    );
  for (const e of sheets.sceneBlocks.slice(0, EXAMPLES))
    console.log(
      `    ${e.component} / ${e.block}\n      ${e.diffs.join("\n      ")}`,
    );
  for (const e of sheets.examples)
    console.log(`  ${e.kind} row in ${e.component}: ${e.row}`);
}
if (svb.run) {
  const allowedBlocks = new Set(svb.allowlistKeys);
  console.log(
    `sheet vs batch: ${svb.checked} block(s) checked, ${svb.noRequest} without render.request not checked (${svb.requests} distinct request(s)); new divergences ${svb.fresh.length}, allowlisted ${svb.allowed.length}, stale allowlist entries ${svb.stale.length}`,
  );
  for (const e of svb.fresh.slice(0, Math.max(EXAMPLES, 20)))
    console.log(`  DIVERGES ${entryKey(e.component, e.block)}${allowedBlocks.has(entryKey(e.component, e.block)) ? " (allowlisted block, different first diff)" : ""}\n      ${e.diff}`);
  for (const e of svb.stale)
    console.log(`  STALE allowlist entry (no longer diverges): ${entryKey(e.component, e.block)}`);
  for (const f of svb.failed) console.log(`  ${f}`);
}
for (const e of rep.examples)
  console.log(
    `\nexample [${e.kind}] ${e.component} ${e.id}${e.case?.options ? " " + JSON.stringify({ size: e.case.size, states: e.case.states, options: e.case.options, mode: [e.case.colorScheme, e.case.scale], label: e.case.label, icon: e.case.icon }) : ""}\n  ${String(e.detail).split("\n").join("\n  ")}`,
  );
for (const v of rep.vacuous) console.log(`\nVACUOUS RUN: ${v}`);
if (neutralLine) console.log(`\n${neutralLine}`);

const total =
  timings.render +
  timings.compare +
  (timings.png ?? 0) +
  (timings.specSheet ?? 0);
console.log(
  `\ntimings (s): render ${timings.render.toFixed(1)}, compare ${timings.compare.toFixed(1)}${PNG_N ? `, png ${timings.png?.toFixed(1)}` : ""}${sheets.run ? `, spec-sheet ${timings.specSheet.toFixed(1)}` : ""}${svb.run ? `, sheet-vs-batch ${timings.sheetVsBatch.toFixed(1)}` : ""}, total ${total.toFixed(1)}`,
);
if (verdict.unexpected?.length)
  console.log(
    `\nUNEXPECTED differences (not declared in the render-compare-expect block):\n  ${verdict.unexpected.join("\n  ")}`,
  );
if (verdict.declaredButIdentical?.length)
  console.log(
    `\nNOTE: declared but identical: ${verdict.declaredButIdentical.join(", ")}`,
  );
const result = incomplete
  ? "INCOMPLETE"
  : rep.vacuous.length
    ? "VACUOUS"
    : fail
      ? (verdict.result ?? "FAIL")
      : "PASS";
const lastLine = {
  INCOMPLETE: `INCOMPLETE (--deadline ${DEADLINE}s reached: ${skipped.length} component(s) not rendered${skipped.length ? "" : ", later phases skipped"}; exit 2)`,
  VACUOUS: "VACUOUS (exit 2)",
  EXPECTED: `EXPECTED (${Object.keys(changedComponents).length} differing component(s), all declared)`,
  UNEXPECTED: `UNEXPECTED (${verdict.unexpected?.length} undeclared difference(s))`,
  FAIL: "FAIL",
  PASS: newRecipes.length
    ? `PASS (${neutralLine}; the other components compared)`
    : "PASS",
}[result];

const summary = {
  result,
  complete: !incomplete,
  skipped,
  deadline: DEADLINE,
  changedComponents,
  expect: expected ? verdict : null,
  newRecipes,
  totals: T,
  distinct: { base: distinct.base.size, pr: distinct.pr.size },
  png,
  sheets,
  sheetVsBatch: svb,
  vacuous: rep.vacuous,
  warnings,
  components: rep.components,
  examples: rep.examples,
  timings,
  matrix: { total: totalCases, run: sampled },
};
writeReport(summary);
if (!fail && !incomplete && !opt.keep && !opt.out)
  rmSync(out, { recursive: true, force: true });
else console.log(`outputs kept in ${out}`);
console.log(`\nrender-compare: ${lastLine}`);
process.exit(
  result === "INCOMPLETE" || result === "VACUOUS"
    ? 2
    : result === "FAIL" || result === "UNEXPECTED"
      ? 1
      : 0,
);
