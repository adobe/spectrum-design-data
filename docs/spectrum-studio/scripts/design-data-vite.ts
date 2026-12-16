// Copyright 2026 Adobe. All rights reserved.
import { dirname, resolve } from "node:path";
import { readFile } from "node:fs/promises";
import { existsSync, statSync, watch, type FSWatcher } from "node:fs";
import { type Plugin } from "vite";
import { appRoot } from "./design-data-loader";
import {
  loadMainReference,
  mainReferenceRevision,
  mainReferenceWatchPaths,
} from "./main-reference";
import type { AnalysisInput } from "../src/features/design-data/comparison";
import { packagedAnalysisReference } from "./packaged-analysis-reference";
import { assessmentGitWatchPaths } from "./design-data-assessment";
import { STUDIO_MANIFEST_PATH } from "../src/features/design-data/manifestComparison";
import { ANALYSIS_REPORT_PATH } from "../src/features/design-data/analysisReport";

export const studioManifestFile = resolve(
  appRoot,
  "../..",
  STUDIO_MANIFEST_PATH,
);
export const analysisReportFile = resolve(
  appRoot,
  "../..",
  ANALYSIS_REPORT_PATH,
);

export const analysisWatchEvents = [
  "change",
  "add",
  "unlink",
  "addDir",
  "unlinkDir",
] as const;

export function analysisInputInvalidator(
  roots: readonly string[],
  documents: readonly string[],
  invalidate: () => void,
): (path: string) => void {
  return (path) => {
    const file = resolve(path);
    if (
      !file.includes("/node_modules/") &&
      (roots.some(
        (directory) => file === directory || file.startsWith(`${directory}/`),
      ) ||
        documents.includes(file))
    )
      invalidate();
  };
}

export function designDataAnalysisPlugin(): Plugin {
  return {
    name: "design-data-analysis",
    apply: "serve",
    async configureServer(server) {
      const root = resolve(appRoot, "../..");
      const datasetRoots = [
        resolve(root, "packages/design-data"),
        resolve(root, "packages/design-data-spec"),
      ];
      const roots = [
        ...datasetRoots,
        resolve(appRoot, "src/data"),
        resolve(appRoot, "data/studio"),
        resolve(appRoot, "src/features"),
        resolve(appRoot, "scripts"),
      ];
      const documents = [
        resolve(appRoot, "docs/design-data-target-contract.md"),
        resolve(appRoot, "docs/design-data-pr-1454-review.md"),
        studioManifestFile,
        analysisReportFile,
        resolve(appRoot, "data/intentional-divergence.json"),
      ];
      let cached: Promise<AnalysisInput> | undefined;
      let cachedRevision: string | undefined;
      let revision = 0;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let gitWatchers: FSWatcher[] = [];
      let closed = false;
      const notify = () => {
        clearTimeout(timer);
        revision += 1;
        timer = setTimeout(
          () =>
            server.ws.send({
              type: "custom",
              event: "analysis:changed",
              data: { revision },
            }),
          200,
        );
      };
      const invalidate = analysisInputInvalidator(roots, documents, () => {
        notify();
      });
      const invalidateDataset = analysisInputInvalidator(
        datasetRoots,
        [],
        () => {
          cached = undefined;
        },
      );
      const gitFiles = [
        ...(await assessmentGitWatchPaths(root)),
        ...(await mainReferenceWatchPaths(root)),
      ];
      const bindGitWatchers = () => {
        gitWatchers.forEach((watcher) => watcher.close());
        gitWatchers = [];
        if (closed) return;
        for (const file of gitFiles) {
          let directory = dirname(file);
          while (!existsSync(directory) && directory !== dirname(directory))
            directory = dirname(directory);
          try {
            const watcher = watch(directory, (_event, filename) => {
              if (!filename) {
                cached = undefined;
                notify();
                return;
              }
              const changed = resolve(directory, filename.toString());
              if (changed === file || file.startsWith(`${changed}/`)) {
                cached = undefined;
                notify();
                bindGitWatchers();
              }
            });
            watcher.on("error", () => watcher.close());
            gitWatchers.push(watcher);
          } catch {
            /* Metadata is still rechecked on manual refresh when filesystem watching is unavailable. */
          }
        }
      };
      bindGitWatchers();
      server.watcher.add([...roots, ...documents]);
      for (const event of analysisWatchEvents) {
        server.watcher.on(event, invalidateDataset);
        server.watcher.on(event, invalidate);
      }
      server.httpServer?.once("close", () => {
        closed = true;
        gitWatchers.forEach((watcher) => watcher.close());
        clearTimeout(timer);
        for (const event of analysisWatchEvents) {
          server.watcher.off(event, invalidateDataset);
          server.watcher.off(event, invalidate);
        }
      });
      server.middlewares.use(
        "/__design-data/studio-manifest",
        async (request, response) => {
          if (
            request.method !== "GET" ||
            (request.url !== "/" && request.url !== "")
          ) {
            response.statusCode = 400;
            response.end("Only the Studio manifest endpoint is available.");
            return;
          }
          try {
            const text = await readFile(studioManifestFile, "utf8");
            response.setHeader("Content-Type", "application/json");
            response.setHeader("Cache-Control", "no-store");
            response.end(text);
          } catch (error) {
            response.statusCode = 500;
            response.end(
              error instanceof Error ? error.message : String(error),
            );
          }
        },
      );
      server.middlewares.use(
        "/__design-data/analysis-report",
        async (request, response) => {
          if (
            request.method !== "GET" ||
            (request.url !== "/" && request.url !== "")
          ) {
            response.statusCode = 400;
            response.end("Only the Analysis report endpoint is available.");
            return;
          }
          if (!existsSync(analysisReportFile)) {
            response.statusCode = 404;
            response.end(`${ANALYSIS_REPORT_PATH} has not been generated.`);
            return;
          }
          try {
            const text = await readFile(analysisReportFile, "utf8");
            response.setHeader("Content-Type", "application/json");
            response.setHeader("Cache-Control", "no-store");
            response.end(text);
          } catch (error) {
            response.statusCode = 500;
            response.end(
              error instanceof Error ? error.message : String(error),
            );
          }
        },
      );
      server.middlewares.use(
        "/__design-data/reference",
        async (request, response) => {
          if (
            request.method !== "GET" ||
            (request.url !== "/" && request.url !== "")
          ) {
            response.statusCode = 400;
            response.end(
              "Only the configured reference endpoint is available.",
            );
            return;
          }
          try {
            const commit = await mainReferenceRevision(root);
            if (commit !== cachedRevision) {
              cached = undefined;
              cachedRevision = commit;
            }
            cached ??= loadMainReference(root, commit).catch(
              (error: unknown) => {
                cached = undefined;
                throw error;
              },
            );
            const input = await cached;
            response.setHeader("Content-Type", "application/json");
            response.setHeader("Cache-Control", "no-store");
            response.end(JSON.stringify(input));
          } catch (error) {
            response.statusCode = 500;
            response.end(
              error instanceof Error ? error.message : String(error),
            );
          }
        },
      );
    },
  };
}

/**
 * Local files the entries load at runtime, following relative imports.
 * Type-only imports are skipped.
 */
export async function analysisCodeFiles(entries: readonly string[]) {
  const found = new Set<string>();
  const pending = [...entries];
  while (pending.length) {
    const file = pending.pop()!;
    if (found.has(file)) continue;
    found.add(file);
    if (!/\.[cm]?[jt]sx?$/.test(file)) continue;
    const source = await readFile(file, "utf8");
    for (const match of source.matchAll(relativeImport)) {
      const start = Math.max(
        source.lastIndexOf("import", match.index),
        source.lastIndexOf("export", match.index),
      );
      if (/^(?:import|export)\s+type\b/.test(source.slice(start, match.index)))
        continue;
      const target = resolve(dirname(file), match[1] ?? match[2]);
      const resolved = [
        target,
        `${target}.ts`,
        `${target}.tsx`,
        `${target}.js`,
        `${target}/index.ts`,
      ].find(
        (candidate) => existsSync(candidate) && statSync(candidate).isFile(),
      );
      if (resolved && !found.has(resolved)) pending.push(resolved);
    }
  }
  return [...found].sort();
}

const relativeImport =
  /\bfrom\s*["'](\.{1,2}\/[^"'?]+)[^"']*["']|\bimport\s*\(?\s*["'](\.{1,2}\/[^"'?]+)[^"']*["']/g;

export function packagedAnalysisPlugin(): Plugin {
  const id = "\0virtual:analysis-reference";
  const manifestId = "\0virtual:studio-manifest";
  const reportId = "\0virtual:analysis-report";
  let production = false;
  return {
    name: "packaged-analysis-reference",
    configResolved(config) {
      production = config.command === "build";
    },
    resolveId(source) {
      if (source === "virtual:analysis-reference") return id;
      if (source === "virtual:studio-manifest") return manifestId;
      if (source === "virtual:analysis-report") return reportId;
    },
    async load(source) {
      if (source === reportId) {
        if (!production)
          return 'export default "/__design-data/analysis-report";';
        if (!existsSync(analysisReportFile)) return "export default undefined;";
        const asset = this.emitFile({
          type: "asset",
          name: "analysis-report.json",
          source: await readFile(analysisReportFile, "utf8"),
        });
        return `export default import.meta.ROLLUP_FILE_URL_${asset};`;
      }
      if (source === manifestId) {
        if (!production)
          return 'export default "/__design-data/studio-manifest";';
        const asset = this.emitFile({
          type: "asset",
          name: "studio-manifest.json",
          source: await readFile(studioManifestFile, "utf8"),
        });
        return `export default import.meta.ROLLUP_FILE_URL_${asset};`;
      }
      if (source !== id) return;
      if (!production) return 'export default "/__design-data/reference";';
      const snapshot = await packagedAnalysisReference(
        resolve(appRoot, "../.."),
      );
      const reference = this.emitFile({
        type: "asset",
        name: "analysis-reference.json",
        source: snapshot,
      });
      return `export default import.meta.ROLLUP_FILE_URL_${reference};`;
    },
  };
}
