// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

// Builds dist/: one `design-data site` build per platform, platforms.json and the
// landing page. To add a platform, add one entry here.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  cpSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildBehaviorMap } from "./behavior-map.mjs";

// Platform key bindings; the replay labels keys with them. A platform with none (iOS) shows intents only.
const keyBindings = { "react-spectrum": "web" };

const platforms = [
  {
    id: "react-spectrum",
    label: "React Spectrum",
    path: "rsp/",
    description: "Foundation recipes with the React Spectrum cascade.",
  },
  {
    id: "ios",
    label: "Spectrum iOS",
    path: "spios/",
    description: "The iOS platform manifest; button renders as button-ios.",
  },
];

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../..");
const dist = join(here, "dist");
const cli = join(
  resolve(root, process.env.CARGO_TARGET_DIR ?? "sdk/target"),
  "debug/design-data",
);
const run = (cmd, args, cwd) =>
  execFileSync(cmd, args, { cwd, stdio: "inherit" });

run("cargo", ["build", "-p", "design-data-cli"], join(root, "sdk"));
// The slim WASM engine (proposal 015) every site loads; never committed.
const engineDir = join(root, "sdk/wasm-visual");
run("node", ["scripts/build.mjs", "web"], engineDir);
// The behavior runner the Behavior tab loads when it opens (private package; never imported by
// the explorer's first paint).
const behaviorDir = join(root, "sdk/wasm-behavior");
run("node", ["scripts/build.mjs", "web"], behaviorDir);
rmSync(dist, { recursive: true, force: true });
for (const p of platforms)
  run(
    cli,
    [
      "site",
      "--platform",
      p.id,
      "--engine",
      join(engineDir, "pkg/web"),
      ...(keyBindings[p.id] ? ["--key-platform", keyBindings[p.id]] : []),
      "--out",
      join(dist, p.path),
    ],
    root,
  );
mkdirSync(dist, { recursive: true });
// One copy of the runner for every platform page (they load it from ../behavior-engine/). Its
// URLs carry a content hash, stamped into each page here, so a new runner is never served stale.
const engineOut = join(dist, "behavior-engine");
mkdirSync(engineOut, { recursive: true });
const engineHash = createHash("sha256");
for (const f of [
  "design_data_wasm_behavior.js",
  "design_data_wasm_behavior_bg.wasm",
]) {
  copyFileSync(join(behaviorDir, "pkg/web", f), join(engineOut, f));
  engineHash.update(readFileSync(join(engineOut, f)));
}
const engineId = engineHash.digest("hex").slice(0, 16);
for (const p of platforms) {
  const page = join(dist, p.path, "index.html");
  const html = readFileSync(page, "utf8");
  if (!html.includes("__BEHAVIOR_ENGINE_ID__"))
    throw new Error(`${p.path}index.html has no behavior engine id to stamp`);
  writeFileSync(page, html.replaceAll("__BEHAVIOR_ENGINE_ID__", engineId));
}
writeFileSync(
  join(dist, "platforms.json"),
  JSON.stringify(platforms, null, 2) + "\n",
);
copyFileSync(join(here, "landing.html"), join(dist, "index.html"));
// Browsers ask for /favicon.ico at the site root, so every page picks it up.
copyFileSync(join(here, "favicon.ico"), join(dist, "favicon.ico"));

// Generated spec sheets (draft): one per component with relationships, plus index.json, from
// current data on every build. data/ is generated and not committed; dist/specs/ is the page
// that draws it. Changelogs are the committed packages/design-data/changelog/<component>.json
// (`design-data changelog`), copied next to the sheets.
const data = join(here, "data");
const changelogs = join(root, "packages/design-data/changelog");
rmSync(data, { recursive: true, force: true });

// Spec-sheet scenes bake label widths in, so a kit-measured Adobe Clean table (hck9.10) makes
// them S2-accurate. Best effort: any failure falls back to the committed Source Sans 3 default.
// The table is derived from a licensed font: it stays in the git-ignored cache and is never
// copied to dist/. The site builds above keep the default table, which the explorer ships.
// Shells out because docs/hub-prototype does not depend on tools/platform-capture.
function kitTextMetrics() {
  const table = join(
    root,
    "tools/platform-capture/.cache/text-metrics/adobe-clean-spectrum-vf.json",
  );
  try {
    execFileSync("node", ["adapters/text-metrics/cli.mjs", "--out", table], {
      cwd: join(root, "tools/platform-capture"),
      stdio: ["ignore", "ignore", "pipe"],
      timeout: 300000,
    });
    const { generated, test700At14px } = JSON.parse(
      readFileSync(table, "utf8"),
    ).meta;
    console.log(
      `spec sheets: kit text metrics (generated ${generated}, Test/700/14px = ${test700At14px} px)`,
    );
    return ["--text-metrics", table];
  } catch (e) {
    const lines = String(e.stderr || e.message)
      .trim()
      .split("\n");
    const why = lines.find((l) => /Error/.test(l)) ?? lines[0];
    console.warn(
      `warning: kit text metrics unavailable (${why}); spec sheets use the Source Sans 3 default (about 6.6% wider than S2)`,
    );
    return [];
  }
}

run(
  cli,
  [
    "spec-sheet",
    "--all",
    "--svg",
    ...kitTextMetrics(),
    "--changelog-dir",
    changelogs,
    "-o",
    join(data, "sheets"),
  ],
  root,
);

// Keyboard and ARIA map and coverage board: generated from the contracts, the platform key
// bindings and the exemption registry. A platform with no bindings file (iOS) shows intents only.
const sheetIndex = JSON.parse(
  readFileSync(join(data, "sheets/index.json"), "utf8"),
).components;
writeFileSync(
  join(data, "behavior-map.json"),
  JSON.stringify(
    buildBehaviorMap(
      join(root, "packages/design-data"),
      platforms.map((p) => ({ ...p, bindings: keyBindings[p.id] })),
      sheetIndex,
    ),
  ) + "\n",
);
// The interaction flag diagram every pointer or keyboard control shares, found by running the
// runner (`behavior graph --layer interaction`); each contract sheet's diagram notes link to it.
const interactionArgs = ["behavior", "graph", "button", "--layer", "interaction"];
const cliOut = (...a) => execFileSync(cli, a, { cwd: root, encoding: "utf8" });
writeFileSync(
  join(data, "interaction-graph.json"),
  JSON.stringify({
    graph: JSON.parse(cliOut(...interactionArgs)),
    svg: cliOut(...interactionArgs, "--format", "svg"),
  }) + "\n",
);
cpSync(join(here, "specs"), join(dist, "specs"), { recursive: true });
cpSync(data, join(dist, "specs/data"), { recursive: true });
cpSync(changelogs, join(dist, "specs/data/changelog"), { recursive: true });
copyFileSync(
  join(root, "tools/figma-spec-plugin/figma-files.json"),
  join(dist, "specs/data/figma-files.json"),
);

// The kit table must never reach the output: sheets carry baked widths only.
const stray = [];
(function scan(dir) {
  for (const f of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, f.name);
    if (f.isDirectory()) scan(p);
    else if (
      /text-metrics/.test(f.name) ||
      (f.name.endsWith(".json") &&
        readFileSync(p, "utf8").includes("Derived from a licensed font"))
    )
      stray.push(p);
  }
})(join(dist, "specs"));
if (stray.length)
  throw new Error(`text-metrics table in the spec output: ${stray.join(", ")}`);

// Cache-busting. The deploy replaces files but keeps their names, so a plain refresh could
// keep stale data. Every page loads its scripts and data as `?v=<build id>`: the explorer's
// id is stamped by `design-data site`, and the spec pages get theirs here from a content
// hash of everything in dist/ (deterministic: no timestamp).
const files = [];
(function list(dir) {
  for (const f of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, f.name);
    if (f.isDirectory()) list(p);
    else files.push(p);
  }
})(dist);
const hash = createHash("sha256");
for (const p of files.sort()) {
  hash.update(p.slice(dist.length) + "\0");
  hash.update(readFileSync(p));
}
const buildId = hash.digest("hex").slice(0, 16);
const specModules = [
  "sections.js",
  "fetch-v.js",
  "specs.js",
  "index.js",
  "behavior-view.js",
  "behavior.js",
  "coverage.js",
  "interaction.js",
];
const importMap = JSON.stringify({
  imports: Object.fromEntries(
    specModules.map((m) => [`./${m}`, `./${m}?v=${buildId}`]),
  ),
});
for (const page of [
  "index.html",
  "sheet.html",
  "behavior.html",
  "coverage.html",
  "interaction.html",
]) {
  const p = join(dist, "specs", page);
  const html = readFileSync(p, "utf8")
    .replace(
      /<script type="module" src="([\w-]+\.js)"><\/script>/,
      `<script type="importmap">${importMap}</script>\n    <script type="module" src="$1?v=${buildId}"></script>`,
    )
    .replace('href="specs.css"', `href="specs.css?v=${buildId}"`);
  if (!html.includes(`?v=${buildId}"></script>`))
    throw new Error(`could not stamp the build id into specs/${page}`);
  writeFileSync(p, html);
}
const gitOut = (...a) =>
  execFileSync("git", ["-c", "core.fileMode=false", ...a], {
    cwd: root,
    encoding: "utf8",
  }).trim();
writeFileSync(
  join(dist, "build-info.json"),
  JSON.stringify(
    {
      commit: gitOut("rev-parse", "HEAD"),
      dirty: gitOut("status", "--porcelain", "--untracked-files=no") !== "",
      buildId,
      builtAt: new Date().toISOString(),
      dataVersion: JSON.parse(
        readFileSync(join(root, "packages/design-data/package.json"), "utf8"),
      ).version,
      specVersion: JSON.parse(
        readFileSync(join(root, "packages/design-data/dataset.json"), "utf8"),
      ).specVersion,
      cliVersion: readFileSync(join(root, "sdk/cli/Cargo.toml"), "utf8").match(
        /^version = "([^"]+)"/m,
      )?.[1],
    },
    null,
    2,
  ) + "\n",
);
console.log(`dist build id ${buildId}`);
