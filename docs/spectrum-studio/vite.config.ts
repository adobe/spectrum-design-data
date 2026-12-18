// Copyright 2026 Adobe. All rights reserved.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import mkcert from "vite-plugin-mkcert";
import macros from "unplugin-parcel-macros";
import checker from "vite-plugin-checker";
import { VitePWA } from "vite-plugin-pwa";
import {
  designDataAnalysisPlugin,
  packagedAnalysisPlugin,
} from "./scripts/design-data-vite";
import { bootNetworkPlugin } from "./scripts/boot-network-vite";

// https://vitejs.dev/config/
export default defineConfig(({ command, isPreview, mode }) => {
  return {
    server: {
      https: {},
      // A fixed, uncommon port keeps the installed dev PWA's origin stable.
      // strictPort fails loudly instead of silently moving to another port.
      port: 7437,
      strictPort: true,
      // Pages load on first visit; preparing them when the server starts keeps
      // switching pages quick during development.
      warmup: { clientFiles: ["./src/pages/*.tsx"] },
    },
    optimizeDeps: {
      entries: [
        "index.html",
        "src/views/analysis/AnalysisView.tsx",
        "src/features/code/highlight.worker.ts",
      ],
      exclude: ["@react-spectrum/s2/style"],
    },
    plugins: [
      bootNetworkPlugin(),
      react(),
      macros.vite(),
      mkcert(),
      designDataAnalysisPlugin(),
      packagedAnalysisPlugin(),
      VitePWA({
        // "prompt" keeps a new version waiting until the next launch or the
        // header update button; registration lives in src/features/app-status.
        registerType: "prompt",
        injectRegister: false,
        manifest: {
          name: "Spectrum Studio",
          short_name: "Spectrum Studio",
          start_url: "/",
          scope: "/",
          display: "standalone",
          theme_color: "#ffffff",
          background_color: "#ffffff",
          icons: [
            { src: "pwa-192x192.png", sizes: "192x192", type: "image/png" },
            { src: "pwa-512x512.png", sizes: "512x512", type: "image/png" },
            {
              src: "maskable-icon-512x512.png",
              sizes: "512x512",
              type: "image/png",
              purpose: "maskable",
            },
          ],
        },
        workbox: {
          globPatterns: ["**/*.{js,css,html,svg,png,woff,woff2,json}"],
          globIgnores: [
            "**/*.map",
            "**/analysis-reference-*.json",
            "**/analysis-report-*.json",
          ],
          // The app and worker bundles exceed 8 MiB and must stay available offline.
          maximumFileSizeToCacheInBytes: 16 * 1024 * 1024,
          navigateFallback: "index.html",
          runtimeCaching: [
            {
              urlPattern:
                /\/assets\/(?:.*\.wasm|analysis-(?:reference|report)-.*\.json)$/,
              handler: "CacheFirst",
              options: {
                cacheName: "analysis-assets-v1",
                expiration: { maxEntries: 4, maxAgeSeconds: 30 * 24 * 60 * 60 },
                cacheableResponse: { statuses: [200] },
              },
            },
          ],
        },
        // Off in `pnpm dev` to avoid stale cached pages; `pnpm dev:pwa` turns
        // it on so the dev server can be installed as an app.
        devOptions: {
          enabled: mode === "pwa",
          navigateFallback: "index.html",
          suppressWarnings: true,
        },
      }),
      command === "serve" &&
        !isPreview &&
        checker({ typescript: true, enableBuild: false }),
    ],
    build: {
      sourcemap: true,
      outDir: "./dist",
      rolldownOptions: {
        output: {
          strictExecutionOrder: true,
        },
      },
    },
  };
});
