// Copyright 2026 Adobe. All rights reserved.
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { visualVariantsPlugin } from "./scripts/visual-variants-plugin.mjs";

export default defineConfig({
  base: "/spectrum-design-data/",
  plugins: [react(), visualVariantsPlugin()],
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
