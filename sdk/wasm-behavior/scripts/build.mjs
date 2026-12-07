// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

// Build the behavior runner: `node scripts/build.mjs [nodejs|web]` writes pkg/<target>/.
// The size profile is passed to cargo here so it does not change the workspace's release
// profile (the CLI). `s` overall; the solver crate at `z` and the JSON and hash-map crates
// at `3`. A global `z` is 10% smaller than `s` but a scene takes 0.28 ms against 0.2 ms: the
// latency cost comes from those hot crates, not the solver. wasm-opt is off (see Cargo.toml).
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync, readdirSync, rmSync } from "node:fs";
import { homedir } from "node:os";

const cwd = fileURLToPath(new URL("..", import.meta.url));
const target = process.argv[2] ?? "nodejs";
const outDir = `pkg/${target === "nodejs" ? "node" : target}`;
const profile = {
  "opt-level": '"s"',
  lto: "true",
  "codegen-units": "1",
  panic: '"abort"',
  strip: "true",
  "package.design-data-core.opt-level": '"z"',
  ...Object.fromEntries(
    ["serde_json", "serde_core", "zmij", "itoa", "hashbrown", "indexmap"].map(
      (c) => [`package.${c}.opt-level`, "3"],
    ),
  ),
};

// Panic locations embed the absolute path of every source file (the registry checkout and
// the toolchain's /rustc/<hash>); dropping those prefixes saves about 2 KB of the wasm.
const cargoHome = process.env.CARGO_HOME ?? join(homedir(), ".cargo");
const registry = join(cargoHome, "registry", "src");
const hash = /commit-hash: (\w+)/.exec(
  execFileSync("rustc", ["-vV"], { encoding: "utf8" }),
)?.[1];
const remaps = [
  ...(existsSync(registry)
    ? readdirSync(registry).map((d) => join(registry, d))
    : []),
  ...(hash ? [`/rustc/${hash}`] : []),
  join(
    execFileSync("rustc", ["--print", "sysroot"], { encoding: "utf8" }).trim(),
    "lib",
    "rustlib",
    "src",
    "rust",
  ),
].map((p) => `--remap-path-prefix=${p}=`);
const flags = [
  ...(process.env.RUSTFLAGS?.split(/\s+/).filter(Boolean) ?? []),
  ...remaps,
];

execFileSync(
  "wasm-pack",
  [
    "build",
    "--release",
    "--target",
    target,
    "--out-dir",
    outDir,
    "--",
    ...Object.entries(profile).flatMap(([k, v]) => [
      "--config",
      `profile.release.${k}=${v}`,
    ]),
  ],
  {
    cwd,
    stdio: "inherit",
    env: { ...process.env, CARGO_ENCODED_RUSTFLAGS: flags.join("\x1f") },
  },
);
rmSync(join(cwd, outDir, ".gitignore"), { force: true });
