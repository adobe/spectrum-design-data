// Copyright 2026 Adobe. All rights reserved.
// Serves a built site directory under the production GitHub Pages base path
// with GitHub Pages-style 404.html fallback for unlisted token/registry routes.
//
//   node docs/site/scripts/preview-site.mjs
//   node docs/site/scripts/preview-site.mjs --dir ./site-preview --port 8765
import { existsSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { CANONICAL_BASE_PATH } from "./hub-search-feed.mjs";

const MIME_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".wasm": "application/wasm",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".xml": "application/xml; charset=utf-8",
};

export function normalizeBasePath(basePath = CANONICAL_BASE_PATH) {
  let normalized = basePath.trim() || "/";
  if (!normalized.startsWith("/")) normalized = `/${normalized}`;
  if (!normalized.endsWith("/")) normalized = `${normalized}/`;
  return normalized;
}

export function createPreviewServer({
  dir,
  basePath = CANONICAL_BASE_PATH,
} = {}) {
  const root = path.resolve(dir);
  const base = normalizeBasePath(basePath);
  const baseWithoutTrailingSlash = base.length > 1 ? base.slice(0, -1) : "/";

  return createServer(async (request, response) => {
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405, { allow: "GET, HEAD" }).end();
      return;
    }

    let pathname;
    try {
      pathname = decodeURIComponent(
        new URL(request.url ?? "/", "http://localhost").pathname,
      );
    } catch {
      response.writeHead(400).end();
      return;
    }

    if (
      base !== "/" &&
      (pathname === "/" || pathname === baseWithoutTrailingSlash)
    ) {
      response.writeHead(308, { location: base }).end();
      return;
    }

    if (!pathname.startsWith(base)) {
      response.writeHead(404).end();
      return;
    }

    const relativePath = pathname.slice(base.length);
    const segments = relativePath.split("/").filter(Boolean);
    if (segments.some((segment) => segment === "..")) {
      response.writeHead(403).end();
      return;
    }

    let filename = path.resolve(root, relativePath);
    if (filename !== root && !filename.startsWith(`${root}${path.sep}`)) {
      response.writeHead(403).end();
      return;
    }

    let notFound = false;
    try {
      if ((await stat(filename)).isDirectory()) {
        filename = path.join(filename, "index.html");
      }
      await stat(filename);
    } catch {
      filename = path.join(root, "404.html");
      notFound = true;
    }

    try {
      const body = await readFile(filename);
      const contentType =
        MIME_TYPES[path.extname(filename).toLowerCase()] ??
        "application/octet-stream";
      response.writeHead(notFound ? 404 : 200, {
        "content-type": contentType,
        "cache-control": "no-store",
      });
      response.end(request.method === "HEAD" ? undefined : body);
    } catch {
      response.writeHead(notFound ? 404 : 500).end();
    }
  });
}

function usage() {
  return [
    "Usage: node docs/site/scripts/preview-site.mjs [options]",
    "",
    "Options:",
    "  --dir <path>    Built site directory (default: <repo>/site)",
    "  --port <port>   Port to listen on (default: 8765)",
    "  --host <host>   Host to bind to (default: 127.0.0.1)",
    `  --base <path>   Base path (default: ${CANONICAL_BASE_PATH})`,
    "  -h, --help      Show this help message",
  ].join("\n");
}

async function main() {
  const { values } = parseArgs({
    options: {
      dir: { type: "string" },
      port: { type: "string", default: "8765" },
      host: { type: "string", default: "127.0.0.1" },
      base: { type: "string", default: CANONICAL_BASE_PATH },
      help: { type: "boolean", short: "h", default: false },
    },
  });

  if (values.help) {
    console.log(usage());
    return;
  }

  const defaultDir = path.resolve(
    fileURLToPath(new URL("../../..", import.meta.url)),
    "site",
  );
  const targetDir = values.dir ? path.resolve(values.dir) : defaultDir;
  if (!existsSync(path.join(targetDir, "index.html"))) {
    console.error(
      `No built site found at ${targetDir} (missing index.html).\n` +
        "Run `moon run site:build` first, or pass `--dir <path-to-site-preview>`.",
    );
    process.exit(1);
  }

  const port = Number(values.port);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    console.error(`Invalid port: ${values.port}`);
    process.exit(1);
  }

  const basePath = normalizeBasePath(values.base);
  const server = createPreviewServer({ dir: targetDir, basePath });
  server.listen(port, values.host, () => {
    const address = server.address();
    const actualPort =
      typeof address === "object" && address !== null ? address.port : port;
    const displayHost = values.host === "127.0.0.1" ? "localhost" : values.host;
    console.log(
      `Previewing ${targetDir}\n  http://${displayHost}:${actualPort}${basePath}`,
    );
  });
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await main();
}
