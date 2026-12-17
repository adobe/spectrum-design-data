// Copyright 2026 Adobe. All rights reserved.
import { rmSync } from "node:fs";
import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import {
  CANONICAL_SITE_ORIGIN,
  OWNED_OUTPUT_SUBDIRS,
  SITE_BASE_PATH,
  THEME_STORAGE_KEY,
} from "./scripts/site-config.mjs";
import { visualVariantsPlugin } from "./scripts/visual-variants-plugin.mjs";

function siteContractPlugin(): Plugin {
  let outputDir = path.resolve("dist-app");
  let isBuild = false;
  return {
    name: "sdd-site-contract",
    configResolved(config) {
      isBuild = config.command === "build";
      outputDir = path.resolve(config.root, config.build.outDir);
    },
    buildStart() {
      if (!isBuild) return;
      // Clear only subdirectories owned by docs/site so incremental local rebuilds
      // drop stale assets and schemas without touching sibling apps (r, visualizer, viewer).
      for (const subdir of OWNED_OUTPUT_SUBDIRS) {
        rmSync(path.join(outputDir, subdir), { recursive: true, force: true });
      }
    },
    transformIndexHtml(html) {
      return html
        .replaceAll("%SITE_BASE_PATH%", SITE_BASE_PATH)
        .replaceAll("%CANONICAL_HOME_URL%", `${CANONICAL_SITE_ORIGIN}/`)
        .replaceAll("%THEME_STORAGE_KEY%", THEME_STORAGE_KEY);
    },
  };
}

export default defineConfig({
  base: SITE_BASE_PATH,
  plugins: [react(), siteContractPlugin(), visualVariantsPlugin()],
  publicDir: false,
  build: {
    outDir: "../../site",
    emptyOutDir: false,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "react",
              test: /node_modules[\\/]react[\\/]/,
            },
            {
              name: "scheduler",
              test: /node_modules[\\/]scheduler[\\/]/,
            },
          ],
        },
      },
    },
  },
  optimizeDeps: {
    exclude: ["@adobe/design-data-visual"],
  },
  css: {
    lightningcss: { errorRecovery: true },
  },
});
