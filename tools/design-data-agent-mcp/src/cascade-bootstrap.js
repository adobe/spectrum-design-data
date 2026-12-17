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
 * Resolves a `.design-data.toml` platform source + manifest cascade once at
 * startup, so the MCP's in-process read/validate tools (which only know how
 * to read a local directory — see config.dataPath) see the platform-resolved
 * dataset instead of the embedded Spectrum snapshot or a raw local dir.
 *
 * The CLI already does config discovery, github fetch/cache, and manifest-cascade
 * application on every data-touching subcommand — this just shells out to it once
 * (`design-data query --filter "" --format json`, cwd = the config's directory)
 * and materializes the result as a cascade dataset in a temp dir, which
 * loadDataset()/validateDataset() already know how to read. Catalog directories
 * are copied from the configured fallback dataset and then overlaid with any
 * manifest extensions so component/guideline reads see the same cascade.
 */

import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { runCli } from "./cli.js";

/** Directory containing `.design-data.toml`, given either path. */
function resolveConfigDir(configPath) {
  if (!existsSync(configPath)) return null;
  return statSync(configPath).isDirectory() ? configPath : dirname(configPath);
}

function resolveManifestPath(configDir, platformId) {
  const configPath = join(configDir, ".design-data.toml");
  if (!existsSync(configPath)) return null;

  const configText = readFileSync(configPath, "utf-8");

  if (platformId) {
    // Named `[platforms.<id>]` entries (spectrum-design-data-h890.27.3) are
    // either a bare local path (`id = "platforms/id/manifest.json"`, matched
    // here) or a remote `github`-sourced table. This regex only resolves the
    // local-path shape — a remote platform entry's extensions/ catalogs still
    // need fetching, which the CLI's `query` shell-out below does not surface
    // to this file; local-path is the shape every platform incubating in this
    // monorepo uses today (see platforms/README.md).
    const idPattern = platformId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = configText.match(
      new RegExp(`^\\s*${idPattern}\\s*=\\s*["']([^"']+)["']\\s*$`, "m"),
    );
    if (!match) return null;
    const manifestPath = join(configDir, match[1]);
    return existsSync(manifestPath) ? manifestPath : null;
  }

  const match = configText.match(/^\s*manifest\s*=\s*["']([^"']+)["']\s*$/m);
  const manifestPath = join(configDir, match?.[1] ?? "manifest.json");
  return existsSync(manifestPath) ? manifestPath : null;
}

/**
 * Determine which named `[platforms.<id>]` entry, if any, the CLI would pick
 * for the *tokens* cascade so catalog materialization can match it exactly.
 * `config.platformId` (from `DESIGN_DATA_PLATFORM`) always wins; otherwise
 * this asks the CLI which id `default_platform` resolves to, via
 * `platform list --format json`, rather than re-implementing the CLI's own
 * precedence rules (`--manifest` > `--platform` > `DESIGN_DATA_PLATFORM` >
 * `default_platform` > legacy `manifest` key) in a second, drifting regex.
 * Returns `null` on any failure (no platforms configured, CLI error,
 * unparsable output) so callers fall back to the legacy `manifest` key.
 */
async function resolveActivePlatformId(configDir, config, run) {
  if (config.platformId) return config.platformId;
  try {
    const { exitCode, stdout } = await run(
      ["platform", "list", "--format", "json"],
      { timeout: 10_000, cwd: configDir },
    );
    if (exitCode !== 0) return null;
    const rows = JSON.parse(stdout);
    const defaultRow = rows.find((row) => row.default);
    if (!defaultRow || defaultRow.id === "(default)") return null;
    return defaultRow.id;
  } catch {
    return null;
  }
}

/**
 * Materialize the component and guideline catalogs by asking the CLI for the
 * platform-merged result (`catalog export`), so extension components,
 * implementation rows and replacements come from the SDK cascade rather than
 * a second merge here. Relationships are not part of that export yet and are
 * still copied from the fallback dir plus the platform's `extensions/`.
 * Throws on failure so bootstrap falls back explicitly instead of serving a
 * half-populated cascade.
 */
async function materializeCatalogs(
  config,
  cascadeDir,
  configDir,
  activePlatformId,
  run,
) {
  const exportArgs = ["catalog", "export", "--out", cascadeDir];
  if (activePlatformId) exportArgs.push("--platform", activePlatformId);
  const { exitCode, stderr } = await run(exportArgs, {
    timeout: 60_000,
    cwd: configDir,
  });
  if (exitCode !== 0) {
    throw new Error(
      stderr || `design-data catalog export exited with code ${exitCode}`,
    );
  }

  const manifestPath = resolveManifestPath(configDir, activePlatformId);
  let extensionsDir = null;
  if (manifestPath) {
    const manifest = JSON.parse(readFileSync(manifestPath, "utf-8"));
    extensionsDir = join(
      dirname(manifestPath),
      manifest.extensionsDir ?? "extensions",
    );
  }
  const targetDir = join(cascadeDir, "relationships");
  mkdirSync(targetDir, { recursive: true });
  if (config.relationshipsDir && existsSync(config.relationshipsDir)) {
    cpSync(config.relationshipsDir, targetDir, {
      recursive: true,
      force: true,
    });
  }
  const extensionDir = extensionsDir && join(extensionsDir, "relationships");
  if (extensionDir && existsSync(extensionDir)) {
    cpSync(extensionDir, targetDir, { recursive: true, force: true });
  }
}

/**
 * Resolve `config.designDataConfig`'s cascade and populate
 * `config.cascadeDataPath` / `config.cascadeActive` with the result. If
 * `config.platformId` is set, selects that named `[platforms.<id>]` entry
 * (spectrum-design-data-h890.27.14) — both for the CLI query shell-out and
 * for materializing that platform's `extensions/` catalogs, instead of the
 * legacy top-level `manifest` key. If `platformId` is unset but the config
 * has a `default_platform`, `resolveActivePlatformId` discovers that id from
 * the CLI itself so both halves still agree on the same platform.
 * Deliberately does not touch `config.dataPath`/`config.dataRoot` — those
 * remain the fallback anchors for unrelated write/authoring/data tools,
 * which must keep targeting the real dataset root, not the cascade's
 * resolved snapshot. No-ops if `designDataConfig` is unset. Never throws —
 * a failed resolve (e.g. no network for a github source) logs to stderr and
 * leaves config untouched, so the server still starts against the
 * embedded/local fallback.
 *
 * @param {object} config - The mutable config object from ./config.js.
 * @param {{ run?: typeof runCli }} [opts] - `run` is injectable for tests.
 */
export async function bootstrapCascade(config, { run = runCli } = {}) {
  if (!config.designDataConfig) return;

  const configDir = resolveConfigDir(config.designDataConfig);
  if (!configDir) {
    console.error(
      `[design-data-mcp] DESIGN_DATA_CONFIG "${config.designDataConfig}" not found; ` +
        "ignoring, falling back to embedded/local dataset.",
    );
    return;
  }

  try {
    const activePlatformId = await resolveActivePlatformId(
      configDir,
      config,
      run,
    );
    const queryArgs = ["query", "--filter", "", "--format", "json"];
    if (activePlatformId) {
      // Must follow the subcommand — see the CLI's own --platform help text
      // on this ordering limitation. Passing this explicitly (even when it
      // only came from `default_platform`, not an explicit selection) keeps
      // the token query and the catalog materialization below looking at
      // the exact same platform, instead of letting the CLI's own default
      // resolution and this file's manifest-path regex potentially disagree.
      queryArgs.push("--platform", activePlatformId);
    }
    // Newer CLIs default `query` to a compact, limited shape; `--detail full`
    // restores every record. An older CLI rejects the flag, so retry without it
    // (that CLI's output is already full and unlimited).
    const queryOpts = { timeout: 60_000, cwd: configDir };
    let result;
    try {
      result = await run([...queryArgs, "--detail", "full"], queryOpts);
    } catch {
      result = { exitCode: 1, stdout: "", stderr: "" };
    }
    if (result.exitCode !== 0) {
      result = await run(queryArgs, queryOpts);
    }
    const { exitCode, stdout, stderr } = result;
    if (exitCode !== 0) {
      throw new Error(stderr || `design-data exited with code ${exitCode}`);
    }
    const tokens = JSON.parse(stdout);

    const dir = mkdtempSync(join(tmpdir(), "design-data-mcp-cascade-"));
    writeFileSync(
      join(dir, "resolved.tokens.json"),
      JSON.stringify(tokens),
      "utf-8",
    );
    await materializeCatalogs(config, dir, configDir, activePlatformId, run);

    config.cascadeDataPath = dir;
    config.cascadeActive = true;
    console.error(
      `[design-data-mcp] cascade resolved from ${configDir} ` +
        `(${tokens.length} tokens) -> ${dir}`,
    );
  } catch (err) {
    console.error(
      `[design-data-mcp] cascade bootstrap failed, falling back to embedded/local ` +
        `dataset: ${err.message}`,
    );
  }
}
