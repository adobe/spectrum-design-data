// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

/**
 * CI guard for platform recipe coverage (spectrum-design-data-p6ga.8.2).
 *
 * For every `platforms/<id>/manifest.json`, runs
 * `design-data validate --platform <id> --visuals-path ...` and fails when
 * - SPEC-076 reports a recipe binding that resolves on the foundation but not under
 *   that platform, or
 * - SPEC-079 reports a gap in a platform-owned recipe. SPEC-079 is a warning for one
 *   minor version, so plain `validate` stays green; this guard fails anyway so a gap
 *   cannot land during that period.
 * - SPEC-082 reports a manifest that fails to apply, or SPEC-039 a manifest query that does
 *   not parse. Either way SPEC-076 and SPEC-079 checked nothing, so "no gap" would be a
 *   false pass.
 * - SPEC-085 reports a recipe icon that is not in the `icons/` catalog. Plain `validate` checks
 *   only foundation recipes, so a platform recipe's icon is checked only here.
 * SPEC-080 (info: a recipe replaces a foundation recipe) is not a gap. SPEC-081 (bad
 * `componentAliases`) is an error, so `design-data:validate` already fails on it.
 * Every other diagnostic belongs to `design-data:validate` and is ignored here.
 *
 * Usage: node .github/scripts/validate-platform-recipes.mjs [--report <file.json>] [--repo-root <dir>] [--platform <id>]
 * `--report` checks one saved `validate --format json` report instead of running the CLI.
 * `--repo-root` reads `platforms/`, `packages/design-data` and `.design-data.toml` from another
 * tree (the end-to-end test uses a copy with a recipe added); the CLI is always this repo's.
 * `--baseline <file>` reads known gaps from another file (default `platform-recipe-gaps-baseline.json`).
 * `--platform` checks one platform instead of every `platforms/<id>`.
 */

import { execFileSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const GUARDED_RULES = new Set([
  "SPEC-039",
  "SPEC-076",
  "SPEC-079",
  "SPEC-082",
  "SPEC-085",
]);

export function findGaps(report) {
  return [...report.errors, ...report.warnings].filter((d) =>
    GUARDED_RULES.has(d.rule_id),
  );
}

export const gapKey = (gap) => `${gap.rule_id} ${gap.file} ${gap.message}`;

// Only SPEC-076 gaps can be baselined, each as many times as the baseline lists it. A listed
// gap that no longer reports is `stale`: a failure, so the baseline only shrinks.
export function applyBaseline(gaps, baselined = []) {
  const left = new Map();
  for (const key of baselined) left.set(key, (left.get(key) ?? 0) + 1);
  const unexpected = [];
  for (const gap of gaps) {
    const key = gapKey(gap);
    if (gap.rule_id === "SPEC-076" && left.get(key) > 0) {
      left.set(key, left.get(key) - 1);
    } else {
      unexpected.push(gap);
    }
  }
  const stale = [...left].flatMap(([key, n]) => Array(n).fill(key));
  return { unexpected, stale };
}

const BASELINE_FILE = fileURLToPath(
  new URL("./platform-recipe-gaps-baseline.json", import.meta.url),
);

function baselineFor(id) {
  const index = process.argv.indexOf("--baseline");
  const file = index === -1 ? BASELINE_FILE : process.argv[index + 1];
  if (!file) {
    console.error("--baseline needs a file.");
    process.exit(2);
  }
  return JSON.parse(readFileSync(file, "utf8"))[id]?.gaps ?? [];
}

function printStale(label, stale) {
  if (stale.length === 0) return;
  console.error(
    `${label}: ${stale.length} baseline gap(s) no longer report: they are fixed and must be removed from .github/scripts/platform-recipe-gaps-baseline.json (the baseline only shrinks):`,
  );
  for (const key of stale) console.error(`  ${key}`);
  console.error(
    "  `node .github/scripts/validate-platform-recipes.mjs --print-baseline` prints the current SPEC-076 lines to regenerate it.",
  );
}

function printGaps(label, gaps) {
  console.error(`${label}: ${gaps.length} recipe binding gap(s)`);
  for (const gap of gaps) {
    console.error(`  ${gapKey(gap)}`);
  }
  console.error(
    "A gap that is expected (the platform does not ship what the recipe binds) goes in\n" +
      "  .github/scripts/platform-recipe-gaps-baseline.json, one line per gap exactly as printed above;\n" +
      "  `node .github/scripts/validate-platform-recipes.mjs --print-baseline` prints every current SPEC-076 line.",
  );
}

const passLine = (label, baselined) =>
  `${label}: every recipe binding resolves` +
  (baselined ? ` (${baselined} baselined gaps)` : "");

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}

function main() {
  const reportIndex = process.argv.indexOf("--report");
  if (reportIndex !== -1) {
    const platformArg = process.argv.indexOf("--platform");
    const label = platformArg === -1 ? "report" : process.argv[platformArg + 1];
    const all = findGaps(
      JSON.parse(readFileSync(process.argv[reportIndex + 1], "utf8")),
    );
    const { unexpected: gaps, stale } = applyBaseline(all, baselineFor(label));
    printStale(label, stale);
    // exitCode, not process.exit(): a long report on a pipe is cut off on Linux otherwise.
    if (stale.length > 0) {
      if (gaps.length > 0) printGaps(label, gaps);
      process.exitCode = 1;
      return;
    }
    if (gaps.length === 0) {
      console.log(passLine(label, all.length - gaps.length));
      return;
    }
    printGaps(label, gaps);
    process.exitCode = 1;
    return;
  }

  const cliRoot = new URL("../..", import.meta.url).pathname;
  const rootIndex = process.argv.indexOf("--repo-root");
  const repoRoot = rootIndex === -1 ? cliRoot : process.argv[rootIndex + 1];
  if (!repoRoot) {
    console.error("--repo-root needs a directory.");
    process.exit(2);
  }
  const platformsDir = join(repoRoot, "platforms");
  const dataDir = join(repoRoot, "packages", "design-data");
  const cli = join(cliRoot, "sdk", "target", "debug", "design-data");

  if (!existsSync(cli)) {
    console.error(
      `design-data CLI not found at ${cli} — run \`moon run sdk:build\` first.`,
    );
    process.exit(1);
  }

  const platformIndex = process.argv.indexOf("--platform");
  const only = platformIndex === -1 ? null : process.argv[platformIndex + 1];
  if (platformIndex !== -1 && !only) {
    console.error("--platform needs a platform id.");
    process.exit(2);
  }
  const ids = readdirSync(platformsDir, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isDirectory() &&
        existsSync(join(platformsDir, entry.name, "manifest.json")),
    )
    .map((entry) => entry.name)
    .filter((id) => !only || id === only)
    .sort();
  if (only && ids.length === 0) {
    console.error(`--platform ${only}: no platforms/${only}/manifest.json.`);
    process.exit(2);
  }

  let failed = false;

  for (const id of ids) {
    let output;
    try {
      output = execFileSync(
        cli,
        [
          "validate",
          "./tokens",
          "--platform",
          id,
          "--components-path",
          "./components",
          "--relationships-path",
          "./relationships",
          "--visuals-path",
          "./visuals",
          "--icons-path",
          "./icons",
          // ios declares platformExtensions that extend the `contrast` mode set; without it the
          // manifest fails to apply and the recipe rules silently do nothing.
          "--mode-sets-path",
          "./mode-sets",
          "--exceptions-path",
          "./naming-exceptions.json",
          "--format",
          "json",
        ],
        { cwd: dataDir, encoding: "utf8", maxBuffer: 1 << 28 },
      );
    } catch (error) {
      // `validate` exits 1 on unrelated errors but still prints the JSON report.
      output = error.stdout;
      if (!output) {
        console.error(`${id}: validate failed to run: ${error.message}`);
        failed = true;
        continue;
      }
    }
    const report = JSON.parse(output);
    const all = findGaps(report);
    const { unexpected: gaps, stale } = applyBaseline(all, baselineFor(id));
    printStale(id, stale);
    if (stale.length > 0) {
      failed = true;
      if (gaps.length === 0) continue;
    }
    if (process.argv.includes("--print-baseline")) {
      console.log(
        JSON.stringify(
          all.filter((gap) => gap.rule_id === "SPEC-076").map(gapKey),
          null,
          2,
        ),
      );
    }
    if (gaps.length === 0) {
      console.log(passLine(id, all.length - gaps.length));
      continue;
    }
    failed = true;
    printGaps(id, gaps);
  }

  if (failed) {
    console.error("\nOne or more platforms drop tokens a recipe binds.");
    // Not process.exit(): on Linux a long report on a pipe is cut off when the process exits before
    // stderr drains.
    process.exitCode = 1;
  }
}
