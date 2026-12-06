#!/usr/bin/env node
// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0

// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { DEFAULT_GROUPS, MODES } from "./lib/metrics.mjs";
import {
  legacyNamesFromReadme,
  sourceDetailFromReadme,
  sourceRefFromReadme,
} from "./lib/readme.mjs";
import { compactReport } from "./lib/history.mjs";
import { buildReport, renderMarkdown } from "./lib/report.mjs";
import { appendHistory, HISTORY_PATH } from "./lib/validate-history.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const DATA = "packages/design-data";

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    history: { type: "string" },
    "from-report": { type: "string" },
    cli: { type: "string" },
    out: { type: "string" },
    date: { type: "string" },
    groups: { type: "string" },
    "swc-repo": { type: "string" },
    "no-stability-check": { type: "boolean" },
  },
});

function writeHistoryLine(report) {
  const path = resolve(opt.history ?? HISTORY_PATH);
  try {
    appendHistory(path, compactReport(report));
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
  console.error(`wrote ${path}`);
}

if (positionals[0] === "history" && opt["from-report"]) {
  let report;
  try {
    report = JSON.parse(readFileSync(resolve(opt["from-report"]), "utf8"));
  } catch (e) {
    console.error(
      `${opt["from-report"]}: cannot read the report JSON (${e.message})`,
    );
    process.exit(1);
  }
  writeHistoryLine(report);
  process.exit(0);
}

function findCli() {
  if (opt.cli) return resolve(opt.cli);
  for (const p of ["sdk/target/release", "sdk/target/debug"]) {
    const c = join(ROOT, p, "design-data");
    if (existsSync(c)) return c;
  }
  console.error(
    "No design-data CLI found in sdk/target/{release,debug}. Build one (cargo build -p design-data-cli) or pass --cli <path>.",
  );
  process.exit(2);
}

const cli = findCli();
const exec = (args) => {
  try {
    return execFileSync(cli, args, {
      cwd: ROOT,
      maxBuffer: 1 << 30,
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (e) {
    throw new Error(
      `design-data ${args.join(" ")} failed: ${e.stderr?.toString() || e.message}`,
    );
  }
};
const run = (...args) => JSON.parse(exec(args));
const query = (platform, extra = ["--format", "json"]) =>
  run(
    "query",
    `${DATA}/tokens`,
    "--filter",
    "",
    ...(platform ? ["--platform", platform] : []),
    ...extra,
  );
const dtcg = (platform) =>
  Object.fromEntries(
    MODES.map(([cs, sc]) => [
      `${cs}-${sc}`,
      query(platform, [
        "--format",
        "dtcg",
        "--color-scheme",
        cs,
        "--scale",
        sc,
      ]),
    ]),
  );

const byUuidKey = (a) =>
  JSON.stringify([...a].map((r) => JSON.stringify(r)).sort());

const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
const readme = (id) => {
  const p = join(ROOT, "platforms", id, "README.md");
  return existsSync(p) ? readFileSync(p, "utf8") : "";
};

// SWC component CSS: token("name") and var(--swc-name) references. Dot
// directories (.storybook docs styling) are not component CSS.
function swcUsed(repo) {
  const tokenNames = new Set();
  const varNames = new Set();
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.name === "node_modules" || e.name.startsWith(".")) continue;
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".css")) {
        const t = readFileSync(p, "utf8");
        for (const x of t.matchAll(/token\(\s*["']([a-z0-9-]+)["']\s*\)/g)) {
          tokenNames.add(x[1]);
        }
        for (const x of t.matchAll(/var\(\s*--swc-([a-z0-9-]+)/g)) {
          varNames.add(x[1]);
        }
      }
    }
  };
  walk(join(repo, "gen2/packages/swc"));
  return { tokenNames: [...tokenNames].sort(), varNames: [...varNames].sort() };
}

const check = !opt["no-stability-check"];
const groups = opt.groups ? readJson(opt.groups) : DEFAULT_GROUPS;
const gaps = readJson(
  join(ROOT, ".github/scripts/platform-recipe-gaps-baseline.json"),
);
const configured = new Set(
  [
    ...readFileSync(join(ROOT, ".design-data.toml"), "utf8").matchAll(
      /^([\w-]+)\s*=\s*"platforms\//gm,
    ),
  ].map((m) => m[1]),
);

const platforms = {};
const skipped = [];
const dirs = readdirSync(join(ROOT, "platforms"), { withFileTypes: true })
  .filter((e) => e.isDirectory())
  .map((e) => e.name)
  .sort();
for (const id of new Set([...dirs, ...Object.values(groups).flat()])) {
  const mp = join(ROOT, "platforms", id, "manifest.json");
  if (!existsSync(mp)) skipped.push(`${id} (no manifest)`);
  else if (!configured.has(id)) {
    skipped.push(`${id} (no .design-data.toml entry)`);
  } else {
    const text = readme(id);
    const records = query(id);
    const sourceRef = sourceRefFromReadme(text);
    platforms[id] = {
      records,
      recordsUnstable: check
        ? byUuidKey(records) !== byUuidKey(query(id))
        : null,
      dtcg: dtcg(id),
      ...(check ? { dtcg2: dtcg(id) } : {}),
      foundationPin: readJson(mp).foundationVersion,
      sourceRef,
      sourceRefDetail: sourceRef
        ? sourceDetailFromReadme(text)
        : `no name@sha reference found in platforms/${id}/README.md`,
      legacyNames: legacyNamesFromReadme(text),
      recipeGaps: gaps[id]?.gaps?.length ?? null,
    };
  }
}

const byUuid = new Map();
for (const dir of ["tokens", "relationships"]) {
  const d = join(ROOT, DATA, dir);
  for (const f of readdirSync(d)
    .filter((x) => x.endsWith(".json"))
    .sort()) {
    for (const r of readJson(join(d, f))) if (r.uuid) byUuid.set(r.uuid, r);
  }
}

const report = buildReport({
  foundation: query(null),
  foundationDtcg: dtcg(null),
  legacyEntries: run("dump-legacy-keys", `${DATA}/tokens`),
  byUuid,
  groups,
  platforms,
  skipped: skipped.sort(),
  usedSwc: opt["swc-repo"] ? swcUsed(resolve(opt["swc-repo"])) : null,
  asOf: {
    repoSha: execFileSync("git", ["rev-parse", "--short=9", "HEAD"], {
      cwd: ROOT,
    })
      .toString()
      .trim(),
    datasetVersion: readJson(join(ROOT, DATA, "package.json")).version,
    cliVersion: execFileSync(cli, ["--version"]).toString().trim(),
    ...(opt.date ? { date: opt.date } : {}),
  },
});

const md = renderMarkdown(report);
if (positionals[0] === "history") {
  writeHistoryLine(report);
} else if (opt.out) {
  mkdirSync(opt.out, { recursive: true });
  writeFileSync(
    join(opt.out, "platform-metrics.json"),
    `${JSON.stringify(report, null, 2)}\n`,
  );
  writeFileSync(join(opt.out, "platform-metrics.md"), `${md}\n`);
} else {
  process.stdout.write(`${md}\n`);
}
