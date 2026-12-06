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
import { legacyNamesFromReadme, sourceRefFromReadme } from "./lib/readme.mjs";
import { buildReport, renderMarkdown } from "./lib/report.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const DATA = "packages/design-data";

const { values: opt } = parseArgs({
  options: {
    cli: { type: "string" },
    out: { type: "string" },
    date: { type: "string" },
    groups: { type: "string" },
    "swc-repo": { type: "string" },
  },
});

function buildCli() {
  const target = join(process.env.HOME, "sdd-targets/metricsreport");
  execFileSync(
    "cargo",
    ["build", "--manifest-path", "sdk/Cargo.toml", "-p", "design-data-cli"],
    {
      cwd: ROOT,
      stdio: "inherit",
      env: { ...process.env, CARGO_TARGET_DIR: target, CARGO_BUILD_JOBS: "3" },
    },
  );
  return join(target, "debug/design-data");
}

const cli = resolve(opt.cli ?? buildCli());
const run = (...args) =>
  JSON.parse(
    execFileSync(cli, args, {
      cwd: ROOT,
      maxBuffer: 1 << 30,
      stdio: ["ignore", "pipe", "ignore"],
    }),
  );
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

// A platform whose resolved values differ between two runs cannot be reported reproducibly.
const canon = (m) =>
  JSON.stringify(
    Object.entries(m)
      .sort(([x], [y]) => (x < y ? -1 : 1))
      .map(([k, v]) => [
        k,
        Object.entries(v).sort(([x], [y]) => (x < y ? -1 : 1)),
      ]),
  );
const stableDtcg = (id) => {
  const a = dtcg(id);
  const b = dtcg(id);
  return { dtcg: a, dtcgUnstable: canon(a) !== canon(b) };
};

const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
const readme = (id) => {
  const p = join(ROOT, "platforms", id, "README.md");
  return existsSync(p) ? readFileSync(p, "utf8") : "";
};

// SWC component CSS: token("name") and var(--swc-name) references.
function swcUsed(repo) {
  const names = new Set();
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.name === "node_modules" || e.name.startsWith(".")) continue;
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".css")) {
        const t = readFileSync(p, "utf8");
        for (const x of t.matchAll(/token\(\s*["']([a-z0-9-]+)["']\s*\)/g))
          names.add(x[1]);
        for (const x of t.matchAll(/var\(\s*--swc-([a-z0-9-]+)/g))
          names.add(x[1]);
      }
    }
  };
  walk(join(repo, "gen2/packages/swc"));
  return [...names].sort();
}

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
  else if (!configured.has(id))
    skipped.push(`${id} (no .design-data.toml entry)`);
  else {
    const text = readme(id);
    platforms[id] = {
      records: query(id),
      ...stableDtcg(id),
      foundationPin: readJson(mp).foundationVersion,
      sourceRef: sourceRefFromReadme(text),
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
    cliVersion: execFileSync(cli, ["--version"]).toString().trim(),
    ...(opt.date ? { date: opt.date } : {}),
  },
});

const md = renderMarkdown(report);
if (opt.out) {
  mkdirSync(opt.out, { recursive: true });
  writeFileSync(
    join(opt.out, "platform-metrics.json"),
    `${JSON.stringify(report, null, 2)}\n`,
  );
  writeFileSync(join(opt.out, "platform-metrics.md"), `${md}\n`);
} else {
  process.stdout.write(`${md}\n`);
}
