// Copyright 2026 Adobe. All rights reserved.
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
} from "node:fs";
import path from "node:path";
import { SITE_BASE_PATH, VARIANT_OUTPUT_DIR } from "./site-config.mjs";

export const VARIANT_FILE_RE =
  /^([a-z0-9-]+)\/([a-z0-9-]+-(?:light|dark)-[a-z0-9-]+\.json)$/;

function listVariants(directory) {
  if (!existsSync(directory)) {
    throw new Error(
      `Visual variants are missing at ${directory}. Build sdk-wasm-visual first.`,
    );
  }
  const variants = [];
  for (const component of readdirSync(directory, { withFileTypes: true })) {
    if (!component.isDirectory()) continue;
    const componentDir = path.join(directory, component.name);
    for (const file of readdirSync(componentDir)) {
      const relative = `${component.name}/${file}`;
      if (VARIANT_FILE_RE.test(relative)) {
        variants.push({ component: component.name, file, relative });
      }
    }
  }
  if (variants.length === 0) {
    throw new Error(`No compiled visual variants found at ${directory}.`);
  }
  return variants;
}

export function visualVariantsPlugin() {
  let basePath = SITE_BASE_PATH;
  let outputDir = path.resolve("dist-app");
  let variantDir = path.resolve("../../sdk/wasm-visual/variants");

  return {
    name: "sdd-visual-variants",
    configResolved(config) {
      basePath = config.base.endsWith("/") ? config.base : `${config.base}/`;
      outputDir = path.resolve(config.root, config.build.outDir);
      variantDir = path.resolve(config.root, "../../sdk/wasm-visual/variants");
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const pathname = new URL(request.url ?? "/", "http://localhost")
          .pathname;
        const prefix = `${basePath}${VARIANT_OUTPUT_DIR}/`;
        if (!pathname.startsWith(prefix)) return next();
        const relative = pathname.slice(prefix.length);
        const match = VARIANT_FILE_RE.exec(relative);
        if (!match) return next();

        const file = path.join(variantDir, match[1], match[2]);
        if (!existsSync(file)) {
          response.statusCode = 404;
          response.end("Visual variant not found.");
          return;
        }
        response.setHeader("Content-Type", "application/json; charset=utf-8");
        response.setHeader("Cache-Control", "public, max-age=3600");
        response.end(readFileSync(file));
      });
    },
    closeBundle() {
      const destinationRoot = path.join(outputDir, VARIANT_OUTPUT_DIR);
      for (const variant of listVariants(variantDir)) {
        const destinationDir = path.join(destinationRoot, variant.component);
        mkdirSync(destinationDir, { recursive: true });
        copyFileSync(
          path.join(variantDir, variant.component, variant.file),
          path.join(destinationDir, variant.file),
        );
      }
    },
  };
}
