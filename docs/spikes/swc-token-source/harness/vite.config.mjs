// Copyright 2026 Adobe. All rights reserved.
// This file is licensed to you under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License. You may obtain a copy
// of the License at http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software distributed under
// the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
// OF ANY KIND, either express or implied. See the License for the specific language
// governing permissions and limitations under the License.

// Builds the gen2 badge and button twice from one scratch copy of the SWC repo: VARIANT=legacy uses
// swc-tokens as shipped, VARIANT=dd resolves every token() call and tokens.css from a stylesheet
// generated from design-data (GEN_CSS). Run through run.sh.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import autoprefixer from "autoprefixer";
import postcssPresetEnv from "postcss-preset-env";
import { defineConfig } from "vite";
import litCss from "vite-plugin-lit-css";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const swc = `${root}/gen2/packages/swc`;
const core = `${root}/gen2/packages/core`;
const variant = process.env.VARIANT ?? "legacy";
const { lookupToken } = await import(
  `${root}/gen2/packages/tools/swc-tokens/src/tokens.js`
);

const ddTokens = new Map();
const used = new Set();
const missing = new Set();
if (variant === "dd") {
  const text = readFileSync(process.env.GEN_CSS, "utf8");
  for (const m of text.matchAll(/^\s*--swc-([\w-]+):\s*([\s\S]*?);\s*$/gm)) {
    ddTokens.set(m[1], m[2].replace(/\s+/g, " ").trim());
  }
}

// Same contract as swc-tokens lookupToken: a literal or var() for a single value, var(--swc-name)
// for a light/dark or scale-dependent one.
async function lookup(key) {
  used.add(key);
  if (variant === "legacy") return lookupToken(key, "swc");
  const value = ddTokens.get(key);
  if (value === undefined) {
    missing.add(key);
    return `var(--swc-${key})`;
  }
  return /light-dark\(|theme--size/.test(value) ? `var(--swc-${key})` : value;
}

const tokenPlugin = {
  postcssPlugin: "harness-token",
  async Declaration(decl) {
    const match =
      decl.value?.includes("token(") &&
      decl.value.match(/token\(\s*(['"])([\s\S]*?)\1\s*\)/);
    if (match)
      decl.value = decl.value.replace(match[0], await lookup(match[2]));
  },
};

const report = {
  name: "report",
  closeBundle() {
    writeFileSync(
      `${here}/tokens-used-${variant}.json`,
      JSON.stringify(
        { used: [...used].sort(), missing: [...missing].sort() },
        null,
        1,
      ),
    );
  },
};

export default defineConfig({
  root: here,
  base: "./",
  plugins: [
    litCss({
      exclude: [
        "**/work-*/**",
        "**/stylesheets/*.css",
        "**/stylesheets/global/**/*.css",
      ],
    }),
    report,
  ],
  css: {
    postcss: {
      plugins: [
        tokenPlugin,
        autoprefixer(),
        postcssPresetEnv({
          stage: 2,
          features: {
            "nesting-rules": false,
            "custom-properties": false,
            "light-dark-function": false,
            "logical-properties-and-values": false,
            "is-pseudo-class": false,
            "cascade-layers": false,
            "dir-pseudo-class": false,
          },
        }),
      ],
    },
  },
  resolve: {
    alias: [
      {
        find: /^@adobe\/spectrum-wc-core\/(.*?)(\.js)?$/,
        replacement: `${core}/$1`,
      },
      { find: "@harness-swc", replacement: swc },
      { find: "@harness-work", replacement: `${here}/work-${variant}` },
    ],
  },
  build: {
    outDir: `${here}/dist-${variant}`,
    emptyOutDir: true,
    target: "es2022",
    minify: false,
  },
});
